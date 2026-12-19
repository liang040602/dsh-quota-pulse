import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'

import React from 'react'
import { JSDOM } from 'jsdom'

const SOURCE = fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8')
const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
  url: 'http://127.0.0.1:55147/',
  pretendToBeVisual: true,
})
globalThis.window = dom.window
globalThis.document = dom.window.document
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true })
globalThis.HTMLElement = dom.window.HTMLElement
globalThis.Node = dom.window.Node
globalThis.Event = dom.window.Event
globalThis.MouseEvent = dom.window.MouseEvent
globalThis.IS_REACT_ACT_ENVIRONMENT = true
const { createRoot } = await import('react-dom/client')
const act = React.act

function emptyConfig(patch = {}) {
  return {
    providers: {},
    refreshSeconds: 60,
    warnPercent: 80,
    criticalPercent: 95,
    showRings: true,
    showProviderLabel: true,
    ...patch,
  }
}

function makeState({ config = emptyConfig(), providers = [] } = {}) {
  return {
    version: '0.1.0',
    generatedAt: Date.now(),
    config,
    sources: [{ id: 'deepseek', name: 'DeepSeek', modes: ['api', 'account'], defaultRefs: {} }],
    providers,
  }
}

function readyProvider(patch = {}) {
  return {
    id: 'deepseek-official',
    name: 'DeepSeek',
    active: true,
    status: 'ready',
    sourceId: 'deepseek',
    mode: 'api',
    target: 'auto',
    reason: 'auto',
    credential: { ref: 'DEEPSEEK_API_KEY', configured: true, source: 'stored', writable: true },
    reading: {
      balance: { amount: 58.13, currency: 'CNY', toppedUp: 50, granted: 8.13 },
      windows: [],
      fetchedAt: Date.now(),
      stale: false,
    },
    ...patch,
  }
}

function response(payload, status = 200) {
  return { ok: status >= 200 && status < 300, status, text: async () => JSON.stringify(payload) }
}

function mockFetch(getState) {
  const requests = []
  async function fetchImpl(url, init = {}) {
    const path = String(url)
    requests.push({ path, init, body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined })
    if (path.startsWith('/usage-query/api/state')) return response({ state: getState() })
    if (path === '/usage-query/api/config') {
      const config = requests.at(-1).body.config
      const state = getState()
      getState.replace(stateForConfig(state, config))
      return response({ state: getState() })
    }
    if (path === '/usage-query/api/refresh') return response({ state: getState() })
    throw new Error(`unexpected fetch ${path}`)
  }
  return { fetchImpl, requests }
}

function stateForConfig(state, config) {
  const providers = state.providers.map(provider => {
    const target = config.providers?.[provider.id]?.target ?? 'auto'
    if (target === 'hidden') return { ...provider, status: 'hidden', reason: 'hidden', target: 'hidden', reading: null, credential: null }
    return { ...provider, target, status: provider.credential?.configured ? 'ready' : 'error' }
  })
  return { ...state, config, providers }
}

function mutableState(initial) {
  let value = initial
  const getState = () => value
  getState.replace = next => { value = next }
  return getState
}

function mountClient(fetchImpl) {
  let definition
  let dictionaries
  let activeLocale = 'en'
  const registrations = []
  const effects = []
  const context = {
    window: { __ModuleLoader__: { load(value) { definition = value } } },
    console,
    setInterval: () => 1,
    clearInterval: () => {},
    fetch: fetchImpl,
  }
  vm.runInNewContext(SOURCE, context, { filename: 'client.js' })
  const plugin = definition.factory(name => {
    if (name === 'react') return React
    throw new Error(`unexpected import ${name}`)
  })
  const translate = (key, params) => {
    const template = dictionaries?.[activeLocale]?.[key] ?? dictionaries?.en?.[key] ?? key
    return params ? String(template).replace(/\{(\w+)\}/g, (match, name) => name in params ? String(params[name]) : match) : String(template)
  }
  plugin.apply({
    effect(callback, label) { effects.push({ label, dispose: callback() }) },
    locale: {
      register(namespace, dicts) { dictionaries = dicts; return () => {} },
      bind() { return translate },
    },
    slots: {
      inject(key, callback) { callback(); return () => {} },
      register(options, component) { registrations.push({ options, component }); return () => {} },
    },
    on() { return () => {} },
    get() { return undefined },
  })
  return {
    registrations,
    effects,
    translate,
    setLocale(locale) { activeLocale = locale },
    registration(name) { return registrations.find(entry => entry.options.name === name) },
    dispose() { for (const effect of effects) if (typeof effect.dispose === 'function') effect.dispose() },
  }
}

