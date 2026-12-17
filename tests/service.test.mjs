import test from 'node:test'
import assert from 'node:assert/strict'
import { Readable } from 'node:stream'

import {
  createQuotaPulse,
  createRequestHandler,
  isSameOriginMutation,
} from '../src/host/service.js'

const origin = 'http://127.0.0.1:55147'

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), { status, headers: { 'content-type': 'application/json' } })
}

function deepseekBalance(amount = 58.13) {
  return {
    is_available: true,
    balance_infos: [
      { currency: 'CNY', total_balance: String(amount), granted_balance: '8.13', topped_up_balance: String(amount - 8.13) },
    ],
  }
}

function costsPage(total) {
  const now = new Date()
  const start = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1) / 1000
  return {
    object: 'page',
    has_more: false,
    next_page: null,
    data: [{
      object: 'bucket',
      start_time: start,
      end_time: start + 86_400,
      results: [{ object: 'organization.costs.result', amount: { value: total, currency: 'USD' } }],
    }],
  }
}

function magpieQuotasPayload() {
  return {
    object: 'list',
    data: [
      {
        provider: 'opencode-go',
        name: 'OpenCode Go',
        kind: 'plan',
        last: true,
        windows: [
          { name: '5 hours', used: 2, remaining: 98, resetsAt: '2026-12-17T13:35:40Z' },
          { name: '7 days', used: 26, remaining: 74, resetsAt: '2026-12-21T00:00:00Z' },
          { name: 'Month', used: 95, remaining: 5, resetsAt: '2027-01-05T11:04:55Z' },
        ],
        readAt: '2026-12-17T17:05:49.4268687+08:00',
      },
      {
        provider: 'stepfun-cn',
        name: 'StepFun (China)',
        kind: 'balance',
        windows: [],
        balance: '¥12.54',
        readAt: '2026-12-17T17:05:49.20197+08:00',
      },
    ],
  }
}

function createHarness(options = {}) {
  let configValue = structuredClone(options.config ?? {})
  let providers = options.providers ?? [{ id: 'deepseek-official', name: 'DeepSeek' }]
  const events = new Map()
  const store = new Map(Object.entries(options.credentials ?? { DEEPSEEK_API_KEY: 'sk-harness-secret' }))
  const calls = []
  let fetchCount = 0
  let nowValue = options.now ?? Date.UTC(2026, 11, 17, 3, 0, 0)
  const fetchImpl = async (url, init) => {
    calls.push({ url: String(url), init })
    if (options.fetchImpl) return options.fetchImpl(String(url), init, calls.length)
    fetchCount += 1
    return jsonResponse(deepseekBalance(fetchCount))
  }
  const credentials = {
    async resolve(ref) {
      const value = store.get(ref)
      return value === undefined ? undefined : { value, source: 'stored' }
    },
    async describe(ref) {
      return store.has(ref) ? { configured: true, source: 'stored', writable: true } : { configured: false, writable: true }
    },
    async set(ref, value) { store.set(ref, value) },
    async unset(ref) { store.delete(ref) },
  }
  const account = options.account ?? {
    signedIn: true,
    token: 'account-secret-token',
    balance: { status: 'ready', value: [{ currency: 'CNY', balance: '40.00' }], bonusWallets: [{ currency: 'CNY', balance: '5.00' }] },
    balanceCalls: 0,
    async getPlatformSession() {
      return this.signedIn ? { origin: 'https://platform.deepseek.com', token: this.token } : null
    },
    async getBalance() {
      this.balanceCalls += 1
      return this.balance
    },
  }
  const configEditor = {
    async edit(entry, change) {
      configValue = change(structuredClone(configValue), {})
      for (const listener of events.get('loader/volatile-update') ?? []) listener()
    },
    entries() {
      if (options.endpointProviders === undefined) return []
      return [{
        options: { id: 'llm-pi-ai' },
        fiber: { config: { providers: options.endpointProviders } },
      }]
    },
  }
  const services = {
    credentials,
    configEditor,
    deepseekAccount: account,
    llm: { listProviders: () => providers },
    ...(options.services ?? {}),
  }
  const ctx = {
    get(name) { return services[name] },
    on(name, listener) {
      if (!events.has(name)) events.set(name, [])
      events.get(name).push(listener)
      return () => {
        const list = events.get(name) ?? []
        const at = list.indexOf(listener)
        if (at >= 0) list.splice(at, 1)
      }
    },
    fiber: { entry: { options: { id: 'quota-pulse' } } },
  }
  const configRef = { get: () => configValue }
  const service = createQuotaPulse(ctx, {
    config: configRef,
    fetchImpl,
    now: () => nowValue,
    env: {},
    timeoutMs: 1000,
  })
  return {
    service,
    ctx,
    events,
    calls,
    store,
    account,
    configEditor,
    get config() { return configValue },
    set config(next) { configValue = next },
    set now(next) { nowValue = next },
    set providers(next) { providers = next },
    get fetchCount() { return fetchCount },
  }
}

