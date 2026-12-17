/**
 * Provider adapters for Usage Pulse.
 *
 * Each adapter returns the account's current balance, quota windows or current
 * month-to-date organization spend. Nothing here prices individual turns or
 * keeps historical bills.
 */

import { BUILTIN_ORIGINS, MAGPIE_DEFAULT_BASE_URL, SOURCE_DEFAULT_REFS } from './config.js'

export const SOURCE_CATALOG = Object.freeze([
  Object.freeze({
    id: 'magpie',
    name: 'Magpie gateway',
    modes: Object.freeze(['quotas']),
  }),
  Object.freeze({
    id: 'deepseek',
    name: 'DeepSeek',
    modes: Object.freeze(['api', 'account']),
  }),
  Object.freeze({
    id: 'zai',
    name: 'z.ai / GLM',
    modes: Object.freeze(['coding-plan']),
  }),
  Object.freeze({
    id: 'kimi',
    name: 'Kimi / Moonshot',
    modes: Object.freeze(['api', 'coding-plan']),
  }),
  Object.freeze({
    id: 'opencode',
    name: 'OpenCode Zen Go',
    modes: Object.freeze(['coding-plan']),
  }),
  Object.freeze({
    id: 'openai',
    name: 'OpenAI',
    modes: Object.freeze(['admin']),
  }),
])

export class SourceError extends Error {
  /**
   * @param {'auth'|'http'|'parse'|'network'|'config'|'empty'} kind
   * @param {string} message
   */
  constructor(kind, message) {
    super(message)
    this.name = 'SourceError'
    this.kind = kind
  }
}

export function toFiniteNumber(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (trimmed === '') return undefined
    const parsed = Number(trimmed)
    return Number.isFinite(parsed) ? parsed : undefined
  }
  return undefined
}

export function clampPercent(value) {
  if (!Number.isFinite(value)) return 0
  return Math.min(100, Math.max(0, Math.round(value * 10) / 10))
}

function asRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value : undefined
}

function firstFinite(candidates) {
  for (const candidate of candidates) {
    const parsed = toFiniteNumber(candidate)
    if (parsed !== undefined) return parsed
  }
  return undefined
}

function fromNumericInstant(value) {
  if (!Number.isFinite(value) || value <= 0) return undefined
  return Math.round(value > 1e12 ? value : value * 1000)
}

export function normalizeResetAt(value) {
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (trimmed === '') return undefined
    if (/^\d+(\.\d+)?$/.test(trimmed)) {
      const numeric = toFiniteNumber(trimmed)
      return numeric === undefined ? undefined : fromNumericInstant(numeric)
    }
    const parsed = Date.parse(trimmed)
    return Number.isFinite(parsed) ? parsed : undefined
  }
  const numeric = toFiniteNumber(value)
  return numeric === undefined ? undefined : fromNumericInstant(numeric)
}

function trimBase(value) {
  return typeof value === 'string' ? value.trim().replace(/\/+$/, '') : ''
}

/** Remove a trailing API version so adapter-owned absolute paths do not double it. */
export function stripApiVersion(base) {
  const trimmed = trimBase(base).replace(/\/v\d+$/i, '')
  return trimmed === '' ? undefined : trimmed
}

function zaiBase(base) {
  const normalized = stripApiVersion(base)
  if (normalized === undefined) return 'https://open.bigmodel.cn'
  const origin = new URL(normalized).origin.toLowerCase()
  if (origin === 'https://open.bigmodel.cn' || origin === 'https://api.z.ai') return origin
  return normalized
}

function opencodeBase(base) {
  const normalized = stripApiVersion(base)
  if (normalized === undefined) return 'https://opencode.ai'
  return normalized.replace(/\/zen\/go(?:\/v\d+)?(?:\/usage)?$/i, '') || 'https://opencode.ai'
}

function pickBalance(entries) {
  if (entries.length === 0) return undefined
  const cny = list => list.find(entry => entry.currency === 'CNY')
  const funded = entries.filter(entry => entry.amount > 0)
  return cny(funded) ?? funded[0] ?? cny(entries) ?? entries[0]
}

