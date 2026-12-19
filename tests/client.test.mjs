import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'

import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

const SOURCE = fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8')

function emptyState() {
  return {
    version: '0.1.0',
    generatedAt: Date.now(),
    config: { providers: {}, refreshSeconds: 60, warnPercent: 80, criticalPercent: 95, showRings: true, showProviderLabel: true },
    sources: [
      { id: 'deepseek', name: 'DeepSeek', modes: ['api', 'account'], defaultRefs: {} },
      { id: 'zai', name: 'z.ai / GLM', modes: ['coding-plan'], defaultRefs: {} },
      { id: 'openai', name: 'OpenAI', modes: ['admin'], defaultRefs: {} },
    ],
    providers: [],
  }
}

function mountClient(fetchImpl) {
  let definition
  let activeLocale = 'en'
  let dictionaries
  const registrations = []
  const effects = []
  const listeners = new Map()
  const intervals = []
  const context = {
    window: { __ModuleLoader__: { load(value) { definition = value } } },
    console,
    setInterval(fn, ms) { intervals.push({ fn, ms }); return intervals.length },
    clearInterval() {},
    fetch: fetchImpl ?? (async () => ({ ok: true, status: 200, text: async () => JSON.stringify({ state: emptyState() }) })),
  }
  vm.runInNewContext(SOURCE, context, { filename: 'client.js' })
  assert.ok(definition)
  const plugin = definition.factory(specifier => {
    if (specifier === 'react') return React
    throw new Error(`unexpected runtime import: ${specifier}`)
  })
  const translate = (key, params) => {
    const template = dictionaries?.[activeLocale]?.[key] ?? dictionaries?.en?.[key] ?? key
    return params ? String(template).replace(/\{(\w+)\}/g, (match, name) => name in params ? String(params[name]) : match) : String(template)
  }
  const ctx = {
    effect(callback, label) {
      const dispose = callback()
      effects.push({ label, dispose })
    },
    locale: {
      register(namespace, dicts) {
        assert.equal(namespace, 'usage-query')
        dictionaries = dicts
        return () => {}
      },
      bind(namespace) {
        assert.equal(namespace, 'usage-query')
        return translate
      },
    },
    slots: {
      inject(key, callback) {
        callback()
        return () => {}
      },
      register(options, component) {
        registrations.push({ options, component })
        return () => {}
      },
    },
    on(name, handler) {
      if (!listeners.has(name)) listeners.set(name, [])
      listeners.get(name).push(handler)
      return () => {}
    },
    get() { return undefined },
  }
  plugin.apply(ctx)
  return {
    definition,
    plugin,
    dictionaries,
    registrations,
    effects,
    intervals,
    translate,
    setLocale(locale) { activeLocale = locale },
    dispose() { for (const effect of effects) if (typeof effect.dispose === 'function') effect.dispose() },
  }
}

test('module id matches the package and runtime imports stay limited to React', () => {
  const mounted = mountClient()
  assert.equal(mounted.definition.id, 'dsh-usage-query')
  assert.deepEqual([...mounted.plugin.inject], ['slots', 'locale'])
  mounted.dispose()
})

test('English and Chinese dictionaries carry the same non-empty keys', () => {
  const mounted = mountClient()
  const en = mounted.dictionaries.en
  const zh = mounted.dictionaries.zh
  assert.deepEqual(Object.keys(zh).sort(), Object.keys(en).sort())
  for (const [key, value] of Object.entries(en)) {
    assert.equal(typeof value, 'string', `en.${key}`)
    assert.ok(value.length > 0, `en.${key} must not be empty`)
    assert.equal(typeof zh[key], 'string', `zh.${key}`)
    assert.ok(zh[key].length > 0, `zh.${key} must not be empty`)
  }
  assert.equal(en.brand, 'Usage Query')
  assert.equal(zh.brand, '用量查询')
  assert.equal(en.sectionLabel, 'Usage Query')
  assert.equal(zh.sectionLabel, '用量查询')
  mounted.dispose()
})

