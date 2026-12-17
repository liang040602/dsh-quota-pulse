import test from 'node:test'
import assert from 'node:assert/strict'

import {
  SourceError,
  createJsonFetcher,
  parseMagpieQuotas,
  parseDeepSeekAccountBalance,
  parseDeepSeekBalance,
  parseKimiUsage,
  parseMoonshotBalance,
  parseOpenCodeUsage,
  parseZaiUsage,
  readMagpieQuotas,
  readHttpTarget,
  readOpenAIOrganizationSpend,
  utcMonthRange,
} from '../src/host/sources.js'

function response(payload, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => (typeof payload === 'string' ? payload : JSON.stringify(payload)),
  }
}

function scripted(responses) {
  const calls = []
  const fetch = async (url, init) => {
    calls.push({ url: String(url), init })
    const next = responses.shift()
    if (next instanceof Error) throw next
    if (typeof next === 'function') return next(url, init)
    if (next === undefined) throw new Error('unexpected request')
    return next
  }
  return { fetch, calls }
}

test('DeepSeek API balance prefers a funded CNY wallet and keeps its breakdown', () => {
  const reading = parseDeepSeekBalance({
    is_available: true,
    balance_infos: [
      { currency: 'USD', total_balance: '0.00', granted_balance: '0.00', topped_up_balance: '0.00' },
      { currency: 'CNY', total_balance: '58.13', granted_balance: '8.13', topped_up_balance: '50.00' },
      { currency: 'EUR', total_balance: 'not-a-number' },
    ],
  })
  assert.deepEqual(reading, {
    balance: { amount: 58.13, currency: 'CNY', granted: 8.13, toppedUp: 50 },
    windows: [],
  })
  assert.equal(parseDeepSeekBalance({ balance_infos: [{ currency: 'CNY', total_balance: 0 }] }).balance.amount, 0)
  assert.throws(() => parseDeepSeekBalance({ balance_infos: [{ currency: 'CNY', total_balance: 'bad' }] }), SourceError)
})

test('DeepSeek account balance adds topped-up and bonus wallets per currency', () => {
  const payload = {
    status: 'ready',
    value: [
      { currency: 'CNY', balance: '10.25' },
      { currency: 'USD', balance: '1.00' },
    ],
    bonusWallets: [
      { currency: 'CNY', balance: 5.5 },
      { currency: 'USD', balance: 0 },
    ],
  }
  assert.deepEqual(parseDeepSeekAccountBalance(payload), {
    balance: { amount: 15.75, currency: 'CNY', granted: 5.5, toppedUp: 10.25 },
    windows: [],
  })
  assert.throws(() => parseDeepSeekAccountBalance({ status: 'failed' }), error => error.kind === 'http')
  assert.throws(() => parseDeepSeekAccountBalance({ status: 'ready', value: [], bonusWallets: [] }), error => error.kind === 'parse')
})

test('z.ai quota parser keeps 5h and 7d windows and ignores non-coding limits', () => {
  const reading = parseZaiUsage({
    code: 200,
    msg: 'success',
    success: true,
    data: {
      limits: [
        { type: 'TOKENS_LIMIT', unit: 3, percentage: 12, nextResetTime: 1797451200000 },
        { type: 'CREDIT_LIMIT', unit: 6, percentage: 59, nextResetTime: '2026-12-20T00:00:00Z' },
        { type: 'TIME_LIMIT', unit: 5, percentage: 99 },
      ],
    },
  })
  assert.deepEqual(reading.windows, [
    { id: '5h', usedPercent: 12, resetsAt: 1797451200000 },
    { id: '7d', usedPercent: 59, resetsAt: Date.parse('2026-12-20T00:00:00Z') },
  ])
})

test('z.ai quota parser accepts nested data and computes percentage from counters', () => {
  const reading = parseZaiUsage({
    data: { data: { limits: [{ type: 'TOKENS_LIMIT', unit: 3, currentValue: 25, usage: 100 }] } },
  })
  assert.equal(reading.windows[0].id, '5h')
  assert.equal(reading.windows[0].usedPercent, 25)
})

test('z.ai error envelopes become auth failures rather than parse failures', () => {
  assert.throws(() => parseZaiUsage({ success: false, code: 1000, msg: 'Authentication Failed' }), error => error.kind === 'auth')
  assert.throws(() => parseZaiUsage({ success: false, code: 2001, msg: 'rate limited' }), error => error.kind === 'http')
  assert.throws(() => parseZaiUsage({ success: true, data: { limits: [] } }), error => error.kind === 'parse')
})