function createMockRequest({ method = 'GET', path = '/quota-pulse/api/state', headers = {}, body } = {}) {
  const chunks = body === undefined ? [] : [Buffer.from(typeof body === 'string' ? body : JSON.stringify(body))]
  const req = Readable.from(chunks)
  req.method = method
  req.url = path
  req.headers = headers
  return req
}

function postHeaders(extra = {}) {
  return {
    host: '127.0.0.1:55147',
    origin,
    'x-quota-pulse': '1',
    'content-type': 'application/json',
    ...extra,
  }
}

function createMockResponse() {
  const result = { statusCode: null, headers: {}, body: '', headersSent: false, ended: false }
  const res = {
    get headersSent() { return result.headersSent },
    setHeader(name, value) { result.headers[name.toLowerCase()] = value },
    writeHead(statusCode, headers = {}) {
      result.statusCode = statusCode
      result.headers = { ...result.headers, ...headers }
      result.headersSent = true
      return res
    },
    end(chunk) {
      if (chunk !== undefined) result.body += Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk)
      result.headersSent = true
      result.ended = true
      return res
    },
  }
  result.res = res
  result.json = () => JSON.parse(result.body)
  return result
}

test('state returns account readings while keeping key values out of the payload', async () => {
  const harness = createHarness({ fetchImpl: async () => jsonResponse(deepseekBalance(58.13)) })
  const state = await harness.service.buildState()
  const provider = state.providers[0]
  assert.equal(provider.status, 'ready')
  assert.equal(provider.sourceId, 'deepseek')
  assert.equal(provider.mode, 'api')
  assert.equal(provider.reading.balance.amount, 58.13)
  assert.equal(provider.reading.balance.currency, 'CNY')
  assert.equal(provider.credential.ref, 'DEEPSEEK_API_KEY')
  assert.equal(provider.credential.writable, true)
  assert.equal(provider.credential.value, undefined)
  assert.equal(harness.calls.length, 1)
  assert.equal(harness.calls[0].url, 'https://api.deepseek.com/user/balance')
  assert.equal(harness.calls[0].init.headers.authorization, 'Bearer sk-harness-secret')
  assert.equal(JSON.stringify(state).includes('sk-harness-secret'), false)
})

test('readings are cached for refreshSeconds, bypassed by force, and expire with the clock', async () => {
  const harness = createHarness()
  await harness.service.buildState()
  await harness.service.buildState()
  assert.equal(harness.calls.length, 1)
  const forced = await harness.service.buildState({ force: true })
  assert.equal(harness.calls.length, 2)
  assert.equal(forced.providers[0].reading.balance.amount, 2)
  harness.now = Date.UTC(2026, 11, 17, 3, 1, 1)
  const expired = await harness.service.buildState()
  assert.equal(harness.calls.length, 3)
  assert.equal(expired.providers[0].reading.balance.amount, 3)
})

test('a later failure keeps the last successful reading, marks it stale, and reports the reason', async () => {
  let fail = false
  const harness = createHarness({
    fetchImpl: async () => fail ? new Response('{}', { status: 403 }) : jsonResponse(deepseekBalance(7.5)),
  })
  const first = await harness.service.buildState()
  assert.equal(first.providers[0].reading.balance.amount, 7.5)
  assert.equal(first.providers[0].reading.stale, false)
  fail = true
  const second = await harness.service.buildState({ force: true })
  assert.equal(second.providers[0].status, 'ready')
  assert.equal(second.providers[0].reading.balance.amount, 7.5)
  assert.equal(second.providers[0].reading.stale, true)
  assert.equal(second.providers[0].reading.error.kind, 'auth')
  assert.equal(second.providers[0].error.kind, 'auth')
  assert.equal(JSON.stringify(second).includes('sk-harness-secret'), false)
})

