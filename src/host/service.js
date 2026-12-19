/**
 * Host-side account usage service: cached reads, credential isolation, and the
 * browser-facing settings/state API. Secrets stay inside this module and are
 * only placed in outbound Authorization headers.
 */

import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'

import {
  API_PREFIX,
  DEFAULT_CONFIG,
  PACKAGE_NAME,
  ROW_ID,
  TARGET_OPTIONS,
  TARGET_VALUES,
  isValidCredentialRef,
  isLoopbackEndpoint,
  normalizeConfig,
  resolveProvider,
  validateConfig,
} from './config.js'
import {
  SourceError,
  parseDeepSeekAccountBalance,
  readMagpieQuotas,
  readHttpTarget,
  sourceCatalogView,
} from './sources.js'

function readPackageVersion() {
  try {
    const text = readFileSync(new URL('../../package.json', import.meta.url), 'utf8')
    const version = JSON.parse(text).version
    return typeof version === 'string' && version.length > 0 ? version : '0.0.0'
  } catch {
    return '0.0.0'
  }
}

const PACKAGE_VERSION = readPackageVersion()
const requireHere = createRequire(import.meta.url)

function hostClientVersion() {
  try {
    const value = requireHere('@deepseek-ai/dsh-llm/package.json').version
    return typeof value === 'string' && /^[\x20-\x7e]{1,64}$/.test(value) ? value : '0.0.0'
  } catch {
    return '0.0.0'
  }
}

const HOST_VERSION = hostClientVersion()
const sha256 = value => createHash('sha256').update(value).digest('hex')
const MAX_BODY_BYTES = 64 * 1024
const MAX_CREDENTIAL_CHARS = 8192

export class QuotaError extends Error {
  constructor(statusCode, code, message) {
    super(message)
    this.name = 'QuotaError'
    this.statusCode = statusCode
    this.code = code
  }
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function configSnapshot(input) {
  try {
    if (isRecord(input) && typeof input.get === 'function') return input.get()
  } catch {
    return undefined
  }
  return input
}

/** Read live loader references as plain values when inspecting another row. */
function plainConfig(value) {
  if (isRecord(value) && typeof value.get === 'function') return plainConfig(value.get())
  if (Array.isArray(value)) return value.map(item => plainConfig(item))
  if (isRecord(value)) {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, plainConfig(item)]))
  }
  return value
}

function safeMessage(error, fallback) {
  if (!(error instanceof Error) || typeof error.message !== 'string') return fallback
  const singleLine = error.message.replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim()
  return singleLine === '' ? fallback : singleLine.slice(0, 260)
}

function errorView(error) {
  if (error instanceof SourceError) return { kind: error.kind, detail: error.message }
  return { kind: 'network', detail: 'Usage request failed' }
}

function configError(code, detail) {
  return { kind: 'config', code, detail }
}

function clientMetadata() {
  return {
    version: HOST_VERSION,
    locale: Intl.DateTimeFormat().resolvedOptions().locale || 'en-US',
    timezoneOffsetSeconds: -new Date().getTimezoneOffset() * 60,
  }
}

/**
 * Create a Usage Query service. Exported for unit tests; `ctx` is the Cordis
 * plugin context (services are looked up lazily through `ctx.get`).
 */