test('Moonshot returns its CNY balance and Kimi Code prefers ratio pools', () => {
  assert.deepEqual(parseMoonshotBalance({ available_balance: 88.5, cash_balance: 90 }), {
    balance: { amount: 88.5, currency: 'CNY' },
    windows: [],
  })
  assert.equal(parseMoonshotBalance({ data: { available_balance: '12.30' } }).balance.amount, 12.3)
  assert.throws(() => parseMoonshotBalance({ error: { message: 'bad key' } }), error => error.kind === 'parse')

  const reading = parseKimiUsage({
    usages: {
      limit_5h: { used_ratio: 0.12, reset_time: '2026-12-17T06:00:00Z' },
      limit_7d: { used_ratio: 0.59, reset_time: '2026-12-20T00:00:00Z' },
      limit_month_total: { used_ratio: 0.3 },
      limit_month_code: { used_ratio: 0.6 },
    },
    usage: { limit: 100, used: 70 },
    limits: [
      { window: { duration: 1, timeUnit: 'TIME_UNIT_WEEK' }, detail: { limit: 500, remaining: 200 } },
      { window: { duration: 5, timeUnit: 'TIME_UNIT_HOUR' }, detail: { limit: 50, used: 20 } },
    ],
  })
  assert.deepEqual(reading.windows.map(window => [window.id, window.usedPercent]), [
    ['5h', 12], ['7d', 59], ['month', 30], ['month-code', 60],
  ])
  assert.equal(reading.windows[0].resetsAt, Date.parse('2026-12-17T06:00:00Z'))
})

test('Kimi Code legacy counters still produce quota windows', () => {
  const reading = parseKimiUsage({ usage: { limit: 1000, remaining: 250, resetTime: 1797744000 } })
  assert.equal(reading.windows[0].id, '7d')
  assert.equal(reading.windows[0].usedPercent, 75)
  assert.equal(reading.windows[0].resetsAt, 1797744000000)
  assert.throws(() => parseKimiUsage({ error: { message: 'nope' } }), error => error.kind === 'parse')
})

test('OpenCode usage parser treats percent as 0–100 and accepts both envelopes', () => {
  const root = {
    usage: {
      rolling: { percent: 18, resetsAt: 1797451200 },
      weekly: { percent: 40 },
      monthly: { percent: 1, resetsAt: '2027-01-01T00:00:00Z' },
    },
  }
  const reading = parseOpenCodeUsage(root)
  assert.deepEqual(reading.windows, [
    { id: '5h', usedPercent: 18, resetsAt: 1797451200000 },
    { id: '7d', usedPercent: 40 },
    { id: '30d', usedPercent: 1, resetsAt: Date.parse('2027-01-01T00:00:00Z') },
  ])
  assert.equal(parseOpenCodeUsage({ data: root }).windows.length, 3)
  assert.throws(() => parseOpenCodeUsage({ usage: {} }), error => error.kind === 'parse')
})

test('DeepSeek, z.ai fallback, Kimi, and OpenCode requests use their documented paths and headers', async () => {
  const deepseek = scripted([response({ balance_infos: [{ currency: 'CNY', total_balance: 10 }] })])
  const reading = await readHttpTarget({
    sourceId: 'deepseek', mode: 'api', apiKey: 'ds-key', baseUrl: 'https://api.deepseek.com/v1',
    now: Date.now(), fetchImpl: deepseek.fetch, timeoutMs: 1000,
  })
  assert.equal(reading.balance.amount, 10)
  assert.equal(deepseek.calls[0].url, 'https://api.deepseek.com/user/balance')
  assert.equal(deepseek.calls[0].init.headers.authorization, 'Bearer ds-key')

  const networkFailure = Object.assign(new Error('offline'), { code: 'ECONNRESET' })
  const zai = scripted([
    networkFailure,
    response({ success: true, data: { limits: [{ type: 'TOKENS_LIMIT', unit: 3, percentage: 20 }] } }),
  ])
  const zaiReading = await readHttpTarget({
    sourceId: 'zai', mode: 'coding-plan', apiKey: 'zai-key', now: Date.now(),
    fetchImpl: zai.fetch, timeoutMs: 1000,
  })
  assert.equal(zaiReading.windows[0].usedPercent, 20)
  assert.deepEqual(zai.calls.map(call => new URL(call.url).origin), ['https://open.bigmodel.cn', 'https://api.z.ai'])

  const kimi = scripted([response({ usages: { limit_5h: { used_ratio: 0.2 } } })])
  await readHttpTarget({
    sourceId: 'kimi', mode: 'coding-plan', apiKey: 'kimi-key', baseUrl: 'https://api.kimi.com/coding',
    now: Date.now(), fetchImpl: kimi.fetch, timeoutMs: 1000,
  })
  assert.equal(kimi.calls[0].url, 'https://api.kimi.com/coding/v1/usages')
  assert.equal(kimi.calls[0].init.headers['user-agent'], 'KimiCLI/1.6')

  const opencode = scripted([response({ usage: { rolling: { percent: 5 } } })])
  await readHttpTarget({
    sourceId: 'opencode', mode: 'coding-plan', apiKey: 'oc-key', baseUrl: 'https://opencode.ai/zen/go/v1',
    now: Date.now(), fetchImpl: opencode.fetch, timeoutMs: 1000,
  })
  assert.equal(opencode.calls[0].url, 'https://opencode.ai/zen/go/v1/usage')
  assert.match(opencode.calls[0].init.headers['user-agent'], /Chrome/)
})