test('a first-read failure is a visible error, not a fabricated zero balance', async () => {
  const harness = createHarness({ fetchImpl: async () => new Response('{}', { status: 500 }) })
  const state = await harness.service.buildState()
  assert.equal(state.providers[0].status, 'error')
  assert.equal(state.providers[0].reading, null)
  assert.equal(state.providers[0].error.kind, 'http')
})

test('missing credentials and credential changes are reflected without restarting or leaking secrets', async () => {
  const harness = createHarness({ credentials: {} })
  const missing = await harness.service.buildState()
  assert.equal(harness.calls.length, 0)
  assert.equal(missing.providers[0].status, 'error')
  assert.equal(missing.providers[0].error.code, 'credential_missing')
  assert.equal(missing.providers[0].credential.ref, 'DEEPSEEK_API_KEY')
  assert.equal(missing.providers[0].credential.configured, false)

  await harness.service.setCredential('DEEPSEEK_API_KEY', 'sk-first-secret')
  const first = await harness.service.buildState()
  assert.equal(first.providers[0].status, 'ready')
  assert.equal(harness.calls[0].init.headers.authorization, 'Bearer sk-first-secret')

  await harness.service.setCredential('DEEPSEEK_API_KEY', 'sk-second-secret')
  const second = await harness.service.buildState()
  assert.equal(second.providers[0].reading.balance.amount, 2)
  assert.equal(harness.calls[1].init.headers.authorization, 'Bearer sk-second-secret')
  assert.equal(JSON.stringify(second).includes('sk-second-secret'), false)
  assert.equal(JSON.stringify(second).includes('sk-first-secret'), false)

  await harness.service.clearCredential('DEEPSEEK_API_KEY')
  const cleared = await harness.service.buildState()
  assert.equal(cleared.providers[0].status, 'error')
  assert.equal(cleared.providers[0].credential.configured, false)
})

test('a custom endpoint refuses vendor-default keys and sends only its dedicated credential there', async () => {
  const credentials = { ZAI_API_KEY: 'zai-vendor-key', GLM_GATEWAY_KEY: 'gateway-only-key' }
  const unprotected = createHarness({
    providers: [{ id: 'glm-router', name: 'GLM router' }],
    credentials,
    config: { providers: { 'glm-router': { target: 'zai:coding-plan', baseUrl: 'https://gateway.example' } } },
  })
  const blocked = await unprotected.service.buildState()
  assert.equal(unprotected.calls.length, 0)
  assert.equal(blocked.providers[0].status, 'error')
  assert.equal(blocked.providers[0].error.code, 'credential_required')

  const dedicated = createHarness({
    providers: [{ id: 'glm-router', name: 'GLM router' }],
    credentials,
    config: {
      providers: {
        'glm-router': { target: 'zai:coding-plan', baseUrl: 'https://gateway.example', credentialRef: 'GLM_GATEWAY_KEY' },
      },
    },
    fetchImpl: async () => jsonResponse({ success: true, data: { limits: [{ type: 'TOKENS_LIMIT', unit: 3, percentage: 20 }] } }),
  })
  const state = await dedicated.service.buildState()
  assert.equal(state.providers[0].status, 'ready')
  assert.equal(dedicated.calls[0].url, 'https://gateway.example/api/monitor/usage/quota/limit')
  assert.equal(dedicated.calls[0].init.headers.authorization, 'Bearer gateway-only-key')
  assert.equal(JSON.stringify(state).includes('gateway-only-key'), false)
  assert.equal(JSON.stringify(state).includes('zai-vendor-key'), false)
})

test('OpenAI admin mode uses only its dedicated key and the fixed official Costs endpoint', async () => {
  const harness = createHarness({
    providers: [{ id: 'openai', name: 'OpenAI' }],
    credentials: { OPENAI_API_KEY: 'ordinary-inference-key', OPENAI_ADMIN_READ: 'admin-read-key' },
    config: { providers: { openai: { target: 'openai:admin', credentialRef: 'OPENAI_ADMIN_READ' } } },
    fetchImpl: async () => jsonResponse(costsPage(12.345)),
  })
  const state = await harness.service.buildState()
  assert.equal(state.providers[0].status, 'ready')
  assert.equal(state.providers[0].mode, 'admin')
  assert.equal(state.providers[0].reading.spend.amount, 12.345)
  assert.equal(new URL(harness.calls[0].url).origin, 'https://api.openai.com')
  assert.equal(new URL(harness.calls[0].url).pathname, '/v1/organization/costs')
  assert.equal(harness.calls[0].init.headers.authorization, 'Bearer admin-read-key')
  assert.equal(JSON.stringify(state).includes('admin-read-key'), false)
  assert.equal(JSON.stringify(state).includes('ordinary-inference-key'), false)
})