export function createQuotaPulse(ctx, options = {}) {
  const configInput = options.config
  const fetchImpl = options.fetchImpl ?? globalThis.fetch
  const now = options.now ?? (() => Date.now())
  const timeoutMs = options.timeoutMs ?? 15_000
  const env = options.env ?? process.env
  let currentConfig = normalizeConfig(configSnapshot(configInput))
  let fingerprint = JSON.stringify(currentConfig)
  let disposed = false
  const lifecycle = new AbortController()
  /** @type {Map<string, {reading: any, fetchedAt: number|null, attemptedAt: number, error: any|null}>} */
  const cache = new Map()
  const inFlight = new Map()

  const getService = name => {
    try {
      return ctx.get?.(name)
    } catch {
      return undefined
    }
  }

  const applyConfig = next => {
    const normalized = normalizeConfig(next)
    const nextFingerprint = JSON.stringify(normalized)
    if (nextFingerprint !== fingerprint) {
      fingerprint = nextFingerprint
      cache.clear()
    }
    currentConfig = normalized
  }

  /**
   * DSH stores the actual endpoint of each model route in the `llm-pi-ai` row,
   * which may be configured in a different layer than our plugin. Read its live
   * config so a Magpie gateway on a non-default port is followed automatically.
   * Absence or a malformed row degrades to the local default endpoint.
   */
  function readEndpointHints() {
    const hints = {}
    try {
      const editor = getService('configEditor')
      const entries = typeof editor?.entries === 'function' ? editor.entries() : []
      const entry = Array.isArray(entries) ? entries.find(candidate => candidate?.options?.id === 'llm-pi-ai') : undefined
      const config = plainConfig(entry?.fiber?.config ?? entry?.options?.config)
      if (isRecord(config?.providers)) {
        for (const [id, definition] of Object.entries(config.providers)) {
          if (isRecord(definition) && typeof definition.baseURL === 'string' && definition.baseURL.trim() !== '') {
            hints[id] = definition.baseURL.trim()
          }
        }
      }
    } catch {
      // Endpoint discovery is an enhancement, never a reason to fail a refresh.
    }
    return hints
  }

  const offVolatile = typeof ctx.on === 'function'
    ? ctx.on('loader/volatile-update', () => applyConfig(configSnapshot(configInput)))
    : undefined

  function dispose() {
    if (disposed) return
    disposed = true
    lifecycle.abort()
    cache.clear()
    inFlight.clear()
    if (typeof offVolatile === 'function') offVolatile()
  }

  function providerList() {
    const seen = new Set()
    const providers = []
    const endpointHints = readEndpointHints()
    const llm = getService('llm')
    let listed
    try {
      listed = typeof llm?.listProviders === 'function' ? llm.listProviders() : []
    } catch {
      listed = []
    }
    for (const info of Array.isArray(listed) ? listed : []) {
      const id = typeof info?.id === 'string' ? info.id : ''
      if (id === '' || seen.has(id)) continue
      seen.add(id)
      providers.push({
        id,
        name: typeof info?.name === 'string' && info.name.trim() !== '' ? info.name : id,
        active: true,
        ...(typeof endpointHints[id] === 'string' ? { endpointHint: endpointHints[id] } : {}),
      })
    }
    for (const id of Object.keys(currentConfig.providers)) {
      if (seen.has(id)) continue
      seen.add(id)
      providers.push({ id, name: id, active: false })
    }
    return providers
  }

  async function credentialValue(ref) {
    const credentials = getService('credentials')
    if (typeof credentials?.resolve === 'function') {
      try {
        const resolved = await credentials.resolve(ref)
        if (typeof resolved?.value === 'string' && resolved.value.trim() !== '') {
          return { value: resolved.value, source: typeof resolved.source === 'string' ? resolved.source : undefined }
        }
      } catch {
        // Fall through to the environment fallback; describe/read must not crash.
      }
    }
    const ambient = env[ref]
    if (typeof ambient === 'string' && ambient.trim() !== '') return { value: ambient, source: 'environment' }
    return undefined
  }

  async function credentialDescription(ref) {
    const credentials = getService('credentials')
    if (typeof credentials?.describe === 'function') {
      try {
        const described = await credentials.describe(ref)
        return {
          configured: described?.configured === true,
          ...(typeof described?.source === 'string' ? { source: described.source } : {}),
          writable: described?.writable === true,
        }
      } catch {
        // Fall back to the environment below.
      }
    }
    const ambient = env[ref]
    if (typeof ambient === 'string' && ambient.trim() !== '') {
      return { configured: true, source: 'environment', writable: false }
    }
    return { configured: false, writable: false }
  }

  /** Pick the first configured candidate in adapter-priority order. */
  async function resolveCredential(refs) {
    if (!Array.isArray(refs) || refs.length === 0) return undefined
    let firstDescription
    for (const ref of refs) {
      const description = await credentialDescription(ref)
      if (firstDescription === undefined) firstDescription = { ref, ...description }
      if (!description.configured) continue
      const resolved = await credentialValue(ref)
      if (resolved === undefined) continue
      const source = resolved.source ?? description.source
      return {
        ref,
        configured: true,
        ...(source === undefined ? {} : { source }),
        writable: description.writable === true,
        value: resolved.value,
      }
    }
    return firstDescription === undefined
      ? { ref: refs[0], configured: false, writable: false }
      : { ref: firstDescription.ref, configured: false, writable: firstDescription.writable }
  }

  function publicCredential(credential) {
    if (credential === undefined) return null
    return {
      ref: credential.ref,
      configured: credential.configured,
      ...(credential.source === undefined ? {} : { source: credential.source }),
      writable: credential.writable === true,
    }
  }

  async function resolveAccountIdentity() {
    const account = getService('deepseekAccount')
    if (typeof account?.getPlatformSession !== 'function' || typeof account?.getBalance !== 'function') return undefined
    try {
      const session = await account.getPlatformSession()
      if (session === null || session === undefined || typeof session.token !== 'string' || session.token.trim() === '') return undefined
      const origin = typeof session.origin === 'string' ? session.origin : ''
      return { digest: sha256(JSON.stringify([origin, session.token])), account }
    } catch {
      return undefined
    }
  }

  async function readAccountBalance(account, expectedDigest) {
    if (disposed || lifecycle.signal.aborted) throw new SourceError('network', 'Request cancelled')
    const before = await resolveAccountIdentity()
    if (before === undefined || before.digest !== expectedDigest) {
      throw new SourceError('auth', 'DeepSeek account changed; sign in again')
    }
    let payload
    try {
      payload = await account.getBalance(clientMetadata())
    } catch {
      const after = await resolveAccountIdentity()
      if (after === undefined || after.digest !== expectedDigest) {
        throw new SourceError('auth', 'DeepSeek account changed; sign in again')
      }
      throw new SourceError('http', 'DeepSeek account balance is temporarily unavailable')
    }
    const after = await resolveAccountIdentity()
    if (after === undefined || after.digest !== expectedDigest) {
      throw new SourceError('auth', 'DeepSeek account changed; sign in again')
    }
    if (payload === null) {
      throw new SourceError('auth', 'DeepSeek account balance requires a valid DSH sign-in')
    }
    return parseDeepSeekAccountBalance(payload)
  }

  function storeSuccess(key, reading) {
    const timestamp = now()
    const entry = { reading, fetchedAt: timestamp, attemptedAt: timestamp, error: null }
    cache.set(key, entry)
    return entry
  }

  function storeFailure(key, error) {
    const previous = cache.get(key)
    const entry = {
      reading: previous?.reading ?? null,
      fetchedAt: previous?.fetchedAt ?? null,
      attemptedAt: now(),
      error: errorView(error),
    }
    cache.set(key, entry)
    return entry
  }

  async function refresh(key, loader) {
    if (inFlight.has(key)) return inFlight.get(key)
    const promise = (async () => {
      try {
        return storeSuccess(key, await loader())
      } catch (error) {
        return storeFailure(key, error)
      } finally {
        inFlight.delete(key)
      }
    })()
    inFlight.set(key, promise)
    return promise
  }

  function fresh(entry, force) {
    if (force || entry === undefined || typeof entry.attemptedAt !== 'number') return false
    return now() - entry.attemptedAt < currentConfig.refreshSeconds * 1000
  }

  function entryView(entry) {
    if (entry === undefined) return undefined
    if (entry.reading === null) return undefined
    return {
      ...entry.reading,
      fetchedAt: entry.fetchedAt,
      attemptedAt: entry.attemptedAt,
      stale: entry.error !== null,
      ...(entry.error === null ? {} : { error: entry.error }),
    }
  }

  async function providerState(provider, force) {
    const resolved = resolveProvider(provider.id, currentConfig, provider.endpointHint)
    const common = { id: provider.id, name: provider.name, active: provider.active }
    if (resolved.status !== 'ready') {
      return { ...common, status: resolved.status, reason: resolved.reason, sourceId: resolved.sourceId ?? null, mode: resolved.mode ?? null, target: resolved.target }
    }
    const base = {
      ...common,
      sourceId: resolved.sourceId,
      mode: resolved.mode,
      target: resolved.target,
      ...(resolved.baseUrl === undefined ? {} : { baseUrl: resolved.baseUrl }),
    }

    if (resolved.mode === 'account') {
      const identity = await resolveAccountIdentity()
      if (identity === undefined) {
        return {
          ...base,
          status: 'error',
          reading: null,
          credential: { ref: 'deepseek-account', configured: false, source: 'account', writable: false },
          error: configError('account_sign_in', 'Sign in to your DeepSeek account in DSH settings.'),
          attemptedAt: null,
        }
      }
      const key = `deepseek|account|${identity.digest}`
      let entry = cache.get(key)
      if (!fresh(entry, force)) entry = await refresh(key, () => readAccountBalance(identity.account, identity.digest))
      const credential = { ref: 'deepseek-account', configured: true, source: 'account', writable: false }
      const reading = entryView(entry)
      if (reading !== undefined) {
        return { ...base, status: 'ready', credential: publicCredential(credential), reading, attemptedAt: entry.attemptedAt, ...(entry.error === null ? {} : { error: entry.error }) }
      }
      return { ...base, status: 'error', credential: publicCredential(credential), reading: null, error: entry.error, attemptedAt: entry.attemptedAt }
    }

    if (resolved.sourceId === 'magpie') {
      // Loopback Magpie answers its read-only quota API without a key. If DSH
      // already has the gateway key, forward it as a Bearer token so a
      // key-protected or authenticated gateway works too. Never require a key
      // for localhost: a stock Magpie install has no gateway key to configure.
      const credential = await resolveCredential(resolved.credentialRefs ?? [])
      const configured = credential?.configured === true && typeof credential.value === 'string' && credential.value !== ''
      const endpoint = resolved.baseUrl
      if (!configured && !isLoopbackEndpoint(endpoint)) {
        if (credential === undefined) {
          return {
            ...base, status: 'error', reading: null, credential: null,
            error: configError('credential_required', 'A remote Magpie gateway needs a dedicated credential name.'),
            attemptedAt: null,
          }
        }
        return {
          ...base, status: 'error', reading: null, credential: publicCredential(credential),
          error: configError('credential_missing', `No credential is configured for ${credential.ref}. Add it in DSH credentials or in Usage Query settings.`),
          attemptedAt: null,
        }
      }
      const shownCredential = configured ? publicCredential(credential) : null
      const key = sha256(JSON.stringify([
        'magpie', 'quotas', endpoint ?? '',
        configured ? sha256(credential.value) : '',
      ]))
      let entry = cache.get(key)
      if (!fresh(entry, force)) {
        entry = await refresh(key, () => readMagpieQuotas({
          ...(endpoint === undefined ? {} : { baseUrl: endpoint }),
          ...(configured ? { apiKey: credential.value } : {}),
          signal: lifecycle.signal,
          fetchImpl,
          timeoutMs,
        }))
      }
      const reading = entryView(entry)
      if (reading !== undefined) {
        return { ...base, status: 'ready', credential: shownCredential, reading, attemptedAt: entry.attemptedAt, ...(entry.error === null ? {} : { error: entry.error }) }
      }
      return { ...base, status: 'error', credential: shownCredential, reading: null, error: entry.error, attemptedAt: entry.attemptedAt }
    }

    if (!Array.isArray(resolved.credentialRefs) || resolved.credentialRefs.length === 0) {
      const detail = resolved.target === 'openai:admin'
        ? 'OpenAI organization spend requires a dedicated Admin credential name.'
        : 'A custom endpoint needs its own credential name; save one in Usage Query settings.'
      return {
        ...base,
        status: 'error',
        reading: null,
        credential: null,
        error: configError('credential_required', detail),
        attemptedAt: null,
      }
    }

    const credential = await resolveCredential(resolved.credentialRefs)
    const shownCredential = publicCredential(credential)
    if (credential === undefined || credential.value === undefined || !credential.configured) {
      return {
        ...base,
        status: 'error',
        reading: null,
        credential: shownCredential,
        error: configError('credential_missing', `No credential is configured for ${shownCredential.ref}. Add it in DSH credentials or in Usage Query settings.`),
        attemptedAt: null,
      }
    }

    const key = sha256(JSON.stringify([
      resolved.sourceId,
      resolved.mode,
      credential.ref,
      resolved.baseUrl ?? '',
      sha256(credential.value),
    ]))
    let entry = cache.get(key)
    if (!fresh(entry, force)) {
      entry = await refresh(key, () => readHttpTarget({
        sourceId: resolved.sourceId,
        mode: resolved.mode,
        apiKey: credential.value,
        ...(resolved.baseUrl === undefined ? {} : { baseUrl: resolved.baseUrl }),
        now: now(),
        signal: lifecycle.signal,
        fetchImpl,
        timeoutMs,
      }))
    }
    const reading = entryView(entry)
    if (reading !== undefined) {
      return { ...base, status: 'ready', credential: shownCredential, reading, attemptedAt: entry.attemptedAt, ...(entry.error === null ? {} : { error: entry.error }) }
    }
    return { ...base, status: 'error', credential: shownCredential, reading: null, error: entry.error, attemptedAt: entry.attemptedAt }
  }

  async function buildState({ force = false } = {}) {
    const providers = await Promise.all(providerList().map(provider => providerState(provider, force)))
    return {
      version: PACKAGE_VERSION,
      generatedAt: now(),
      config: currentConfig,
      sources: sourceCatalogView(),
      targets: [...TARGET_VALUES],
      providers,
    }
  }

  async function saveConfig(next) {
    const editor = getService('configEditor')
    const entry = ctx.fiber?.entry
    if (typeof editor?.edit !== 'function' || entry === undefined) {
      throw new QuotaError(503, 'config_unavailable', 'DSH configuration editing is unavailable in this profile. Edit the usage-query row in cordis.patch.yml instead.')
    }
    try {
      await editor.edit(entry, current => ({
        ...(isRecord(current) ? current : {}),
        providers: next.providers,
        refreshSeconds: next.refreshSeconds,
        warnPercent: next.warnPercent,
        criticalPercent: next.criticalPercent,
        showRings: next.showRings,
        showProviderLabel: next.showProviderLabel,
      }))
    } catch (error) {
      throw new QuotaError(409, 'config_save_failed', safeMessage(error, 'DSH could not save this configuration.'))
    }
    applyConfig(next)
  }

  async function setCredential(ref, value) {
    if (!isValidCredentialRef(ref)) throw new QuotaError(400, 'invalid_credential_ref', 'Credential names use letters, digits and underscores, starting with a letter or underscore.')
    if (typeof value !== 'string' || value.trim() === '') throw new QuotaError(400, 'invalid_credential_value', 'Enter a credential value first.')
    if (value.length > MAX_CREDENTIAL_CHARS) throw new QuotaError(400, 'invalid_credential_value', 'The credential value is too long.')
    const credentials = getService('credentials')
    if (typeof credentials?.set !== 'function') {
      throw new QuotaError(503, 'credentials_unavailable', 'DSH credentials are unavailable in this profile. Set the credential through DSH settings or the environment instead.')
    }
    try {
      await credentials.set(ref, value.trim())
    } catch {
      throw new QuotaError(409, 'credential_save_failed', 'DSH could not store this credential. Check that the credential store is writable and try again.')
    }
    cache.clear()
  }

  async function clearCredential(ref) {
    if (!isValidCredentialRef(ref)) throw new QuotaError(400, 'invalid_credential_ref', 'Credential names use letters, digits and underscores, starting with a letter or underscore.')
    const credentials = getService('credentials')
    if (typeof credentials?.unset !== 'function') {
      throw new QuotaError(503, 'credentials_unavailable', 'DSH credentials are unavailable in this profile.')
    }
    try {
      await credentials.unset(ref)
    } catch {
      throw new QuotaError(409, 'credential_clear_failed', 'DSH could not clear this credential. Check that the credential store is writable and try again.')
    }
    cache.clear()
  }

  return {
    buildState,
    saveConfig,
    setCredential,
    clearCredential,
    dispose,
    applyConfig,
    providerList,
    config: () => currentConfig,
    signal: lifecycle.signal,
  }
}