function costsPage(data, hasMore, nextPage) {
  return { object: 'page', data, has_more: hasMore, next_page: nextPage }
}

function costBucket(start, end, rows) {
  return {
    object: 'bucket',
    start_time: start,
    end_time: end,
    results: rows.map(([value, currency = 'USD']) => ({
      object: 'organization.costs.result',
      amount: { value, currency },
    })),
  }
}

test('OpenAI organization spend reads every page of the current UTC month and sums major units', async () => {
  const now = Date.UTC(2026, 11, 17, 3, 0, 0)
  const range = utcMonthRange(now)
  const day1 = range.startSeconds
  const day2 = day1 + 86_400
  const fake = scripted([
    response(costsPage([
      costBucket(day1, day2, [[1.25], [2.5, 'usd']]),
    ], true, 'page-2')),
    response(costsPage([
      costBucket(day2, day2 + 86_400, [[0.75]]),
    ], false, null)),
  ])
  const reading = await readOpenAIOrganizationSpend({
    apiKey: 'admin-key', now, fetchJson: async request => {
      const res = await fake.fetch(request.url, { headers: request.headers, redirect: request.redirect })
      return JSON.parse(await res.text())
    },
  })
  assert.deepEqual(reading.spend, {
    amount: 4.5, currency: 'USD', scope: 'organization', monthStart: range.start, monthEnd: range.end,
  })
  assert.equal(fake.calls.length, 2)
  assert.equal(fake.calls[0].init.redirect, 'error')
  assert.equal(new URL(fake.calls[0].url).pathname, '/v1/organization/costs')
  assert.equal(new URL(fake.calls[0].url).searchParams.get('bucket_width'), '1d')
  assert.equal(new URL(fake.calls[0].url).searchParams.has('end_time'), false)
  assert.equal(new URL(fake.calls[1].url).searchParams.get('page'), 'page-2')
  assert.equal(fake.calls[0].init.headers.authorization, 'Bearer admin-key')
})

test('OpenAI spend distinguishes no reported data from an explicit zero', async () => {
  const now = Date.UTC(2026, 11, 17, 3, 0, 0)
  const empty = await readOpenAIOrganizationSpend({
    apiKey: 'admin', now, fetchJson: async () => costsPage([], false, null),
  })
  assert.equal(empty.spend.amount, null)
  const zero = await readOpenAIOrganizationSpend({
    apiKey: 'admin', now, fetchJson: async () => {
      const range = utcMonthRange(now)
      return costsPage([costBucket(range.startSeconds, range.startSeconds + 86_400, [[0]])], false, null)
    },
  })
  assert.equal(zero.spend.amount, 0)
})

test('OpenAI rejects partial, wrong-currency, duplicate, and out-of-month pages', async () => {
  const now = Date.UTC(2026, 11, 17, 3, 0, 0)
  const range = utcMonthRange(now)
  const day1 = range.startSeconds
  const day2 = day1 + 86_400
  const read = payload => readOpenAIOrganizationSpend({ apiKey: 'admin', now, fetchJson: async () => payload })

  await assert.rejects(() => read(costsPage([costBucket(day1, day2, [[1]])], true, null)), /Invalid OpenAI/)
  await assert.rejects(() => read(costsPage([costBucket(day1, day2, [[1, 'EUR']])], false, null)), /Invalid OpenAI/)
  await assert.rejects(() => read(costsPage([
    costBucket(day1, day2, [[1]]), costBucket(day1, day2, [[2]]),
  ], false, null)), /Invalid OpenAI/)
  await assert.rejects(() => read(costsPage([costBucket(range.endSeconds, range.endSeconds + 86_400, [[1]])], false, null)), /Invalid OpenAI/)
  const loops = await readOpenAIOrganizationSpend({
    apiKey: 'admin', now,
    fetchJson: async () => { throw new SourceError('network', 'test stopped') },
  }).catch(error => error)
  assert.equal(loops.kind, 'network')
})