// ── DeepSeek ────────────────────────────────────────────────────────────────

export function parseDeepSeekBalance(payload) {
  const root = asRecord(payload)
  const infos = root?.balance_infos
  if (!Array.isArray(infos)) {
    throw new SourceError('parse', 'DeepSeek balance response contains no balance_infos')
  }
  const entries = []
  for (const raw of infos) {
    const entry = asRecord(raw)
    const amount = toFiniteNumber(entry?.total_balance)
    if (entry === undefined || amount === undefined) continue
    const granted = toFiniteNumber(entry.granted_balance)
    const toppedUp = toFiniteNumber(entry.topped_up_balance)
    entries.push({
      amount,
      currency: typeof entry.currency === 'string' ? entry.currency.trim().toUpperCase() : '',
      ...(granted === undefined ? {} : { granted }),
      ...(toppedUp === undefined ? {} : { toppedUp }),
    })
  }
  const picked = pickBalance(entries)
  if (picked === undefined) {
    throw new SourceError('parse', 'DeepSeek balance response contains no usable balance_infos')
  }
  return { balance: picked, windows: [] }
}

export function parseDeepSeekAccountBalance(payload) {
  const root = asRecord(payload)
  if (root?.status === 'failed') {
    throw new SourceError('http', 'DeepSeek account balance is temporarily unavailable')
  }
  if (root?.status !== 'ready' || !Array.isArray(root.value) || !Array.isArray(root.bonusWallets)) {
    throw new SourceError('parse', 'Invalid DeepSeek account balance response')
  }
  const wallets = new Map()
  for (const [rows, field] of [[root.value, 'toppedUp'], [root.bonusWallets, 'granted']]) {
    for (const raw of rows) {
      const row = asRecord(raw)
      const amount = toFiniteNumber(row?.balance)
      const currency = row?.currency
      if (amount === undefined || (currency !== 'CNY' && currency !== 'USD')) {
        throw new SourceError('parse', 'Invalid DeepSeek account wallet')
      }
      const wallet = wallets.get(currency) ?? { toppedUp: 0, granted: 0 }
      wallet[field] += amount
      if (!Number.isFinite(wallet[field])) throw new SourceError('parse', 'Invalid DeepSeek account wallet total')
      wallets.set(currency, wallet)
    }
  }
  const picked = pickBalance([...wallets].map(([currency, wallet]) => ({
    amount: wallet.toppedUp + wallet.granted,
    currency,
    granted: wallet.granted,
    toppedUp: wallet.toppedUp,
  })))
  if (picked === undefined) throw new SourceError('parse', 'DeepSeek account has no usable wallets')
  return { balance: picked, windows: [] }
}

// ── z.ai / Zhipu GLM ────────────────────────────────────────────────────────

function normalizeFractionOrPercent(value) {
  const parsed = toFiniteNumber(value)
  if (parsed === undefined || parsed < 0) return null
  return clampPercent(parsed <= 1 ? parsed * 100 : parsed)
}

function sortWindows(windows) {
  const rank = { '5h': 0, '1d': 1, '7d': 2, '30d': 3, month: 4, 'month-code': 5 }
  return [...windows].sort((a, b) => (rank[a.id] ?? 99) - (rank[b.id] ?? 99))
}

function zaiError(root) {
  const nested = asRecord(root.error)
  if (root.success !== false && nested === undefined) return undefined
  const code = toFiniteNumber(root.code) ?? toFiniteNumber(nested?.code)
  const message = (typeof root.msg === 'string' && root.msg)
    || (typeof root.message === 'string' && root.message)
    || (typeof nested?.message === 'string' && nested.message)
    || 'z.ai quota request was rejected'
  return { kind: code === 1000 ? 'auth' : 'http', message: String(message).trim().slice(0, 160) }
}

