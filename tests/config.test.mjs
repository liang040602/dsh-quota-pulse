import test from 'node:test'
import assert from 'node:assert/strict'

import {
  BUILTIN_ORIGINS,
  DEFAULT_CONFIG,
  normalizeConfig,
  normalizeEndpoint,
  resolveProvider,
  validateConfig,
} from '../src/host/config.js'

const defaults = () => normalizeConfig({})

test('normalizer fills defaults and clamps hand-edited values', () => {
  const config = normalizeConfig({ refreshSeconds: 2, warnPercent: 99, criticalPercent: 70, showRings: 'yes', unknown: true })
  assert.deepEqual(config, { ...DEFAULT_CONFIG, providers: {}, warnPercent: 99, criticalPercent: 100 })
  assert.equal(normalizeConfig({ refreshSeconds: 120, warnPercent: 70, criticalPercent: 90, showRings: false }).criticalPercent, 90)
})

test('normalizer drops invalid provider fields and keeps valid deviations', () => {
  const config = normalizeConfig({
    providers: {
      'deepseek-official': { target: 'deepseek:api', credentialRef: 'MY_DEEPSEEK', baseUrl: 'https://gateway.example/v1' },
      broken: { target: 'not-a-target', credentialRef: 'bad-name', baseUrl: 'http://insecure.example' },
      'bad\nid': { target: 'hidden' },
    },
  })
  assert.deepEqual(config.providers['deepseek-official'], {
    target: 'deepseek:api',
    credentialRef: 'MY_DEEPSEEK',
    baseUrl: 'https://gateway.example/v1',
  })
  assert.deepEqual(config.providers.broken, { target: 'auto' })
  assert.equal(Object.hasOwn(config.providers, 'bad\nid'), false)
})

test('endpoint validator accepts HTTPS and loopback HTTP only', () => {
  assert.equal(normalizeEndpoint(' https://api.example.com/v1/ '), 'https://api.example.com/v1')
  assert.equal(normalizeEndpoint('http://127.0.0.1:11434/v1'), 'http://127.0.0.1:11434/v1')
  assert.equal(normalizeEndpoint('http://localhost:8080'), 'http://localhost:8080')
  assert.equal(normalizeEndpoint('http://[::1]:8080'), 'http://[::1]:8080')
  assert.equal(normalizeEndpoint(''), '')
  assert.equal(normalizeEndpoint('http://api.example.com'), null)
  assert.equal(normalizeEndpoint('ftp://api.example.com'), null)
  assert.equal(normalizeEndpoint('https://user:pass@api.example.com'), null)
  assert.equal(normalizeEndpoint('https://api.example.com/?token=x'), null)
  assert.equal(normalizeEndpoint('https://api.example.com/#fragment'), null)
  assert.equal(normalizeEndpoint('not a url'), null)
})

test('validateConfig accepts a clean default document', () => {
  const checked = validateConfig(normalizeConfig({}))
  assert.equal(checked.ok, true)
  assert.deepEqual(checked.config, { ...DEFAULT_CONFIG, providers: {} })
})

test('validateConfig rejects bad thresholds, refresh ranges, and unknown fields', () => {
  const base = { ...normalizeConfig({}), providers: {} }
  assert.equal(validateConfig({ ...base, warnPercent: 96, criticalPercent: 95 }).ok, false)
  assert.equal(validateConfig({ ...base, refreshSeconds: 5 }).ok, false)
  assert.equal(validateConfig({ ...base, showRings: 'yes' }).ok, false)
  const unknown = validateConfig({ ...base, providers: { x: { target: 'auto', apiKey: 'should-not-be-here' } } })
  assert.equal(unknown.ok, false)
  assert.match(unknown.errors.join(' '), /unknown field/)
})

test('validateConfig enforces dedicated credentials for custom endpoints and OpenAI admin', () => {
  const base = { ...normalizeConfig({}), providers: {} }
  const customNoKey = validateConfig({
    ...base,
    providers: { glm: { target: 'zai:coding-plan', baseUrl: 'https://gateway.example' } },
  })
  assert.equal(customNoKey.ok, false)
  assert.match(customNoKey.errors.join(' '), /own credential name/)

  const customWithKey = validateConfig({
    ...base,
    providers: { glm: { target: 'zai:coding-plan', baseUrl: 'https://gateway.example', credentialRef: 'GLM_GATEWAY_KEY' } },
  })
  assert.equal(customWithKey.ok, true)

  const adminNoKey = validateConfig({
    ...base,
    providers: { openai: { target: 'openai:admin' } },
  })
  assert.equal(adminNoKey.ok, false)

  const adminWithKey = validateConfig({
    ...base,
    providers: { openai: { target: 'openai:admin', credentialRef: 'OPENAI_ADMIN_READ' } },
  })
  assert.equal(adminWithKey.ok, true)

  const accountWithKey = validateConfig({
    ...base,
    providers: { 'deepseek-account': { target: 'deepseek:account', credentialRef: 'DEEPSEEK_API_KEY' } },
  })
  assert.equal(accountWithKey.ok, false)
})