test('OpenAI admin transport is fixed to api.openai.com even if a base URL was supplied', async () => {
  const now = Date.UTC(2026, 11, 17, 3, 0, 0)
  const range = utcMonthRange(now)
  const fake = scripted([
    response(costsPage([costBucket(range.startSeconds, range.startSeconds + 86_400, [[2]])], false, null)),
  ])
  const reading = await readHttpTarget({
    sourceId: 'openai', mode: 'admin', apiKey: 'admin', baseUrl: 'https://evil.example',
    now, fetchImpl: fake.fetch, timeoutMs: 1000,
  })
  assert.equal(reading.spend.amount, 2)
  assert.equal(new URL(fake.calls[0].url).origin, 'https://api.openai.com')
  assert.equal(fake.calls[0].init.redirect, 'error')
})

test('transport classifies auth, HTTP, invalid JSON, and timeout failures', async () => {
  const status = statusCode => createJsonFetcher({
    fetchImpl: async () => response({}, statusCode), timeoutMs: 1000,
  })
  await assert.rejects(() => status(403)({ url: 'https://example.test', headers: {} }), error => error.kind === 'auth')
  await assert.rejects(() => status(503)({ url: 'https://example.test', headers: {} }), error => error.kind === 'http')
  const invalid = createJsonFetcher({ fetchImpl: async () => response('<html>'), timeoutMs: 1000 })
  await assert.rejects(() => invalid({ url: 'https://example.test', headers: {} }), error => error.kind === 'parse')

  const hanging = createJsonFetcher({
    fetchImpl: (url, init) => new Promise((resolve, reject) => {
      init.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })))
    }),
    timeoutMs: 15,
  })
  await assert.rejects(() => hanging({ url: 'https://example.test', headers: {} }), error => error.kind === 'network' && /timed out/.test(error.message))
})

test('a pending request timeout is referenced until fetch settles, then released', async () => {
  const countTimeouts = () => process.getActiveResourcesInfo().filter(name => name === 'Timeout').length
  const baseline = countTimeouts()
  let abortSeen = false
  let settled = false
  const hanging = createJsonFetcher({
    fetchImpl: (url, init) => new Promise((resolve, reject) => {
      init.signal.addEventListener('abort', () => {
        abortSeen = true
        reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))
      })
    }),
    timeoutMs: 35,
  })
  const pending = hanging({ url: 'https://example.test', headers: {} }).finally(() => { settled = true })
  assert.equal(countTimeouts(), baseline + 1, 'the pending timeout must keep the event loop alive')
  await assert.rejects(() => pending, error => error.kind === 'network' && /timed out/.test(error.message))
  assert.equal(settled, true)
  assert.equal(abortSeen, true)
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(countTimeouts(), baseline, 'the timeout handle must be cleared after the request settles')
})

test('Magpie quotas are split per upstream account with normalized windows, reset times and balance', () => {
  const reading = parseMagpieQuotas({
    object: 'list',
    data: [
      {
        provider: 'opencode-go',
        name: 'OpenCode Go',
        kind: 'plan',
        last: true,
        windows: [
          { name: '5 hours', used: 2, remaining: 98, resetsAt: '2026-12-17T13:35:40Z', spendWhy: 'short' },
          { name: '7 days', used: 26.46, remaining: 73.54, resetsAt: '2026-12-21T00:00:00Z' },
          { name: 'Month', used: 95, remaining: 5, resetsAt: '2027-01-05T11:04:55Z' },
          { name: 'Custom cadence', used: 12.34, resetsAt: 'not-a-date' },
          { name: 'invalid', used: 'n/a' },
        ],
      },
      { provider: 'stepfun-cn', name: 'StepFun (China)', kind: 'balance', windows: [], balance: '¥12.54' },
      { provider: 'broken', windows: [{}], balance: null },
    ],
  })
  assert.equal(reading.windows.length, 0)
  assert.equal(reading.magpieAccounts.length, 2)
  const [go, stepfun] = reading.magpieAccounts
  assert.equal(go.provider, 'opencode-go')
  assert.equal(go.name, 'OpenCode Go')
  assert.equal(go.kind, 'plan')
  assert.equal(go.last, true)
  assert.deepEqual(go.windows, [
    { id: '5h', usedPercent: 2, resetsAt: Date.parse('2026-12-17T13:35:40Z') },
    { id: '7d', usedPercent: 26.5, resetsAt: Date.parse('2026-12-21T00:00:00Z') },
    { id: '30d', usedPercent: 95, resetsAt: Date.parse('2027-01-05T11:04:55Z') },
    { id: 'magpie-3', usedPercent: 12.3, label: 'Custom cadence' },
  ])
  assert.equal(stepfun.provider, 'stepfun-cn')
  assert.equal(stepfun.kind, 'balance')
  assert.deepEqual(stepfun.balance, { amount: 12.54, currency: 'CNY' })
  assert.equal(stepfun.last, undefined)
})