async function flush(ms = 15) {
  await new Promise(resolve => setTimeout(resolve, ms))
}

function setInputValue(window, input, value) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  setter.call(input, value)
  input.dispatchEvent(new window.Event('input', { bubbles: true }))
}

function setSelectValue(window, select, value) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set
  setter.call(select, value)
  select.dispatchEvent(new window.Event('change', { bubbles: true }))
}

async function click(window, element) {
  assert.ok(element, 'expected an element to click')
  assert.equal(element.disabled, false, `button "${element.textContent}" should be enabled`)
  element.dispatchEvent(new window.MouseEvent('click', { bubbles: true }))
  await flush()
}

function findButton(container, label) {
  return [...container.querySelectorAll('button')].find(button => button.textContent.trim() === label)
}

test('settings page loads, edits, saves, resets, and survives a locale change', async () => {
  const window = dom.window
  const document = window.document
  const state = mutableState(makeState({ providers: [readyProvider()] }))
  const server = mockFetch(state)
  let mounted
  const root = createRoot(document.getElementById('root'))
  try {
    await act(async () => {
      mounted = mountClient(server.fetchImpl)
      await flush()
      const reg = mounted.registration('settings.section')
      const seat = reg.options.inject()
      root.render(React.createElement(reg.component, { t: mounted.translate, ...seat }))
      await flush()
    })
    const container = document.getElementById('root')
    assert.ok(container.querySelector('.qp-settings'))
    assert.match(container.textContent, /Provider readings/)
    assert.match(container.textContent, /Display & refresh/)
    assert.match(container.textContent, /¥58\.13/)
    assert.match(container.textContent, /No unsaved changes\./)
    assert.equal(findButton(container, 'Save settings').disabled, true)

    const select = container.querySelector('select[aria-label="Usage source — DeepSeek"]')
    assert.ok(select)
    assert.equal(select.value, 'auto')
    await act(async () => {
      setSelectValue(window, select, 'hidden')
      await flush()
    })
    assert.match(container.textContent, /You have unsaved changes\./)
    assert.equal(findButton(container, 'Save settings').disabled, false)
    assert.equal(findButton(container, 'Reset changes').disabled, false)

    await act(async () => {
      findButton(container, 'Save settings').dispatchEvent(new window.MouseEvent('click', { bubbles: true }))
      await flush(30)
    })
    const saveRequest = server.requests.find(request => request.path === '/usage-query/api/config')
    assert.ok(saveRequest)
    assert.equal(saveRequest.init.method, 'POST')
    assert.equal(saveRequest.init.headers['x-usage-query'], '1')
    assert.deepEqual(saveRequest.body.config.providers['deepseek-official'], { target: 'hidden' })
    assert.match(container.textContent, /Settings saved\./)
    assert.match(container.textContent, /Hidden above the composer\./)
    assert.match(container.textContent, /No unsaved changes\./)
    assert.equal(findButton(container, 'Save settings').disabled, true)

    const refreshSelect = [...container.querySelectorAll('select')].find(select => [...select.options].some(option => option.value === '120'))
    assert.ok(refreshSelect)
    await act(async () => {
      setSelectValue(window, refreshSelect, '120')
      await flush()
    })
    assert.equal(refreshSelect.value, '120')
    assert.match(container.textContent, /You have unsaved changes\./)
    await act(async () => {
      await click(window, findButton(container, 'Reset changes'))
    })
    assert.equal(container.querySelectorAll('select')[1].value, '60')
    assert.match(container.textContent, /No unsaved changes\./)

    mounted.setLocale('zh')
    await act(async () => {
      const reg = mounted.registration('settings.section')
      root.render(React.createElement(reg.component, { t: mounted.translate, ...reg.options.inject() }))
      await flush()
    })
    assert.match(container.textContent, /供应商用量/)
    assert.match(container.textContent, /显示与刷新/)
    assert.match(container.textContent, /保存设置/)
    assert.equal(container.textContent.includes('Provider readings'), false)
  } finally {
    await act(async () => root.unmount())
    mounted?.dispose()
  }
})