// ── HTTP request handler ────────────────────────────────────────────────────

/** CSRF guard: a same-origin browser POST with a non-simple custom header. */
export function isSameOriginMutation(req) {
  if (req.headers['x-usage-query'] !== '1') return false
  const origin = req.headers.origin
  const host = req.headers.host
  if (typeof origin !== 'string' || typeof host !== 'string' || host === '') return false
  let parsed
  try {
    parsed = new URL(origin)
  } catch {
    return false
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false
  return parsed.host.toLowerCase() === host.toLowerCase()
}

async function readJsonBody(req) {
  let size = 0
  const chunks = []
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    size += buffer.length
    if (size > MAX_BODY_BYTES) throw new QuotaError(413, 'body_too_large', 'Request body is too large.')
    chunks.push(buffer)
  }
  try {
    const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    if (!isRecord(parsed)) throw new Error('not an object')
    return parsed
  } catch {
    throw new QuotaError(400, 'invalid_json', 'Request body must be a JSON object.')
  }
}

function sendJson(res, statusCode, payload, headOnly = false) {
  const body = Buffer.from(JSON.stringify(payload), 'utf8')
  res.writeHead(statusCode, {
    'cache-control': 'no-store',
    'content-type': 'application/json; charset=utf-8',
    'content-length': String(body.length),
    'x-content-type-options': 'nosniff',
  })
  res.end(headOnly ? undefined : body)
}