export function parseZaiUsage(payload) {
  const root = asRecord(payload)
  if (root === undefined) throw new SourceError('parse', 'z.ai quota response is not an object')
  const failure = zaiError(root)
  if (failure !== undefined) throw new SourceError(failure.kind, failure.message)

  const data = asRecord(root.data)
  const nestedData = asRecord(data?.data)
  const limits = Array.isArray(data?.limits) ? data.limits : Array.isArray(nestedData?.limits) ? nestedData.limits : undefined
  if (limits === undefined) throw new SourceError('parse', 'z.ai quota response contains no limits')

  const found = new Map()
  const unassigned = []
  for (const raw of limits) {
    const limit = asRecord(raw)
    if (limit === undefined) continue
    if (limit.type !== undefined && limit.type !== 'TOKENS_LIMIT' && limit.type !== 'CREDIT_LIMIT') continue

    let percent = toFiniteNumber(limit.percentage)
    if (percent === undefined) {
      const total = toFiniteNumber(limit.usage)
      const current = toFiniteNumber(limit.currentValue)
      if (total !== undefined && total > 0 && current !== undefined) percent = (current / total) * 100
    }
    if (percent === undefined) continue
    const usedPercent = clampPercent(percent)
    const resetsAt = normalizeResetAt(limit.nextResetTime ?? limit.next_reset_time ?? limit.reset_time)
    const window = { id: '', usedPercent, ...(resetsAt === undefined ? {} : { resetsAt }) }
    const unit = toFiniteNumber(limit.unit)
    if (unit === 3 && !found.has('5h')) found.set('5h', { ...window, id: '5h' })
    else if (unit === 6 && !found.has('7d')) found.set('7d', { ...window, id: '7d' })
    else if (unit === undefined) unassigned.push({ window, resetsAt: resetsAt ?? 0 })
  }

  unassigned.sort((a, b) => a.resetsAt - b.resetsAt)
  for (const item of unassigned) {
    const id = found.has('5h') ? (found.has('7d') ? undefined : '7d') : '5h'
    if (id === undefined) break
    found.set(id, { ...item.window, id })
  }
  if (found.size === 0) throw new SourceError('parse', 'z.ai quota response contains no usable 5h or 7d window')
  return { windows: sortWindows(found.values()) }
}

// ── Kimi / Moonshot ─────────────────────────────────────────────────────────

export function parseMoonshotBalance(payload) {
  const root = asRecord(payload)
  const nested = asRecord(root?.data)
  if (root === undefined || root.error != null || (root.code !== undefined && root.code !== 0 && root.code !== '0')) {
    throw new SourceError('parse', 'Kimi response contains an API error')
  }
  const value = firstFinite([
    root.available_balance,
    root.balance,
    root.cash_balance,
    nested?.available_balance,
    nested?.balance,
  ])
  if (value === undefined || value < 0) throw new SourceError('parse', 'Kimi balance response contains no usable balance')
  return { balance: { amount: value, currency: 'CNY' }, windows: [] }
}

function kimiWindowId(window) {
  if (window === undefined) return undefined
  const rawUnit = typeof window.timeUnit === 'string' ? window.timeUnit.trim().toLowerCase() : ''
  const unit = rawUnit.replace(/^time_unit_/, '')
  const duration = toFiniteNumber(window.duration)
  if (unit === '' || duration === undefined || duration <= 0) return undefined
  if (unit.startsWith('hour')) return duration % 24 === 0 ? `${duration / 24}d` : `${duration}h`
  if (unit.startsWith('day')) return duration === 7 ? '7d' : `${duration}d`
  if (unit.startsWith('week')) return duration === 1 ? '7d' : `${duration * 7}d`
  if (unit.startsWith('minute')) return kimiWindowId({ duration: duration / 60, timeUnit: 'hour' })
  if (unit.startsWith('month')) return '30d'
  return `${duration}${unit.slice(0, 4)}`
}