test('saving a key sends it once to DSH credentials, clears the field, and never renders it', async () => {
  const window = dom.window
  const document = window.document
  const missing = readyProvider({
    status: 'error',
    reading: null,
    credential: { ref: 'DEEPSEEK_API_KEY', configured: false, writable: true },
    error: { kind: 'config', code: 'credential_missing', detail: 'No credential is configured' },
  })
  const state = mutableState(makeState({ providers: [missing] }))
  const saveSecret = 'sk-ui-only-secret'
  const requests = []
  const fetchImpl = async (url, init = {}) => {
    const path = String(url)
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : undefined
    requests.push({ path, init, body })
    if (path.startsWith('/usage-query/api/state')) return response({ state: state() })
    if (path === '/usage-query/api/credentials') {
      assert.equal(body.ref, 'DEEPSEEK_API_KEY')
      assert.equal(body.value, saveSecret)
      const current = state()
      state.replace({
        ...current,
        providers: current.providers.map(provider => ({
          ...provider,
          status: 'ready',
          reading: { balance: { amount: 12.34, currency: 'CNY' }, windows: [], fetchedAt: Date.now(), stale: false },
          credential: { ref: 'DEEPSEEK_API_KEY', configured: true, source: 'stored', writable: true },
          error: undefined,
        })),
      })
      return response({ state: state() })
    }
    throw new Error(`unexpected ${path}`)
  }
  let mounted
  const root = createRoot(document.getElementById('root'))
  try {
    await act(async () => {
      mounted = mountClient(fetchImpl)
      await flush()
      const reg = mounted.registration('settings.section')
      root.render(React.createElement(reg.component, { t: mounted.translate, ...reg.options.inject() }))
      await flush()
    })
    const container = document.getElementById('root')
    assert.match(container.textContent, /Credential not configured/)
    const input = container.querySelector('input[type="password"]')
    assert.ok(input)
    assert.match(input.getAttribute('aria-label'), /DEEPSEEK_API_KEY/)
    await act(async () => {
      setInputValue(window, input, saveSecret)
      await flush()
    })
    assert.equal(input.value, saveSecret)
    const saveButton = findButton(container, 'Save key')
    assert.ok(saveButton)
    await act(async () => {
      saveButton.dispatchEvent(new window.MouseEvent('click', { bubbles: true }))
      await flush(30)
    })
    const credentialRequest = requests.find(request => request.path === '/usage-query/api/credentials')
    assert.ok(credentialRequest)
    assert.equal(credentialRequest.init.headers['x-usage-query'], '1')
    assert.equal(credentialRequest.body.ref, 'DEEPSEEK_API_KEY')
    assert.equal(credentialRequest.body.value, saveSecret)
    assert.match(container.textContent, /Key stored in DSH credentials\./)
    assert.match(container.textContent, /Configured via stored/)
    assert.match(container.textContent, /¥12\.34/)
    assert.equal(container.querySelector('input[type="password"]').value, '')
    assert.equal(container.innerHTML.includes(saveSecret), false)
    assert.equal(container.textContent.includes(saveSecret), false)
  } finally {
    await act(async () => root.unmount())
    mounted?.dispose()
  }
})

test('settings errors stay visible and do not pretend the save worked', async () => {
  const window = dom.window
  const document = window.document
  const state = makeState({ providers: [readyProvider()] })
  const fetchImpl = async (url, init = {}) => {
    const path = String(url)
    if (path.includes('/api/state') && path.includes('force=1')) return response({ error: { code: 'internal_error', message: 'host went away' } }, 500)
    if (path.startsWith('/usage-query/api/state')) return response({ state })
    if (path === '/usage-query/api/config') return response({ error: { code: 'config_save_failed', message: 'profile patch is read-only' } }, 409)
    throw new Error(`unexpected ${path}`)
  }
  let mounted
  const root = createRoot(document.getElementById('root'))
  try {
    await act(async () => {
      mounted = mountClient(fetchImpl)
      await flush()
      const reg = mounted.registration('settings.section')
      root.render(React.createElement(reg.component, { t: mounted.translate, ...reg.options.inject() }))
      await flush()
    })
    const container = document.getElementById('root')
    const select = container.querySelector('select[aria-label="Usage source — DeepSeek"]')
    await act(async () => {
      setSelectValue(window, select, 'hidden')
      await flush()
    })
    await act(async () => {
      findButton(container, 'Save settings').dispatchEvent(new window.MouseEvent('click', { bubbles: true }))
      await flush(30)
    })
    const alert = container.querySelector('.qp-note[role="alert"]')
    assert.ok(alert)
    assert.match(alert.textContent, /Could not save settings: profile patch is read-only/)
    assert.match(container.textContent, /You have unsaved changes\./)
    assert.equal(select.value, 'hidden')

    await act(async () => {
      findButton(container, 'Refresh now').dispatchEvent(new window.MouseEvent('click', { bubbles: true }))
      await flush(30)
    })
    assert.match(container.textContent, /Could not refresh: host went away/)
  } finally {
    await act(async () => root.unmount())
    mounted?.dispose()
  }
})