test('auto-detection maps provider families, including OpenCode before DeepSeek', () => {
  const config = defaults()
  assert.deepEqual(resolveProvider('deepseek-account', config), {
    provider: 'deepseek-account',
    target: 'auto',
    status: 'ready',
    reason: 'auto',
    sourceId: 'deepseek',
    mode: 'account',
    baseUrl: undefined,
    baseUrlPinned: false,
    credentialRefs: [],
  })
  assert.equal(resolveProvider('deepseek-official', config).mode, 'api')
  assert.deepEqual(resolveProvider('deepseek-official', config).credentialRefs, ['DEEPSEEK_API_KEY'])
  assert.equal(resolveProvider('zhipu-glm', config).sourceId, 'zai')
  assert.equal(resolveProvider('zhipu-glm', config).mode, 'coding-plan')
  assert.equal(resolveProvider('kimi-for-coding', config).mode, 'coding-plan')
  assert.equal(resolveProvider('kimi', config).mode, 'api')
  assert.equal(resolveProvider('moonshot', config).mode, 'api')
  const opencode = resolveProvider('opencode-go-deepseek', config)
  assert.equal(opencode.sourceId, 'opencode')
  assert.equal(opencode.mode, 'coding-plan')
  assert.deepEqual(opencode.credentialRefs, ['OPENCODE_GO_API_KEY', 'OPENCODE_API_KEY'])
})

test('unavailable or unknown providers are reported without inventing a source', () => {
  const config = defaults()
  const openai = resolveProvider('openai', config)
  assert.equal(openai.status, 'unsupported')
  assert.equal(openai.reason, 'capability-unavailable')
  assert.equal(resolveProvider('openai-official', config).sourceId, 'openai')
  const gateway = resolveProvider('my-sub2api', config)
  assert.equal(gateway.status, 'unsupported')
  assert.equal(gateway.reason, 'gateway-unsupported')
  const unknown = resolveProvider('mystery-model', config)
  assert.equal(unknown.status, 'unconfigured')
  assert.equal(unknown.reason, 'unknown-source')
})

test('explicit targets and hiding override provider-name hints', () => {
  const config = normalizeConfig({
    providers: {
      'deepseek-official': { target: 'deepseek:account' },
      'kimi': { target: 'kimi:coding-plan' },
      'glm': { target: 'hidden' },
      'zhipu-custom': { target: 'deepseek:api', credentialRef: 'MY_CUSTOM_KEY' },
      'openai': { target: 'openai:admin', credentialRef: 'OPENAI_ADMIN_READ' },
    },
  })
  const account = resolveProvider('deepseek-official', config)
  assert.equal(account.mode, 'account')
  assert.equal(account.reason, 'configured')
  assert.equal(account.baseUrl, undefined)
  assert.equal(resolveProvider('kimi', config).mode, 'coding-plan')
  assert.equal(resolveProvider('glm', config).status, 'hidden')
  const custom = resolveProvider('zhipu-custom', config)
  assert.equal(custom.sourceId, 'deepseek')
  assert.deepEqual(custom.credentialRefs, ['MY_CUSTOM_KEY'])
  const admin = resolveProvider('openai', config)
  assert.equal(admin.status, 'ready')
  assert.equal(admin.mode, 'admin')
  assert.equal(admin.baseUrl, undefined)
  assert.deepEqual(admin.credentialRefs, ['OPENAI_ADMIN_READ'])
})

test('custom endpoints never receive vendor-default credential names', () => {
  const explicit = normalizeConfig({
    providers: { glm: { target: 'zai:coding-plan', baseUrl: 'https://gateway.example' } },
  })
  assert.deepEqual(resolveProvider('glm', explicit).credentialRefs, [])

  const auto = normalizeConfig({
    providers: { 'glm-router': { target: 'auto', baseUrl: 'https://gateway.example' } },
  })
  assert.deepEqual(resolveProvider('glm-router', auto).credentialRefs, [])

  const pinnedToOfficial = normalizeConfig({
    providers: { zhipu: { target: 'zai:coding-plan', baseUrl: 'https://api.z.ai/' } },
  })
  assert.equal(BUILTIN_ORIGINS.zai.includes('https://api.z.ai'), true)
  assert.deepEqual(resolveProvider('zhipu', pinnedToOfficial).credentialRefs, ['ZAI_API_KEY', 'GLM_API_KEY', 'ZHIPU_API_KEY'])
})