function sendMethodNotAllowed(res, allow) {
  res.setHeader?.('allow', allow)
  sendJson(res, 405, { error: { code: 'method_not_allowed', message: 'Method not allowed.' } })
}

/** Build the raw WebRoute handler registered on DSH's webServer. */
export function createRequestHandler(service) {
  return async function handle(req, res) {
    try {
      const url = new URL(req.url ?? '/', 'http://placeholder.invalid')
      const apiPath = url.pathname.startsWith(API_PREFIX) ? url.pathname.slice(API_PREFIX.length).replace(/\/+$/, '') : ''
      const method = (req.method ?? 'GET').toUpperCase()

      if (apiPath === '/api/state') {
        if (method !== 'GET' && method !== 'HEAD') return sendMethodNotAllowed(res, 'GET, HEAD')
        const force = url.searchParams.get('force') === '1' || url.searchParams.get('force') === 'true'
        const state = await service.buildState({ force })
        return sendJson(res, 200, { state }, method === 'HEAD')
      }

      const known = new Set([
        '/api/config',
        '/api/refresh',
        '/api/credentials',
        '/api/credentials/clear',
      ])
      if (!known.has(apiPath)) {
        return sendJson(res, 404, { error: { code: 'not_found', message: 'Unknown Usage Query endpoint.' } })
      }
      if (method !== 'POST') return sendMethodNotAllowed(res, 'POST')
      if (!isSameOriginMutation(req)) {
        return sendJson(res, 403, { error: { code: 'forbidden', message: 'This request must come from the same DSH page.' } })
      }
      const contentType = String(req.headers['content-type'] ?? '').toLowerCase()
      if (!contentType.startsWith('application/json')) {
        return sendJson(res, 415, { error: { code: 'unsupported_media_type', message: 'Use application/json.' } })
      }
      const body = await readJsonBody(req)

      if (apiPath === '/api/config') {
        const checked = validateConfig(body.config)
        if (!checked.ok) throw new QuotaError(400, 'invalid_config', checked.errors.join('; '))
        await service.saveConfig(checked.config)
        return sendJson(res, 200, { state: await service.buildState({ force: true }) })
      }

      if (apiPath === '/api/refresh') {
        return sendJson(res, 200, { state: await service.buildState({ force: true }) })
      }

      if (apiPath === '/api/credentials') {
        await service.setCredential(body.ref, body.value)
        return sendJson(res, 200, { state: await service.buildState({ force: true }) })
      }

      if (apiPath === '/api/credentials/clear') {
        await service.clearCredential(body.ref)
        return sendJson(res, 200, { state: await service.buildState({ force: true }) })
      }
    } catch (error) {
      if (res.headersSent) {
        try { res.end() } catch { /* the request already ended */ }
        return
      }
      if (error instanceof QuotaError) {
        return sendJson(res, error.statusCode, { error: { code: error.code, message: error.message } })
      }
      console.warn('[dsh-usage-query] request failed:', error instanceof Error ? error.message : 'unknown error')
      return sendJson(res, 500, { error: { code: 'internal_error', message: 'Usage Query could not complete the request.' } })
    }
  }
}

export const metadata = {
  packageName: PACKAGE_NAME,
  rowId: ROW_ID,
  version: PACKAGE_VERSION,
  defaultConfig: DEFAULT_CONFIG,
  targetOptions: TARGET_OPTIONS,
}