function percentFromCounters(record) {
  const limit = toFiniteNumber(record.limit)
  if (limit === undefined || limit <= 0) return null
  const used = toFiniteNumber(record.used)
  if (used !== undefined && used >= 0) return clampPercent(Math.min(1, used / limit) * 100)
  const remaining = toFiniteNumber(record.remaining)
  if (remaining !== undefined && remaining >= 0 && remaining <= limit) return clampPercent(((limit - remaining) / limit) * 100)
  return null
}

export function parseKimiUsage(payload) {
  const root = asRecord(payload)
  if (root === undefined) throw new SourceError('parse', 'Kimi Code usage response is not an object')
  if (root.error != null || root.status === false || (root.code !== undefined && root.code !== 0 && root.code !== '0')) {
    throw new SourceError('parse', 'Kimi Code response contains an API error')
  }
  const found = new Map()
  const usages = asRecord(root.usages)
  for (const [field, id] of [
    ['limit_5h', '5h'],
    ['limit_7d', '7d'],
    ['limit_month_total', 'month'],
    ['limit_month_code', 'month-code'],
  ]) {
    const pool = asRecord(usages?.[field])
    const ratio = toFiniteNumber(pool?.used_ratio)
    if (ratio === undefined || ratio < 0) continue
    const resetsAt = normalizeResetAt(pool.reset_time)
    found.set(id, { id, usedPercent: clampPercent(Math.min(1, ratio) * 100), ...(resetsAt === undefined ? {} : { resetsAt }) })
  }
  const legacy = asRecord(root.usage)
  if (legacy !== undefined && !found.has('7d')) {
    const usedPercent = percentFromCounters(legacy)
    if (usedPercent !== null) {
      const resetsAt = normalizeResetAt(legacy.resetTime ?? legacy.reset_at ?? legacy.resetsAt)
      found.set('7d', { id: '7d', usedPercent, ...(resetsAt === undefined ? {} : { resetsAt }) })
    }
  }
  for (const raw of Array.isArray(root.limits) ? root.limits : []) {
    const row = asRecord(raw)
    const detail = asRecord(row?.detail)
    if (detail === undefined) continue
    const usedPercent = percentFromCounters(detail)
    const id = kimiWindowId(asRecord(row?.window))
    if (usedPercent === null || id === undefined || found.has(id)) continue
    const resetsAt = normalizeResetAt(detail.resetTime ?? detail.reset_at ?? detail.resetsAt)
    found.set(id, { id, usedPercent, ...(resetsAt === undefined ? {} : { resetsAt }) })
  }
  if (found.size === 0) throw new SourceError('parse', 'Kimi Code usage response contains no usable quota window')
  return { windows: sortWindows(found.values()) }
}

// ── OpenCode Zen Go ─────────────────────────────────────────────────────────

export function parseOpenCodeUsage(payload) {
  const root = asRecord(payload)
  if (root === undefined) throw new SourceError('parse', 'OpenCode usage response is not an object')
  const usage = asRecord(root.usage) ?? asRecord(asRecord(root.data)?.usage)
  if (usage === undefined) throw new SourceError('parse', 'OpenCode usage response carries no usage windows')
  const windows = []
  for (const [key, id] of [['rolling', '5h'], ['weekly', '7d'], ['monthly', '30d']]) {
    const entry = asRecord(usage[key])
    if (entry === undefined) continue
    const percent = toFiniteNumber(entry.percent)
    if (percent === undefined) continue
    const resetsAt = normalizeResetAt(entry.resetsAt ?? entry.resets_at ?? entry.reset_at)
    windows.push({ id, usedPercent: clampPercent(percent), ...(resetsAt === undefined ? {} : { resetsAt }) })
  }
  if (windows.length === 0) throw new SourceError('parse', 'OpenCode usage response contains no usable quota window')
  return { windows }
}

// ── OpenAI organization costs (Admin key only) ───────────────────────────────

const OPENAI_BASE = 'https://api.openai.com'
const OPENAI_DAY_SECONDS = 86_400
const OPENAI_MAX_PAGES = 64