test('apply registers the composer strip, settings section, and plugin-row configuration slot', () => {
  const mounted = mountClient()
  const byName = Object.fromEntries(mounted.registrations.map(entry => [entry.options.name, entry]))
  assert.deepEqual(Object.keys(byName).sort(), ['conversation.input.dock', 'plugins.row.config', 'settings.section'])
  assert.equal(byName['conversation.input.dock'].options.id, 'usage-query')
  assert.equal(byName['conversation.input.dock'].options.locale, 'usage-query')
  assert.equal(byName['settings.section'].options.id, 'usage-query')
  assert.equal(byName['settings.section'].options.label(), 'Usage Query')
  mounted.setLocale('zh')
  assert.equal(byName['settings.section'].options.label(), '用量查询')
  assert.equal(byName['plugins.row.config'].options.key, 'dsh-usage-query#usage-query')
  mounted.setLocale('en')
  const summary = byName['plugins.row.config'].component({ view: 'summary', t: mounted.translate })
  assert.equal(typeof summary, 'string')
  assert.match(summary, /account balance or plan quota/)
  assert.ok(mounted.effects.some(effect => effect.label === 'dsh-usage-query: dictionaries'))
  assert.ok(mounted.effects.some(effect => effect.label === 'dsh-usage-query: polling and lifecycle'))
  assert.ok(mounted.intervals.some(interval => interval.ms === 30_000))
  mounted.dispose()
})

function staticStore(data, status = 'ready', error = null) {
  return {
    getSnapshot: () => ({ status, data, error, refreshing: false }),
    subscribe: () => () => {},
  }
}

function readState(overrides = {}) {
  const base = emptyState()
  return {
    ...base,
    ...overrides,
    config: { ...base.config, ...(overrides.config ?? {}) },
    providers: overrides.providers ?? [],
  }
}

function renderStatus(mounted, data, selection, status = 'ready', error = null) {
  const registration = mounted.registrations.find(entry => entry.options.name === 'conversation.input.dock')
  const t = mounted.translate
  return renderToStaticMarkup(React.createElement(registration.component, {
    t,
    quotaPulse: staticStore(data, status, error),
    useProjection: key => key === 'modelSelection' ? selection : undefined,
  }))
}

test('composer strip renders an API balance for the selected provider', () => {
  const mounted = mountClient()
  const data = readState({
    providers: [{
      id: 'deepseek-official', name: 'DeepSeek', active: true, status: 'ready', sourceId: 'deepseek', mode: 'api', target: 'auto', reason: 'auto',
      credential: { ref: 'DEEPSEEK_API_KEY', configured: true, source: 'stored', writable: true },
      reading: { balance: { amount: 58.13, currency: 'CNY', toppedUp: 50, granted: 8.13 }, windows: [], fetchedAt: Date.now() - 5000, stale: false },
    }],
  })
  const html = renderStatus(mounted, data, { next: { provider: 'deepseek-official', model: 'deepseek-chat' }, lastUsed: null })
  assert.match(html, /data-usage-query="status"/)
  assert.match(html, /data-provider="deepseek-official"/)
  assert.match(html, /data-stale="false"/)
  assert.match(html, /DeepSeek/)
  assert.match(html, /¥58\.13/)
  assert.match(html, /title="[^"]*Source: DeepSeek/)
  assert.match(html, /DEEPSEEK_API_KEY/)
  assert.equal(html.includes('NaN'), false)
  assert.equal(html.includes('undefined'), false)
  mounted.dispose()
})

test('composer strip renders coding-plan rings, percentages, critical color, and reset countdowns', () => {
  const mounted = mountClient()
  const data = readState({
    providers: [{
      id: 'zhipu', name: 'GLM coding', active: true, status: 'ready', sourceId: 'zai', mode: 'coding-plan', target: 'auto', reason: 'auto',
      credential: { ref: 'ZAI_API_KEY', configured: true, writable: true },
      reading: {
        windows: [
          { id: '5h', usedPercent: 12, resetsAt: Date.now() + 3_600_000 },
          { id: '7d', usedPercent: 96, resetsAt: Date.now() + 86_400_000 * 2 },
        ],
        fetchedAt: Date.now(), stale: false,
      },
    }],
  })
  const html = renderStatus(mounted, data, { next: { provider: 'zhipu', model: 'glm-5' } })
  assert.match(html, /5h/)
  assert.match(html, /12%/)
  assert.match(html, /7d/)
  assert.match(html, /96%/)
  assert.match(html, /var\(--dsw-alias-state-error-primary\)/)
  assert.match(html, /<svg/)
  assert.match(html, /1h/)
  assert.equal(html.includes('NaN'), false)
  mounted.dispose()
})