test('DeepSeek account mode uses the DSH sign-in, follows account changes, and never exposes the token', async () => {
  const harness = createHarness({ providers: [{ id: 'deepseek-account', name: 'DeepSeek account' }] })
  const first = await harness.service.buildState()
  assert.equal(harness.calls.length, 0)
  assert.equal(first.providers[0].status, 'ready')
  assert.equal(first.providers[0].mode, 'account')
  assert.equal(first.providers[0].reading.balance.amount, 45)
  assert.equal(first.providers[0].credential.ref, 'deepseek-account')
  assert.equal(first.providers[0].credential.configured, true)
  assert.equal(JSON.stringify(first).includes('account-secret-token'), false)

  // A different login is a different identity, so the cached reading is not reused.
  harness.account.token = 'another-account-secret'
  harness.account.balance = { status: 'ready', value: [{ currency: 'USD', balance: '9.99' }], bonusWallets: [] }
  const changed = await harness.service.buildState()
  assert.equal(changed.providers[0].reading.balance.amount, 9.99)
  assert.equal(changed.providers[0].reading.balance.currency, 'USD')
  assert.equal(harness.account.balanceCalls, 2)

  harness.account.signedIn = false
  const signedOut = await harness.service.buildState({ force: true })
  assert.equal(signedOut.providers[0].status, 'error')
  assert.equal(signedOut.providers[0].reading, null)
  assert.equal(signedOut.providers[0].error.code, 'account_sign_in')
  assert.equal(JSON.stringify(signedOut).includes('account-secret-token'), false)
  assert.equal(JSON.stringify(signedOut).includes('another-account-secret'), false)
})

test('Magpie routes auto-detect, follow the DSH gateway endpoint, and work locally without a gateway key', async () => {
  const harness = createHarness({
    providers: [
      { id: 'magpie', name: 'Magpie' },
      { id: 'magpie-responses', name: 'Magpie · Responses' },
      { id: 'magpie-anthropic', name: 'Magpie · Anthropic' },
    ],
    endpointProviders: {
      magpie: { baseURL: 'http://127.0.0.1:3425/v1' },
      'magpie-responses': { baseURL: 'http://127.0.0.1:3425/v1' },
      'magpie-anthropic': { baseURL: 'http://127.0.0.1:3425' },
    },
    credentials: {},
    fetchImpl: async () => jsonResponse(magpieQuotasPayload()),
  })
  const state = await harness.service.buildState()
  assert.deepEqual(state.providers.map(provider => provider.status), ['ready', 'ready', 'ready'])
  assert.deepEqual(state.providers.map(provider => provider.sourceId), ['magpie', 'magpie', 'magpie'])
  assert.deepEqual(state.providers.map(provider => provider.mode), ['quotas', 'quotas', 'quotas'])
  assert.deepEqual(state.providers.map(provider => provider.baseUrl), ['http://127.0.0.1:3425', 'http://127.0.0.1:3425', 'http://127.0.0.1:3425'])
  for (const provider of state.providers) {
    assert.equal(provider.credential, null, 'a keyless local gateway is not an error')
    assert.equal(provider.reading.magpieAccounts.length, 2)
    assert.equal(provider.reading.magpieAccounts[0].provider, 'opencode-go')
    assert.deepEqual(provider.reading.magpieAccounts[0].windows.map(window => [window.id, window.usedPercent]), [['5h', 2], ['7d', 26], ['30d', 95]])
    assert.deepEqual(provider.reading.magpieAccounts[1].balance, { amount: 12.54, currency: 'CNY' })
    assert.equal(provider.reading.magpieAccounts[1].provider, 'stepfun-cn')
  }
  assert.equal(harness.calls.length, 1, 'the three routes share one gateway quota snapshot')
  assert.equal(harness.calls[0].url, 'http://127.0.0.1:3425/v1/magpie/quotas')
  assert.equal(harness.calls[0].init.headers.authorization, undefined)
  assert.equal(harness.calls[0].init.method, 'GET')
})