export function utcMonthRange(now) {
  if (typeof now !== 'number' || !Number.isFinite(now) || now < 0) return undefined
  const date = new Date(now)
  if (!Number.isFinite(date.getTime())) return undefined
  const start = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1)
  const end = Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1)
  return { start, end, startSeconds: start / 1000, endSeconds: end / 1000, nowSeconds: Math.floor(now / 1000) }
}

function openAICostsInvalid() {
  throw new SourceError('parse', 'Invalid OpenAI organization costs response')
}

function sumOpenAICostsBudget(buckets, range, seen, state) {
  if (!Array.isArray(buckets)) openAICostsInvalid()
  for (const rawBucket of buckets) {
    const bucket = asRecord(rawBucket)
    if (bucket === undefined) openAICostsInvalid()
    const start = bucket.start_time
    const end = bucket.end_time
    if (bucket.object !== 'bucket'
      || !Number.isSafeInteger(start) || !Number.isSafeInteger(end)
      || start % OPENAI_DAY_SECONDS !== 0
      || start < range.startSeconds || start >= range.nowSeconds
      || end <= start || end > start + OPENAI_DAY_SECONDS
      || end > range.endSeconds
      || (end !== start + OPENAI_DAY_SECONDS && end !== range.nowSeconds)
      || (seen.has(start))) openAICostsInvalid()
    seen.add(start)
    if (!Array.isArray(bucket.results)) openAICostsInvalid()
    for (const rawRow of bucket.results) {
      const row = asRecord(rawRow)
      const amount = asRecord(row?.amount)
      if (row?.object !== 'organization.costs.result'
        || typeof amount?.value !== 'number' || !Number.isFinite(amount.value)
        || (amount.currency !== 'USD' && amount.currency !== 'usd')) openAICostsInvalid()
      state.total += amount.value
      state.count += 1
      if (!Number.isFinite(state.total)) openAICostsInvalid()
    }
  }
}

/**
 * Read every page of the current UTC month's Costs API before returning a
 * result. A partial page set never becomes a spend number.
 */
export async function readOpenAIOrganizationSpend({ apiKey, now, signal, fetchJson }) {
  const range = utcMonthRange(now)
  if (range === undefined) throw new SourceError('config', 'Invalid OpenAI reporting month')
  const state = { total: 0, count: 0 }
  const seenBuckets = new Set()
  const seenCursors = new Set()

  if (range.nowSeconds > range.startSeconds) {
    let cursor = null
    for (let index = 0; index < OPENAI_MAX_PAGES; index += 1) {
      const url = new URL('/v1/organization/costs', OPENAI_BASE)
      url.searchParams.set('start_time', String(range.startSeconds))
      url.searchParams.set('bucket_width', '1d')
      url.searchParams.set('limit', '31')
      if (cursor !== null) url.searchParams.set('page', cursor)
      const payload = await fetchJson({
        url: url.href,
        headers: { authorization: `Bearer ${apiKey}`, accept: 'application/json' },
        redirect: 'error',
      })
      const root = asRecord(payload)
      if (root?.object !== 'page' || !Array.isArray(root.data) || typeof root.has_more !== 'boolean') openAICostsInvalid()
      if (root.has_more && (typeof root.next_page !== 'string' || root.next_page === '')) openAICostsInvalid()
      if (!root.has_more && root.next_page !== null && root.next_page !== undefined) openAICostsInvalid()
      sumOpenAICostsBudget(root.data, range, seenBuckets, state)
      if (!root.has_more) break
      cursor = root.next_page
      if (seenCursors.has(cursor)) openAICostsInvalid()
      seenCursors.add(cursor)
      if (index === OPENAI_MAX_PAGES - 1) openAICostsInvalid()
    }
  }

  return {
    windows: [],
    spend: {
      amount: state.count === 0 ? null : state.total,
      currency: 'USD',
      scope: 'organization',
      monthStart: range.start,
      monthEnd: range.end,
    },
  }
}

// ── Magpie gateway ──────────────────────────────────────────────────────────