test('composer strip renders organization spend and distinguishes no data', () => {
  const mounted = mountClient()
  const base = {
    id: 'openai', name: 'OpenAI', active: true, status: 'ready', sourceId: 'openai', mode: 'admin', target: 'openai:admin', reason: 'configured',
    credential: { ref: 'OPENAI_ADMIN_READ', configured: true, writable: true },
  }
  const data = readState({
    providers: [{
      ...base,
      reading: {
        windows: [], fetchedAt: Date.now(),
        spend: { amount: 123.45, currency: 'USD', scope: 'organization', monthStart: Date.UTC(2026, 11, 1), monthEnd: Date.UTC(2027, 0, 1) },
        stale: false,
      },
    }],
  })
  const paid = renderStatus(mounted, data, { next: { provider: 'openai', model: 'gpt-5' } })
  assert.match(paid, /\$123\.45/)
  assert.match(paid, /Whole-organization reported spend/)
  const emptyData = readState({ providers: [{ ...base, reading: { windows: [], fetchedAt: Date.now(), spend: { amount: null, currency: 'USD', scope: 'organization', monthStart: 1, monthEnd: 2 }, stale: false } }] })
  const empty = renderStatus(mounted, emptyData, { next: { provider: 'openai', model: 'gpt-5' } })
  assert.match(empty, /No reported spend yet/)
  mounted.dispose()
})

test('composer strip reports stale, error, unsupported, loading, and hidden states', () => {
  const mounted = mountClient()
  const base = {
    id: 'deepseek-official', name: 'DeepSeek', active: true, status: 'ready', sourceId: 'deepseek', mode: 'api', target: 'auto', reason: 'auto',
    credential: { ref: 'DEEPSEEK_API_KEY', configured: true, writable: true },
  }
  const selection = { next: { provider: 'deepseek-official', model: 'deepseek-chat' } }
  const stale = renderStatus(mounted, readState({ providers: [{
    ...base,
    reading: { balance: { amount: 7, currency: 'CNY' }, windows: [], fetchedAt: Date.now() - 120_000, stale: true, error: { kind: 'auth', detail: 'HTTP 403' } },
    error: { kind: 'auth', detail: 'HTTP 403' },
  }] }), selection)
  assert.match(stale, /data-stale="true"/)
  assert.match(stale, /stale/)
  assert.match(stale, /Latest refresh failed: Credential rejected/)
  assert.match(stale, /¥7\.00/)

  const missing = renderStatus(mounted, readState({ providers: [{
    ...base, status: 'error', reading: null, credential: { ref: 'DEEPSEEK_API_KEY', configured: false, writable: true },
    error: { kind: 'config', code: 'credential_missing', detail: 'No credential is configured for DEEPSEEK_API_KEY.' },
  }] }), selection)
  assert.match(missing, /Credential not configured/)
  assert.match(missing, /DEEPSEEK_API_KEY/)

  const unsupported = renderStatus(mounted, readState({ providers: [{
    id: 'openai', name: 'OpenAI', active: true, status: 'unsupported', sourceId: 'openai', mode: null, target: 'auto', reason: 'capability-unavailable', reading: null,
  }] }), { next: { provider: 'openai', model: 'gpt-5' } })
  assert.match(unsupported, /No balance API for this provider/)

  const loading = renderStatus(mounted, null, selection, 'idle')
  assert.match(loading, /Checking balance/)

  const hidden = renderStatus(mounted, readState({ providers: [{ ...base, status: 'hidden', reading: null, reason: 'hidden' }] }), selection)
  assert.equal(hidden, '')

  const noSelection = renderStatus(mounted, readState({ providers: [base] }), undefined)
  assert.equal(noSelection, '')
  mounted.dispose()
})

test('provider names and error details are escaped by React rather than injected as HTML', () => {
  const mounted = mountClient()
  const html = renderStatus(mounted, readState({ providers: [{
    id: 'mystery', name: '<img src=x onerror=alert(1)>', active: true, status: 'unconfigured', sourceId: null, mode: null, target: 'auto', reason: 'unknown-source', reading: null,
  }] }), { next: { provider: 'mystery', model: 'x' } })
  assert.equal(html.includes('<img src=x'), false)
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/)
  mounted.dispose()
})