test('Magpie forwards the configured gateway key without exposing it and keeps the previous snapshot on failure', async () => {
  let fail = false
  const harness = createHarness({
    providers: [{ id: 'magpie', name: 'Magpie' }],
    endpointProviders: { magpie: { baseURL: 'http://127.0.0.1:3425/v1' } },
    credentials: { MAGPIE_GATEWAY_KEY: 'mgw-super-secret-key' },
    fetchImpl: async () => fail ? new Response('{}', { status: 503 }) : jsonResponse(magpieQuotasPayload()),
  })
  const first = await harness.service.buildState()
  assert.equal(first.providers[0].status, 'ready')
  assert.equal(first.providers[0].credential.ref, 'MAGPIE_GATEWAY_KEY')
  assert.equal(first.providers[0].credential.configured, true)
  assert.equal(first.providers[0].reading.stale, false)
  assert.equal(harness.calls[0].init.headers.authorization, 'Bearer mgw-super-secret-key')
  assert.equal(JSON.stringify(first).includes('mgw-super-secret-key'), false)
  fail = true
  const second = await harness.service.buildState({ force: true })
  assert.equal(second.providers[0].status, 'ready')
  assert.equal(second.providers[0].reading.stale, true)
  assert.equal(second.providers[0].reading.error.kind, 'http')
  assert.equal(second.providers[0].reading.magpieAccounts[0].windows[2].usedPercent, 95)
  assert.equal(JSON.stringify(second).includes('mgw-super-secret-key'), false)
})

test('a remote Magpie hint without a credential is rejected without falling back to an anonymous remote call', async () => {
  const harness = createHarness({
    providers: [{ id: 'magpie', name: 'Magpie' }],
    endpointProviders: { magpie: { baseURL: 'https://remote.example/v1' } },
    credentials: {},
    fetchImpl: async () => jsonResponse(magpieQuotasPayload()),
  })
  const state = await harness.service.buildState()
  assert.equal(state.providers[0].status, 'error')
  assert.equal(state.providers[0].error.code, 'credential_required')
  assert.equal(state.providers[0].baseUrl, 'https://remote.example')
  assert.equal(harness.calls.length, 0)
})

test('state exposes hidden, unsupported, and unconfigured providers without making requests', async () => {
  const harness = createHarness({
    providers: [
      { id: 'glm', name: 'GLM' },
      { id: 'openai', name: 'OpenAI' },
      { id: 'mystery', name: 'Mystery' },
      { id: 'deepseek-official', name: 'DeepSeek' },
    ],
    credentials: {},
    config: { providers: { glm: { target: 'hidden' } } },
  })
  const state = await harness.service.buildState()
  assert.deepEqual(state.providers.map(provider => provider.status), ['hidden', 'unsupported', 'unconfigured', 'error'])
  assert.equal(state.providers[0].reading, undefined)
  assert.equal(state.providers[1].reason, 'capability-unavailable')
  assert.equal(state.providers[2].reason, 'unknown-source')
  assert.equal(harness.calls.length, 0)
})

test('same-origin mutation guard requires the custom header and a matching Origin host', () => {
  assert.equal(isSameOriginMutation({ headers: postHeaders() }), true)
  assert.equal(isSameOriginMutation({ headers: postHeaders({ 'x-quota-pulse': undefined }) }), false)
  assert.equal(isSameOriginMutation({ headers: postHeaders({ origin: 'https://evil.example' }) }), false)
  assert.equal(isSameOriginMutation({ headers: postHeaders({ origin: 'null' }) }), false)
  assert.equal(isSameOriginMutation({ headers: postHeaders({ host: undefined }) }), false)
  assert.equal(isSameOriginMutation({ headers: { origin, 'x-quota-pulse': '1' } }), false)
})