const MAGPIE_WINDOW_IDS = new Map([
  ['5 hours', '5h'], ['5 hour', '5h'], ['5h', '5h'],
  ['7 days', '7d'], ['7 day', '7d'], ['7d', '7d'],
  ['month', '30d'], ['monthly', '30d'], ['30 days', '30d'], ['30 day', '30d'], ['30d', '30d'],
])

function magpieWindowId(rawName) {
  if (typeof rawName !== 'string') return undefined
  const key = rawName.trim().toLowerCase().replace(/\s+/g, ' ')
  return MAGPIE_WINDOW_IDS.get(key)
}

/**
 * Magpie shows a balance as a localized currency string (for example `¥12.54`
 * or `$3.00`). Convert only forms whose currency is explicit; anything else is
 * preserved as text by the caller rather than guessing a currency.
 */
function parseMagpieBalance(value) {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  const match = /^(US\$|\$|¥|￥|€|£)?\s*(-?[\d,]+(?:\.\d+)?)\s*(CNY|RMB|USD|EUR|GBP|元)?$/i.exec(trimmed)
  if (match === null) return undefined
  const amount = Number(match[2].replace(/,/g, ''))
  if (!Number.isFinite(amount)) return undefined
  const suffix = match[3]?.toUpperCase()
  const currency = suffix === 'RMB' || suffix === '元' ? 'CNY'
    : suffix === 'CNY' || suffix === 'USD' || suffix === 'EUR' || suffix === 'GBP' ? suffix
      : match[1] === 'US$' ? 'USD'
        : match[1] === '€' ? 'EUR'
          : match[1] === '£' ? 'GBP'
            : match[1] === '$' ? 'USD'
              : match[1] === '¥' || match[1] === '￥' ? 'CNY'
                : undefined
  if (currency === undefined) return undefined
  return { amount, currency }
}

function parseMagpieWindow(raw, index) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return undefined
  const used = toFiniteNumber(raw.used)
  if (used === undefined) return undefined
  const name = typeof raw.name === 'string' ? raw.name.trim() : ''
  const mapped = magpieWindowId(name)
  const resetsAt = normalizeResetAt(raw.resetsAt)
  return {
    id: mapped ?? `magpie-${index}`,
    usedPercent: clampPercent(used),
    ...(mapped === undefined && name !== '' ? { label: name.slice(0, 48) } : {}),
    ...(resetsAt === undefined ? {} : { resetsAt }),
  }
}

/**
 * Parse Magpie's local GET /v1/magpie/quotas snapshot. Magpie may track several
 * upstream accounts behind one DSH provider; each is kept separate so the UI can
 * choose the account named by the active model (for example opencode-go/model).
 */
export function parseMagpieQuotas(payload) {
  const root = asRecord(payload)
  if (root === undefined || !Array.isArray(root.data)) {
    throw new SourceError('parse', 'Magpie quota response contains no data list')
  }
  const accounts = []
  for (const raw of root.data) {
    const item = asRecord(raw)
    if (item === undefined) continue
    const provider = typeof item.provider === 'string' ? item.provider.trim() : ''
    if (provider === '') continue
    const name = typeof item.name === 'string' && item.name.trim() !== '' ? item.name.trim() : provider
    const windows = []
    if (Array.isArray(item.windows)) {
      item.windows.forEach((window, index) => {
        const parsed = parseMagpieWindow(window, index)
        if (parsed !== undefined) windows.push(parsed)
      })
    }
    const account = {
      provider,
      name,
      kind: typeof item.kind === 'string' && item.kind !== '' ? item.kind : (windows.length > 0 ? 'plan' : 'balance'),
      windows,
    }
    if (item.balance !== undefined && item.balance !== null) {
      const balance = parseMagpieBalance(item.balance)
      if (balance === undefined) {
        if (typeof item.balance === 'string' && item.balance.trim() !== '') account.balanceText = item.balance.trim().slice(0, 48)
        else if (typeof item.balance === 'number' && Number.isFinite(item.balance)) account.balanceText = String(item.balance)
      } else {
        account.balance = balance
      }
    }
    if (windows.length === 0 && account.balance === undefined && account.balanceText === undefined) continue
    if (item.last === true) account.last = true
    accounts.push(account)
  }
  if (accounts.length === 0) {
    throw new SourceError('empty', 'Magpie has not reported any quota accounts yet')
  }
  return { windows: [], magpieAccounts: accounts }
}