function magpieStatusData() {
  return readState({
    config: { showRings: true, warnPercent: 80, criticalPercent: 95 },
    providers: [{
      id: 'magpie', name: 'Magpie', active: true, status: 'ready', sourceId: 'magpie', mode: 'quotas', target: 'auto', reason: 'auto',
      credential: { ref: 'MAGPIE_GATEWAY_KEY', configured: true, source: 'stored', writable: true },
      reading: {
        windows: [],
        magpieAccounts: [
          {
            provider: 'opencode-go', name: 'OpenCode Go', kind: 'plan', last: true,
            windows: [
              { id: '5h', usedPercent: 2, resetsAt: Date.now() + 3_600_000 },
              { id: '7d', usedPercent: 26, resetsAt: Date.now() + 86_400_000 * 3 },
              { id: '30d', usedPercent: 95, resetsAt: Date.now() + 86_400_000 * 18 },
            ],
          },
          { provider: 'stepfun-cn', name: 'StepFun (China)', kind: 'balance', windows: [], balance: { amount: 12.54, currency: 'CNY' } },
        ],
        fetchedAt: Date.now() - 5000, stale: false,
      },
    }],
  })
}

test('Magpie provider chooses the upstream quota account named by the active model', () => {
  const mounted = mountClient()
  const data = magpieStatusData()
  const opencode = renderStatus(mounted, data, { next: { provider: 'magpie', model: 'opencode-go/deepseek-v4.1-flash-fast' } })
  assert.match(opencode, /data-provider="magpie"/)
  assert.match(opencode, /OpenCode Go/)
  assert.match(opencode, /5h/)
  assert.match(opencode, /2%/)
  assert.match(opencode, /7d/)
  assert.match(opencode, /26%/)
  assert.match(opencode, /30d/)
  assert.match(opencode, /95%/)
  assert.match(opencode, /Magpie upstream account: OpenCode Go/)
  assert.match(opencode, /30d: 95% used/)
  assert.equal(opencode.includes('¥12.54'), false, 'unrelated StepFun balance stays out of an OpenCode status line')
  assert.equal(opencode.includes('NaN'), false)

  const stepfun = renderStatus(mounted, data, { next: { provider: 'magpie', model: 'stepfun-cn/step-5' } })
  assert.match(stepfun, /StepFun \(China\)/)
  assert.match(stepfun, /¥12\.54/)
  assert.match(stepfun, /Magpie upstream account: StepFun \(China\)/)
  assert.equal(stepfun.includes('7d'), false, 'quota windows of a different upstream account stay hidden')
  assert.equal(stepfun.includes('30d'), false)

  const fallback = renderStatus(mounted, data, { next: { provider: 'magpie', model: 'unknown-upstream/model' } })
  assert.match(fallback, /OpenCode Go/, 'without a provider prefix, fall back to Magpie last-served account')
  assert.match(fallback, /95%/)
  mounted.dispose()
})

test('Magpie route labels preserve unknown window names and honor display options', () => {
  const mounted = mountClient()
  const data = magpieStatusData()
  const account = data.providers[0].reading.magpieAccounts[0]
  account.windows.push({ id: 'magpie-3', label: 'Custom cadence', usedPercent: 12.5, resetsAt: Date.now() + 86_400_000 })
  const html = renderStatus(mounted, data, { next: { provider: 'magpie', model: 'opencode-go/model' } })
  assert.match(html, /Custom cadence/)
  assert.match(html, /12\.5%/)
  assert.match(html, /title="[^"]*Custom cadence: 12\.5% used/)

  data.config.showProviderLabel = false
  data.config.showRings = false
  const compact = renderStatus(mounted, data, { next: { provider: 'magpie', model: 'opencode-go/model' } })
  assert.equal(/<svg/.test(compact), false)
  assert.equal(/Magpie<\/span><span aria-hidden/.test(compact), false)
  assert.match(compact, /95%/, 'quota numbers stay visible without provider label or rings')
  mounted.dispose()
})

test('Magpie reports a missing quota snapshot with a specific message', () => {
  const mounted = mountClient()
  const data = readState({
    providers: [{
      id: 'magpie', name: 'Magpie', active: true, status: 'error', sourceId: 'magpie', mode: 'quotas', target: 'auto', reason: 'auto',
      credential: null, reading: null, error: { kind: 'empty', detail: 'Magpie has not reported any quota accounts yet' },
    }],
  })
  const html = renderStatus(mounted, data, { next: { provider: 'magpie', model: 'opencode-go/model' } })
  assert.match(html, /Magpie hasn&#x27;t reported any quota or balance data yet\./)
  mounted.dispose()
})