test('HTTP API saves configuration through configEditor and rejects cross-origin or invalid writes', async () => {
  const harness = createHarness()
  const handler = createRequestHandler(harness.service)

  const getRes = createMockResponse()
  await handler(createMockRequest(), getRes.res)
  assert.equal(getRes.statusCode, 200)
  assert.equal(getRes.json().state.providers[0].status, 'ready')
  assert.equal(getRes.headers['cache-control'], 'no-store')

  const forbidden = createMockResponse()
  await handler(createMockRequest({
    method: 'POST', path: '/quota-pulse/api/config',
    headers: { host: '127.0.0.1:55147', origin, 'content-type': 'application/json' },
    body: { config: {} },
  }), forbidden.res)
  assert.equal(forbidden.statusCode, 403)
  assert.equal(harness.config.refreshSeconds, undefined)

  const invalid = createMockResponse()
  await handler(createMockRequest({
    method: 'POST', path: '/quota-pulse/api/config',
    headers: postHeaders(),
    body: { config: { providers: {}, refreshSeconds: 1, warnPercent: 80, criticalPercent: 95, showRings: true, showProviderLabel: true } },
  }), invalid.res)
  assert.equal(invalid.statusCode, 400)
  assert.equal(invalid.json().error.code, 'invalid_config')

  const nextConfig = {
    providers: { 'deepseek-official': { target: 'deepseek:api', credentialRef: 'DEEPSEEK_API_KEY' } },
    refreshSeconds: 30,
    warnPercent: 70,
    criticalPercent: 90,
    showRings: false,
    showProviderLabel: true,
  }
  const saved = createMockResponse()
  await handler(createMockRequest({
    method: 'POST', path: '/quota-pulse/api/config',
    headers: postHeaders(), body: { config: nextConfig },
  }), saved.res)
  assert.equal(saved.statusCode, 200)
  assert.equal(saved.json().state.config.refreshSeconds, 30)
  assert.equal(saved.json().state.config.showRings, false)
  assert.equal(harness.service.config().refreshSeconds, 30)
  assert.deepEqual(harness.config.providers, nextConfig.providers)
  assert.equal(JSON.stringify(saved.json()).includes('sk-harness-secret'), false)
})

test('HTTP API stores and clears credentials without echoing them, and enforces request shape', async () => {
  const harness = createHarness({ credentials: {} })
  const handler = createRequestHandler(harness.service)

  const saved = createMockResponse()
  await handler(createMockRequest({
    method: 'POST', path: '/quota-pulse/api/credentials',
    headers: postHeaders(), body: { ref: 'DEEPSEEK_API_KEY', value: 'sk-route-only-secret' },
  }), saved.res)
  assert.equal(saved.statusCode, 200)
  assert.equal(saved.json().state.providers[0].status, 'ready')
  assert.equal(harness.store.get('DEEPSEEK_API_KEY'), 'sk-route-only-secret')
  assert.equal(saved.body.includes('sk-route-only-secret'), false)

  const cleared = createMockResponse()
  await handler(createMockRequest({
    method: 'POST', path: '/quota-pulse/api/credentials/clear',
    headers: postHeaders(), body: { ref: 'DEEPSEEK_API_KEY' },
  }), cleared.res)
  assert.equal(cleared.statusCode, 200)
  assert.equal(harness.store.has('DEEPSEEK_API_KEY'), false)
  assert.equal(cleared.json().state.providers[0].error.code, 'credential_missing')

  const badRef = createMockResponse()
  await handler(createMockRequest({
    method: 'POST', path: '/quota-pulse/api/credentials',
    headers: postHeaders(), body: { ref: 'not-valid-name', value: 'x' },
  }), badRef.res)
  assert.equal(badRef.statusCode, 400)

  const wrongType = createMockResponse()
  await handler(createMockRequest({
    method: 'POST', path: '/quota-pulse/api/refresh',
    headers: postHeaders({ 'content-type': 'text/plain' }), body: '{}',
  }), wrongType.res)
  assert.equal(wrongType.statusCode, 415)

  const badJson = createMockResponse()
  await handler(createMockRequest({
    method: 'POST', path: '/quota-pulse/api/refresh',
    headers: postHeaders(), body: '{not-json',
  }), badJson.res)
  assert.equal(badJson.statusCode, 400)

  const notFound = createMockResponse()
  await handler(createMockRequest({ path: '/quota-pulse/api/nope' }), notFound.res)
  assert.equal(notFound.statusCode, 404)

  const wrongMethod = createMockResponse()
  await handler(createMockRequest({ method: 'DELETE', path: '/quota-pulse/api/config', headers: postHeaders() }), wrongMethod.res)
  assert.equal(wrongMethod.statusCode, 405)
  assert.equal(wrongMethod.headers.allow, 'POST')
})

test('HTTP API handles HEAD state requests without a body', async () => {
  const harness = createHarness()
  const handler = createRequestHandler(harness.service)
  const head = createMockResponse()
  await handler(createMockRequest({ method: 'HEAD' }), head.res)
  assert.equal(head.statusCode, 200)
  assert.equal(head.body, '')
  assert.ok(Number(head.headers['content-length']) > 0)
})

test('dispose aborts the lifecycle signal and stops future provider reads', async () => {
  const harness = createHarness()
  assert.equal(harness.service.signal.aborted, false)
  harness.service.dispose()
  assert.equal(harness.service.signal.aborted, true)
  assert.equal(harness.events.get('loader/volatile-update')?.length ?? 0, 0)
})