test('Magpie balance parser handles explicit currencies and preserves unknown formats as text', () => {
  const parse = balance => parseMagpieQuotas({ data: [{ provider: 'p', name: 'P', windows: [], balance }] }).magpieAccounts[0]
  assert.deepEqual(parse('US$3.00').balance, { amount: 3, currency: 'USD' })
  assert.deepEqual(parse('$3.00').balance, { amount: 3, currency: 'USD' })
  assert.deepEqual(parse('12.50 CNY').balance, { amount: 12.5, currency: 'CNY' })
  assert.deepEqual(parse('€4.20').balance, { amount: 4.2, currency: 'EUR' })
  assert.deepEqual(parse('£1.25').balance, { amount: 1.25, currency: 'GBP' })
  assert.deepEqual(parse('¥0').balance, { amount: 0, currency: 'CNY' })
  assert.equal(parse('120 credits').balance, undefined)
  assert.equal(parse('120 credits').balanceText, '120 credits')
  assert.throws(() => parse(undefined), error => error.kind === 'empty', 'an account with no usable quota or balance is dropped')
})

test('Magpie parser reports empty quota snapshots distinctly from invalid payloads', () => {
  assert.throws(() => parseMagpieQuotas({ object: 'list', data: [] }), error => error instanceof SourceError && error.kind === 'empty')
  assert.throws(() => parseMagpieQuotas({ object: 'list', data: [{ provider: 'p', windows: [] }] }), error => error.kind === 'empty')
  assert.throws(() => parseMagpieQuotas({ error: { message: 'unavailable' } }), error => error.kind === 'parse')
  assert.throws(() => parseMagpieQuotas(null), error => error.kind === 'parse')
})

test('Magpie adapter reads the gateway quota path with optional bearer and refuses redirects', async () => {
  const payload = {
    object: 'list',
    data: [{ provider: 'opencode-go', name: 'OpenCode Go', kind: 'plan', windows: [{ name: '5 hours', used: 2 }] }],
  }
  const withKey = scripted([response(payload)])
  const result = await readMagpieQuotas({
    baseUrl: 'http://127.0.0.1:3425/v1', apiKey: 'local-gateway-secret', fetchImpl: withKey.fetch, timeoutMs: 1000,
  })
  assert.equal(result.magpieAccounts[0].provider, 'opencode-go')
  assert.equal(result.magpieAccounts[0].windows[0].usedPercent, 2)
  assert.equal(withKey.calls[0].url, 'http://127.0.0.1:3425/v1/magpie/quotas')
  assert.equal(withKey.calls[0].init.method, 'GET')
  assert.equal(withKey.calls[0].init.redirect, 'error')
  assert.equal(withKey.calls[0].init.headers.authorization, 'Bearer local-gateway-secret')

  const noKey = scripted([response(payload)])
  await readMagpieQuotas({ baseUrl: 'http://127.0.0.1:3425', fetchImpl: noKey.fetch, timeoutMs: 1000 })
  assert.equal(noKey.calls[0].url, 'http://127.0.0.1:3425/v1/magpie/quotas')
  assert.equal(noKey.calls[0].init.headers.authorization, undefined)

  const denied = scripted([response({}, 401)])
  await assert.rejects(
    () => readMagpieQuotas({ baseUrl: 'http://127.0.0.1:3425', apiKey: 'bad', fetchImpl: denied.fetch, timeoutMs: 1000 }),
    error => error.kind === 'auth',
  )
})