/** Read the current account quotas from a local or remote Magpie gateway. */
export async function readMagpieQuotas({ baseUrl, apiKey, signal, fetchImpl, timeoutMs, now: _now } = {}) {
  const origin = (typeof baseUrl === 'string' && baseUrl.trim() !== '' ? baseUrl.trim() : MAGPIE_DEFAULT_BASE_URL).replace(/\/v\d+$/i, '').replace(/\/+$/, '')
  const fetchJson = createJsonFetcher({ fetchImpl, signal, timeoutMs })
  const headers = { accept: 'application/json' }
  if (typeof apiKey === 'string' && apiKey.trim() !== '') headers.authorization = `Bearer ${apiKey.trim()}`
  const payload = await fetchJson({ url: `${origin}/v1/magpie/quotas`, headers, redirect: 'error' })
  return parseMagpieQuotas(payload)
}

// ── HTTP transport ──────────────────────────────────────────────────────────

const MAX_RESPONSE_CHARS = 2_000_000
const DEFAULT_TIMEOUT_MS = 15_000

function errorMessage(error) {
  if (!(error instanceof Error)) return 'Network request failed'
  const code = error.code ?? error.cause?.code
  if (typeof code === 'string' && /^[A-Z_0-9]+$/.test(code)) return `Network request failed (${code})`
  return error.name === 'AbortError' || error.name === 'TimeoutError' ? 'Request timed out' : 'Network request failed'
}

/**
 * Fetch JSON with a wall-clock timeout bridged to the plugin lifecycle signal.
 * The caller provides `fetchJson` to `readOpenAIOrganizationSpend`; unit tests
 * use this same transport with an injected fetch.
 */