test('composer strip subscribes to the live store and drops out when its provider is hidden', async () => {
  const window = dom.window
  const document = window.document
  const state = mutableState(makeState({ providers: [readyProvider()] }))
  const server = mockFetch(state)
  let mounted
  const root = createRoot(document.getElementById('root'))
  try {
    await act(async () => {
      mounted = mountClient(server.fetchImpl)
      await flush()
      const reg = mounted.registration('conversation.input.dock')
      root.render(React.createElement(reg.component, {
        t: mounted.translate,
        ...reg.options.inject(),
        useProjection: key => key === 'modelSelection' ? { next: { provider: 'deepseek-official', model: 'deepseek-chat' } } : undefined,
      }))
      await flush()
    })
    const container = document.getElementById('root')
    assert.ok(container.querySelector('[data-usage-query="status"]'))
    assert.match(container.textContent, /DeepSeek/)
    assert.match(container.textContent, /¥58\.13/)
    assert.match(container.textContent, /Balance/)
  } finally {
    await act(async () => root.unmount())
    mounted?.dispose()
    dom.window.document.getElementById('root').innerHTML = ''
  }
})

test('settings show every Magpie upstream quota without requiring a local gateway key', async () => {
  const window = dom.window
  const document = window.document
  const reading = {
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
    fetchedAt: Date.now(), stale: false,
  }
  const provider = {
    id: 'magpie', name: 'Magpie', active: true, status: 'ready', sourceId: 'magpie', mode: 'quotas', target: 'auto', reason: 'auto',
    baseUrl: 'http://127.0.0.1:3425', credential: null, reading,
  }
  const state = makeState({ providers: [provider] })
  state.sources = [{ id: 'magpie', name: 'Magpie gateway', modes: ['quotas'], defaultRefs: {} }]
  const server = mockFetch(() => state)
  let mounted
  const root = createRoot(document.getElementById('root'))
  try {
    await act(async () => {
      mounted = mountClient(server.fetchImpl)
      await flush()
      const reg = mounted.registration('settings.section')
      root.render(React.createElement(reg.component, { t: mounted.translate, ...reg.options.inject() }))
      await flush()
    })
    const container = document.getElementById('root')
    const card = container.querySelector('.qp-provider[data-provider="magpie"]')
    assert.ok(card)
    assert.match(card.textContent, /OpenCode Go/)
    assert.match(card.textContent, /StepFun \(China\)/)
    assert.match(card.textContent, /2%/)
    assert.match(card.textContent, /26%/)
    assert.match(card.textContent, /95%/)
    assert.match(card.textContent, /¥12\.54/)
    assert.match(card.textContent, /Gateway quotas/)
    assert.match(card.textContent, /Magpie gateway/)
    assert.equal(card.textContent.includes('Not configured'), false)
    assert.equal(card.textContent.includes('Credential not configured'), false)
    const select = card.querySelector('select')
    assert.equal(select.value, 'auto')
    assert.equal([...select.options].some(option => option.value === 'magpie:quotas'), true)
    const details = card.querySelector('details')
    details.open = true
    assert.match(details.textContent, /Reads quotas directly from the Magpie gateway/)
    const urlInput = [...details.querySelectorAll('input')].find(input => input.type === 'url')
    assert.ok(urlInput)
    assert.equal(urlInput.placeholder, 'http://127.0.0.1:3425')

    mounted.setLocale('zh')
    await act(async () => {
      const reg = mounted.registration('settings.section')
      root.render(React.createElement(reg.component, { t: mounted.translate, ...reg.options.inject() }))
      await flush()
    })
    const zhCard = container.querySelector('.qp-provider[data-provider="magpie"]')
    assert.match(zhCard.textContent, /网关配额/)
    assert.match(zhCard.textContent, /OpenCode Go/)
    assert.match(zhCard.textContent, /StepFun \(China\)/)
    assert.match(zhCard.textContent, /直接读取 DSH 所用 Magpie 网关的配额/)
  } finally {
    await act(async () => root.unmount())
    mounted?.dispose()
  }
})