export function createJsonFetcher({ fetchImpl = globalThis.fetch, signal, timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  if (typeof fetchImpl !== 'function') throw new SourceError('network', 'Fetch is unavailable in this host')
  return async function fetchJson(request) {
    if (signal?.aborted) throw new SourceError('network', 'Request cancelled')
    const controller = new AbortController()
    const abortFromParent = () => controller.abort()
    signal?.addEventListener('abort', abortFromParent, { once: true })
    // Keep the timeout referenced until the request settles. An unref'd timer
    // lets Node 22 exit while fetch is still pending, so the abort path never
    // runs and the caller's awaited timeout becomes an unfinished test promise.
    // The finally block always clears it, so a settled request holds no handle.
    const timer = setTimeout(() => controller.abort(), Math.max(1, timeoutMs))
    try {
      let response
      try {
        response = await fetchImpl(request.url, {
          method: 'GET',
          headers: request.headers,
          redirect: request.redirect ?? 'follow',
          signal: controller.signal,
        })
      } catch (error) {
        if (signal?.aborted) throw new SourceError('network', 'Request cancelled')
        throw new SourceError('network', errorMessage(error))
      }
      if (!response.ok) {
        const kind = response.status === 401 || response.status === 403 ? 'auth' : 'http'
        throw new SourceError(kind, kind === 'auth'
          ? `HTTP ${response.status}: the provider rejected this credential`
          : `HTTP ${response.status}: the provider could not answer the usage request`)
      }
      let text
      try {
        text = await response.text()
      } catch (error) {
        throw new SourceError('network', errorMessage(error))
      }
      if (text.length > MAX_RESPONSE_CHARS) throw new SourceError('parse', 'Provider response is too large')
      try {
        return JSON.parse(text)
      } catch {
        throw new SourceError('parse', 'Provider returned invalid JSON')
      }
    } finally {
      clearTimeout(timer)
      signal?.removeEventListener('abort', abortFromParent)
    }
  }
}

function authHeaders(apiKey, extra = {}) {
  return { authorization: `Bearer ${apiKey}`, accept: 'application/json', ...extra }
}

function zaiCandidates(baseUrl, apiKey) {
  const primary = zaiBase(baseUrl)
  const params = { url: `${primary}/api/monitor/usage/quota/limit`, headers: authHeaders(apiKey) }
  if (baseUrl) return [params]
  const mirror = primary === 'https://api.z.ai' ? 'https://open.bigmodel.cn' : 'https://api.z.ai'
  return [params, { ...params, url: `${mirror}/api/monitor/usage/quota/limit` }]
}

/**
 * @param {{ sourceId: string, mode: string, apiKey: string, baseUrl?: string, now: number, signal?: AbortSignal, fetchImpl?: typeof fetch, timeoutMs?: number }} input
 */
export async function readHttpTarget(input) {
  const timeoutMs = input.timeoutMs ?? DEFAULT_TIMEOUT_MS
  const signal = input.signal
  const fetchJson = createJsonFetcher({ fetchImpl: input.fetchImpl, signal, timeoutMs })
  const { sourceId, mode, apiKey, baseUrl } = input

  if (sourceId === 'deepseek' && mode === 'api') {
    const base = stripApiVersion(baseUrl) ?? 'https://api.deepseek.com'
    const payload = await fetchJson({ url: `${base}/user/balance`, headers: authHeaders(apiKey) })
    return parseDeepSeekBalance(payload)
  }

  if (sourceId === 'zai' && mode === 'coding-plan') {
    const candidates = zaiCandidates(baseUrl, apiKey)
    let lastError
    for (const request of candidates) {
      try {
        return parseZaiUsage(await fetchJson(request))
      } catch (error) {
        lastError = error instanceof SourceError ? error : new SourceError('network', 'Network request failed')
        if (signal?.aborted || lastError.kind !== 'network') break
      }
    }
    throw lastError ?? new SourceError('network', 'z.ai quota request failed')
  }

  if (sourceId === 'kimi' && mode === 'coding-plan') {
    const base = (stripApiVersion(baseUrl) ?? 'https://api.kimi.com').replace(/\/coding$/i, '')
    const payload = await fetchJson({
      url: `${base}/coding/v1/usages`,
      headers: authHeaders(apiKey, { 'user-agent': 'KimiCLI/1.6' }),
    })
    return parseKimiUsage(payload)
  }

  if (sourceId === 'kimi' && mode === 'api') {
    const base = stripApiVersion(baseUrl) ?? 'https://api.moonshot.cn'
    const payload = await fetchJson({ url: `${base}/v1/users/me/balance`, headers: authHeaders(apiKey) })
    return parseMoonshotBalance(payload)
  }

  if (sourceId === 'opencode' && mode === 'coding-plan') {
    const payload = await fetchJson({
      url: `${opencodeBase(baseUrl)}/zen/go/v1/usage`,
      headers: authHeaders(apiKey, {
        'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      }),
    })
    return parseOpenCodeUsage(payload)
  }

  if (sourceId === 'openai' && mode === 'admin') {
    return readOpenAIOrganizationSpend({
      apiKey,
      now: input.now,
      signal,
      fetchJson,
    })
  }

  throw new SourceError('config', `No usage adapter for ${sourceId}:${mode}`)
}

export function builtinOriginAllowed(sourceId, baseUrl) {
  try {
    return (BUILTIN_ORIGINS[sourceId] ?? []).includes(new URL(baseUrl).origin)
  } catch {
    return false
  }
}

export function sourceCatalogView() {
  return SOURCE_CATALOG.map(source => ({
    id: source.id,
    name: source.name,
    modes: [...source.modes],
    defaultRefs: Object.fromEntries(source.modes.map(mode => [mode, [...(SOURCE_DEFAULT_REFS[source.id]?.[mode] ?? [])]])),
  }))
}
