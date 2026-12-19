/**
 * Usage Query browser module.
 *
 * The module loader supplies React through `require`; this file intentionally
 * imports no DSH client package at runtime. All UI is contributed through slots,
 * uses host theme aliases, and talks only to the plugin's same-origin API.
 */
window.__ModuleLoader__.load({
  id: 'dsh-usage-query',
  factory(require) {
    const React = require('react')
    const { useEffect, useRef, useState } = React
    const h = React.createElement

    const NS = 'usage-query'
    const API = '/usage-query/api'
    const POLL_MS = 30_000
    const SETTINGS_ID = 'usage-query'
    const STATUS_ID = 'usage-query'

    const en = {
      localeTag: 'en-US',
      brand: 'Usage Query',
      sectionLabel: 'Usage Query',
      configSummary: "Shows account balance or plan quota above the composer and lets you choose each provider's usage source.",
      subtitle: 'Keep the account behind your current model in view. Usage Query shows one account-level reading above the composer and never stores a history of your bills.',
      checking: 'Checking balance…',
      checkingProvider: 'Checking',
      unavailable: 'Usage Query cannot reach its host service right now.',
      unknownProvider: 'No usage source detected',
      stateGatewayUnsupported: 'Gateway usage is not supported',
      stateCapabilityUnavailable: 'No balance API for this provider',
      stateUnconfigured: 'Choose a usage source in settings',
      stateUnsupportedReason: 'Open Settings → Usage Query to map this provider to a supported source.',
      staleShort: 'stale',
      staleTooltip: 'Showing the last successful reading. Latest refresh failed: {message}',
      errorAuth: 'Credential rejected',
      errorHttp: 'Provider temporarily unavailable',
      errorParse: 'Unexpected provider response',
      errorNetwork: 'Network unavailable',
      errorConfig: 'Configuration needed',
      errorCredentialMissingShort: 'Credential not configured',
      errorCredentialRequiredShort: 'Credential mapping needed',
      errorAccountSignInShort: 'DeepSeek account not signed in',
      errorGenericShort: 'Reading unavailable',
      resettingSoon: 'resetting soon',
      durationSeconds: '{seconds}s',
      durationMinutes: '{minutes}m',
      durationHoursOnly: '{hours}h',
      durationDaysOnly: '{days}d',
      durationHoursMinutes: '{hours}h {minutes}m',
      durationDaysHours: '{days}d {hours}h',
      justNow: 'just now',
      minutesAgo: '{n}m ago',
      hoursAgo: '{n}h ago',
      daysAgo: '{n}d ago',
      updatedAgo: 'Updated {age}',
      noReportedSpend: 'No reported spend yet',
      tooltipSource: 'Source: {source}',
      tooltipMode: 'Reading: {mode}',
      tooltipUsed: '{label}: {percent}% used',
      tooltipResets: 'resets {time}',
      tooltipBalanceComposition: 'Topped up {toppedUp} · Granted {granted}',
      tooltipOrgSpend: 'Whole-organization reported spend for {month} (UTC). This is not a balance or budget.',
      tooltipFetched: 'Updated {age}',
      tooltipCredential: 'Credential name: {ref}',
      tooltipAuto: 'Mode: auto-detect',
      tooltipChecking: 'Waiting for the first reading.',
      modeApi: 'API balance',
      modeAccount: 'DSH account balance',
      modeCodingPlan: 'Coding plan',
      modeQuotas: 'Gateway quotas',
      modeAdmin: 'Organization monthly spend',
      window5h: '5h',
      window7d: '7d',
      window30d: '30d',
      windowMonth: 'Month',
      windowMonthCode: 'Coding month',
      refreshNow: 'Refresh now',
      refreshing: 'Refreshing…',
      providerCardTitle: 'Provider readings',
      providerCardDesc: 'Choose what each model provider should read. Auto-detect uses the key DSH already holds and needs no setup.',
      providersEmpty: 'No model providers have been added yet. Add one in DSH Models, then reopen this page.',
      usageSource: 'Usage source',
      advanced: 'Advanced',
      credentialName: 'Credential name',
      credentialHint: 'A name such as DEEPSEEK_API_KEY — never the key itself.',
      baseUrl: 'API base URL',
      baseUrlHint: 'Optional. HTTPS only (HTTP is allowed on localhost). A custom host must use its own credential name.',
      accountHint: 'Uses the DeepSeek account signed in through DSH. No API key is needed and endpoint overrides are ignored.',
      openaiAdminHint: "Uses a dedicated organization Admin key to read this UTC month's reported USD spend. Ordinary API keys are never tried.",
      savedCredential: 'Credential for saved settings',
      configuredVia: 'Configured via {source}',
      notConfigured: 'Not configured',
      readonlyCredential: 'Read-only here — managed by DSH or the environment.',
      saveKeyPlaceholder: 'Paste a key to store in DSH credentials',
      saveKey: 'Save key',
      savingKey: 'Saving…',
      clearKey: 'Remove saved key',
      keySaved: 'Key stored in DSH credentials.',
      keyCleared: 'Saved key removed.',
      keyFailed: 'Could not save the key: {message}',
      clearFailed: 'Could not remove the key: {message}',
      draftCredentialNote: 'Key actions use the saved settings. Save your draft first if you changed the mode, credential name or endpoint.',
      autoCredentialPlaceholder: 'Auto — provider default name',
      autoCredentialHint: "Leave empty to try the provider's default credential names in order.",
      noCredentialMapping: 'Save a dedicated credential name for this provider before adding a key.',
      prefsTitle: 'Display & refresh',
      prefsDesc: 'Tune how often Usage Query checks your account and when progress rings change color.',
      refreshEvery: 'Automatic refresh',
      secondsShort: '{value}s',
      warnAt: 'Warning threshold',
      criticalAt: 'Critical threshold',
      thresholdsHint: 'Thresholds are used percentages. Rings turn amber at the warning threshold and red at the critical threshold.',
      showRings: 'Show progress rings',
      showProviderLabel: 'Show provider name',
      saveSettings: 'Save settings',
      saving: 'Saving…',
      settingsSaved: 'Settings saved.',
      saveFailed: 'Could not save settings: {message}',
      resetChanges: 'Reset changes',
      unsavedChanges: 'You have unsaved changes.',
      noUnsavedChanges: 'No unsaved changes.',
      loadingSettings: 'Loading account settings…',
      loadFailed: 'Could not load Usage Query: {message}',
      refreshFailed: 'Could not refresh: {message}',
      retry: 'Retry',
      hiddenStatus: 'Hidden above the composer.',
      signedIn: 'Signed in through DSH',
      notSignedIn: 'Not signed in through DSH',
      providerSavedOnly: 'Saved only',
      modeAutoOption: 'Auto-detect',
      modeHiddenOption: 'Hide this provider',
      optionDeepSeekApi: 'DeepSeek · API key balance',
      optionDeepSeekAccount: 'DeepSeek · DSH account balance',
      optionZai: 'z.ai / GLM · coding plan',
      optionKimiApi: 'Kimi / Moonshot · API balance',
      optionKimiCoding: 'Kimi Code · coding plan',
      optionOpenCode: 'OpenCode Zen Go · coding plan',
      optionMagpie: 'Magpie · upstream quotas & balances',
      optionOpenAIAdmin: 'OpenAI · organization monthly spend (Admin key)',
      magpieUpstream: 'Magpie upstream account: {name}',
      noQuotaData: "Magpie hasn't reported any quota or balance data yet.",
      magpieGatewayHint: 'Reads quotas directly from the Magpie gateway that DSH already uses. A local Magpie needs no API key; a remote gateway needs its own credential name.',
      magpieGatewayLocal: 'Local gateway — key optional',
      usageBalance: 'Balance',
      usageWindows: 'Quota windows',
      usageSpend: 'Month-to-date spend',
      thresholdsTooltip: 'Color thresholds: {warn}% / {critical}% used',
    }

    const zh = {
      localeTag: 'zh-CN',
      brand: '用量查询',
      sectionLabel: '用量查询',
      configSummary: '在输入框上方显示账户余额或套餐额度，并可逐个配置每个模型供应商的用量来源。',
      subtitle: '让当前模型背后的账户状态始终可见。用量查询只在输入框上方显示账户级读数，不保存账单历史。',
      checking: '正在查询余额…',
      checkingProvider: '查询中',
      unavailable: '用量查询暂时无法连接宿主服务。',
      unknownProvider: '未识别到用量来源',
      stateGatewayUnsupported: '暂不支持查询网关用量',
      stateCapabilityUnavailable: '该供应商没有可查询的余额接口',
      stateUnconfigured: '请在设置中选择用量来源',
      stateUnsupportedReason: '打开「设置 → 用量查询」，可将此供应商映射到受支持的来源。',
      staleShort: '数据已过期',
      staleTooltip: '正在显示上次成功读数。最近一次刷新失败：{message}',
      errorAuth: '凭据被拒绝',
      errorHttp: '服务暂时不可用',
      errorParse: '返回数据无法解析',
      errorNetwork: '网络不可用',
      errorConfig: '需要完成配置',
      errorCredentialMissingShort: '未配置凭据',
      errorCredentialRequiredShort: '需要指定凭据',
      errorAccountSignInShort: 'DeepSeek 账号未登录',
      errorGenericShort: '暂时无法获取读数',
      resettingSoon: '即将重置',
      durationSeconds: '{seconds} 秒',
      durationMinutes: '{minutes} 分钟',
      durationHoursOnly: '{hours} 小时',
      durationDaysOnly: '{days} 天',
      durationHoursMinutes: '{hours} 小时 {minutes} 分钟',
      durationDaysHours: '{days} 天 {hours} 小时',
      justNow: '刚刚',
      minutesAgo: '{n} 分钟前',
      hoursAgo: '{n} 小时前',
      daysAgo: '{n} 天前',
      updatedAgo: '更新于 {age}',
      noReportedSpend: '暂无已报告的消费',
      tooltipSource: '数据来源：{source}',
      tooltipMode: '读数模式：{mode}',
      tooltipUsed: '{label}：已用 {percent}%',
      tooltipResets: '{time}重置',
      tooltipBalanceComposition: '充值 {toppedUp} · 赠送 {granted}',
      tooltipOrgSpend: '整个组织在 {month}（UTC）已报告的消费，不是余额或预算。',
      tooltipFetched: '更新于 {age}',
      tooltipCredential: '凭据名称：{ref}',
      tooltipAuto: '模式：自动识别',
      tooltipChecking: '正在等待首次读数。',
      modeApi: 'API 余额',
      modeAccount: 'DSH 账号余额',
      modeCodingPlan: '编程套餐',
      modeQuotas: '网关配额',
      modeAdmin: '组织月消费',
      window5h: '5 小时',
      window7d: '7 天',
      window30d: '30 天',
      windowMonth: '月总额度',
      windowMonthCode: '编程月',
      refreshNow: '立即刷新',
      refreshing: '刷新中…',
      providerCardTitle: '供应商用量',
      providerCardDesc: '选择每个模型供应商要读取的内容。自动识别会复用 DSH 已有的密钥，无需额外配置。',
      providersEmpty: '还没有可用的模型供应商。请先在 DSH 的「模型」中添加，再重新打开本页。',
      usageSource: '用量来源',
      advanced: '高级',
      credentialName: '凭据名称',
      credentialHint: '填写类似 DEEPSEEK_API_KEY 的名称，而不是密钥本身。',
      baseUrl: 'API 地址',
      baseUrlHint: '可选。仅支持 HTTPS（localhost 可用 HTTP）。自定义地址必须使用专用的凭据名称。',
      accountHint: '使用已在 DSH 登录的 DeepSeek 账号，无需 API Key，也不能覆盖地址。',
      openaiAdminHint: '使用独立的组织 Admin Key 读取当前 UTC 自然月已报告的 USD 消费，不会尝试普通 API Key。',
      savedCredential: '已保存配置的凭据',
      configuredVia: '已通过 {source} 配置',
      notConfigured: '未配置',
      readonlyCredential: '此处只读——由 DSH 或环境变量管理。',
      saveKeyPlaceholder: '粘贴要保存到 DSH 凭据的密钥',
      saveKey: '保存密钥',
      savingKey: '保存中…',
      clearKey: '清除已保存密钥',
      keySaved: '密钥已保存到 DSH 凭据。',
      keyCleared: '已清除保存的密钥。',
      keyFailed: '保存密钥失败：{message}',
      clearFailed: '清除密钥失败：{message}',
      draftCredentialNote: '密钥操作针对已保存的配置。若修改了模式、凭据名称或地址，请先保存设置。',
      autoCredentialPlaceholder: '自动——按供应商默认名称',
      autoCredentialHint: '留空会按顺序尝试该供应商的默认凭据名称。',
      noCredentialMapping: '请先为此供应商保存一个专用的凭据名称，再添加密钥。',
      prefsTitle: '显示与刷新',
      prefsDesc: '调整用量查询查询账户的频率，以及进度环变色所使用的已用比例阈值。',
      refreshEvery: '自动刷新',
      secondsShort: '{value} 秒',
      warnAt: '预警阈值',
      criticalAt: '严重阈值',
      thresholdsHint: '阈值为已用百分比。达到预警阈值时进度环变为琥珀色，达到严重阈值时变为红色。',
      showRings: '显示进度环',
      showProviderLabel: '显示供应商名称',
      saveSettings: '保存设置',
      saving: '保存中…',
      settingsSaved: '设置已保存。',
      saveFailed: '保存设置失败：{message}',
      resetChanges: '重置修改',
      unsavedChanges: '有尚未保存的修改。',
      noUnsavedChanges: '没有未保存的修改。',
      loadingSettings: '正在加载账户设置…',
      loadFailed: '加载用量查询失败：{message}',
      refreshFailed: '刷新失败：{message}',
      retry: '重试',
      hiddenStatus: '已在输入框上方隐藏。',
      signedIn: '已通过 DSH 登录',
      notSignedIn: '尚未通过 DSH 登录',
      providerSavedOnly: '仅已保存',
      modeAutoOption: '自动识别',
      modeHiddenOption: '隐藏此供应商',
      optionDeepSeekApi: 'DeepSeek · API Key 余额',
      optionDeepSeekAccount: 'DeepSeek · DSH 账号余额',
      optionZai: 'z.ai / 智谱 GLM · 编程套餐',
      optionKimiApi: 'Kimi / Moonshot · API 余额',
      optionKimiCoding: 'Kimi Code · 编程套餐',
      optionOpenCode: 'OpenCode Zen Go · 编程套餐',
      optionMagpie: 'Magpie · 上游套餐与余额',
      optionOpenAIAdmin: 'OpenAI · 组织月消费（Admin Key）',
      magpieUpstream: 'Magpie 上游账号：{name}',
      noQuotaData: 'Magpie 尚未报告任何配额或余额数据。',
      magpieGatewayHint: '直接读取 DSH 所用 Magpie 网关的配额。本机 Magpie 无需 API Key；远程网关需要专用的凭据名称。',
      magpieGatewayLocal: '本机网关——密钥可选',
      usageBalance: '余额',
      usageWindows: '套餐窗口',
      usageSpend: '本月消费',
      thresholdsTooltip: '变色阈值：已用 {warn}% / {critical}%',
    }

    const FALLBACK_TRANSLATE = key => en[key] ?? key

    function interpolate(template, params) {
      if (!params) return template
      return String(template).replace(/\{(\w+)\}/g, (match, key) =>
        Object.prototype.hasOwnProperty.call(params, key) ? String(params[key]) : match)
    }

    function translateWith(dict, key, params) {
      const template = dict[key] ?? en[key] ?? key
      return interpolate(template, params)
    }

    function clone(value) {
      return JSON.parse(JSON.stringify(value))
    }

    function canonical(value) {
      if (Array.isArray(value)) return canonical(value.map(item => canonical(item)))
      if (value !== null && typeof value === 'object') {
        const sorted = {}
        for (const key of Object.keys(value).sort()) sorted[key] = canonical(value[key])
        return sorted
      }
      return value
    }

    function same(a, b) {
      return JSON.stringify(canonical(a)) === JSON.stringify(canonical(b))
    }

    async function api(path, options = {}) {
      const init = {
        method: options.body === undefined ? 'GET' : 'POST',
        credentials: 'same-origin',
        headers: options.body === undefined ? undefined : {
          'content-type': 'application/json',
          'x-usage-query': '1',
        },
        ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
      }
      let response
      try {
        response = await fetch(`${API}${path}`, init)
      } catch {
        throw new Error('network request failed')
      }
      const text = await response.text()
      let payload = {}
      if (text !== '') {
        try { payload = JSON.parse(text) } catch { payload = {} }
      }
      if (!response.ok) {
        const message = typeof payload?.error?.message === 'string' ? payload.error.message : `HTTP ${response.status}`
        throw new Error(response.status === 401 ? 'DSH session required — reload the page and try again' : message)
      }
      return payload
    }

    class ClientStore {
      constructor() {
        this.snapshot = { status: 'idle', data: null, error: null, refreshing: false }
        this.listeners = new Set()
        this.inFlight = null
        this.subscribe = this.subscribe.bind(this)
        this.getSnapshot = this.getSnapshot.bind(this)
      }

      subscribe(listener) {
        this.listeners.add(listener)
        return () => this.listeners.delete(listener)
      }

      getSnapshot() {
        return this.snapshot
      }

      set(patch) {
        this.snapshot = { ...this.snapshot, ...patch }
        for (const listener of this.listeners) {
          try { listener() } catch { /* a listener is owned by its component */ }
        }
      }

      adopt(state) {
        if (state && typeof state === 'object') {
          this.set({ status: 'ready', data: state, error: null, refreshing: false })
        }
      }

      async refresh(force = false) {
        if (this.inFlight) {
          await this.inFlight
          if (!force) return
        }
        const task = (async () => {
          this.set({ refreshing: true })
          try {
            const payload = await api(`/state${force ? '?force=1' : ''}`)
            this.set({ status: 'ready', data: payload.state, error: null })
          } catch (error) {
            const message = error instanceof Error ? error.message : 'network request failed'
            this.set({ status: this.snapshot.data ? 'ready' : 'error', error: message })
          } finally {
            this.set({ refreshing: false })
          }
        })()
        this.inFlight = task
        try { await task } finally { if (this.inFlight === task) this.inFlight = null }
      }
    }

    function useStore(store) {
      const [snapshot, setSnapshot] = useState(() => store.getSnapshot())
      useEffect(() => store.subscribe(() => setSnapshot(store.getSnapshot())), [store])
      return snapshot
    }

    function useNow(intervalMs = 30_000) {
      const [now, setNow] = useState(() => Date.now())
      useEffect(() => {
        const timer = setInterval(() => setNow(Date.now()), intervalMs)
        return () => clearInterval(timer)
      }, [intervalMs])
      return now
    }

    function tOf(props) {
      return typeof props.t === 'function' ? props.t : FALLBACK_TRANSLATE
    }

    // ── Formatting ───────────────────────────────────────────────────────────

    function localeOf(t) {
      return t('localeTag') === 'zh-CN' ? 'zh-CN' : 'en-US'
    }

    function currencySymbol(currency) {
      switch (String(currency ?? '').toUpperCase()) {
        case 'CNY':
        case 'RMB': return '¥'
        case 'USD': return '$'
        case 'EUR': return '€'
        case 'GBP': return '£'
        default: return String(currency ?? '').toUpperCase() === '' ? '' : `${String(currency).toUpperCase()} `
      }
    }

    function formatMoney(amount, currency) {
      if (typeof amount !== 'number' || !Number.isFinite(amount)) return '—'
      const value = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Math.abs(amount))
      return `${amount < 0 ? '-' : ''}${currencySymbol(currency)}${value}`
    }

    function formatPercent(value) {
      if (typeof value !== 'number' || !Number.isFinite(value)) return '—'
      return Number.isInteger(value) ? String(value) : value.toFixed(1)
    }

    function formatCountdown(resetsAt, now, t) {
      if (typeof resetsAt !== 'number' || !Number.isFinite(resetsAt)) return ''
      const diff = resetsAt - now
      if (diff <= 0) return t('resettingSoon')
      const totalMinutes = Math.ceil(diff / 60_000)
      if (totalMinutes < 60) return t('durationMinutes', { minutes: Math.max(1, totalMinutes) })
      const totalHours = Math.floor(totalMinutes / 60)
      const minutes = totalMinutes % 60
      if (totalHours < 24) {
        return minutes === 0
          ? t('durationHoursOnly', { hours: totalHours })
          : t('durationHoursMinutes', { hours: totalHours, minutes })
      }
      const days = Math.floor(totalHours / 24)
      const hours = totalHours % 24
      return hours === 0
        ? t('durationDaysOnly', { days })
        : t('durationDaysHours', { days, hours })
    }

    function formatAge(fetchedAt, now, t) {
      if (typeof fetchedAt !== 'number' || !Number.isFinite(fetchedAt)) return t('justNow')
      const seconds = Math.max(0, Math.floor((now - fetchedAt) / 1000))
      if (seconds < 60) return t('justNow')
      const minutes = Math.floor(seconds / 60)
      if (minutes < 60) return t('minutesAgo', { n: minutes })
      const hours = Math.floor(minutes / 60)
      if (hours < 24) return t('hoursAgo', { n: hours })
      return t('daysAgo', { n: Math.floor(hours / 24) })
    }

    function formatMonth(timestamp, t) {
      const date = new Date(timestamp)
      if (!Number.isFinite(date.getTime())) return ''
      return new Intl.DateTimeFormat(localeOf(t), { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(date)
    }

    function formatResetTime(timestamp, t) {
      const date = new Date(timestamp)
      if (!Number.isFinite(date.getTime())) return ''
      return new Intl.DateTimeFormat(localeOf(t), { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(date)
    }

    function windowLabel(id, t, label) {
      if (typeof label === 'string' && label !== '') return label
      switch (id) {
        case '5h': return t('window5h')
        case '7d': return t('window7d')
        case '30d': return t('window30d')
        case 'month': return t('windowMonth')
        case 'month-code': return t('windowMonthCode')
        default: return String(id)
      }
    }

    function modeLabel(mode, t) {
      if (mode === 'account') return t('modeAccount')
      if (mode === 'coding-plan') return t('modeCodingPlan')
      if (mode === 'quotas') return t('modeQuotas')
      if (mode === 'admin') return t('modeAdmin')
      return t('modeApi')
    }

    function sourceName(data, sourceId) {
      const found = Array.isArray(data?.sources) ? data.sources.find(source => source.id === sourceId) : undefined
      return found?.name ?? sourceId ?? ''
    }

    function thresholdSeverity(percent, config) {
      if (percent >= config.criticalPercent) return 'critical'
      if (percent >= config.warnPercent) return 'warn'
      return 'normal'
    }

    function severityColor(severity) {
      if (severity === 'critical') return 'var(--dsw-alias-state-error-primary)'
      if (severity === 'warn') return 'var(--dsw-alias-state-warn-primary)'
      return 'var(--dsw-alias-label-secondary)'
    }

    function describeProblem(error, t) {
      const code = error?.code
      if (code === 'credential_missing') return t('errorCredentialMissingShort')
      if (code === 'credential_required') return t('errorCredentialRequiredShort')
      if (code === 'account_sign_in') return t('errorAccountSignInShort')
      switch (error?.kind) {
        case 'empty': return t('noQuotaData')
        case 'auth': return t('errorAuth')
        case 'http': return t('errorHttp')
        case 'parse': return t('errorParse')
        case 'network': return t('errorNetwork')
        case 'config': return t('errorConfig')
        default: return t('errorGenericShort')
      }
    }

    function providerProblem(provider, t) {
      if (provider.status === 'hidden') return t('hiddenStatus')
      if (provider.status === 'unconfigured') return t('stateUnconfigured')
      if (provider.status === 'unsupported') {
        return provider.reason === 'gateway-unsupported' ? t('stateGatewayUnsupported') : t('stateCapabilityUnavailable')
      }
      if (provider.status === 'error') return describeProblem(provider.error, t)
      return ''
    }

    // ── Canvas primitives ────────────────────────────────────────────────────

    function Ring(props) {
      const size = props.size ?? 14
      const stroke = props.stroke ?? 2
      const radius = size / 2 - stroke
      const circumference = 2 * Math.PI * radius
      const percent = Math.max(0, Math.min(100, Number(props.percent) || 0))
      const filled = circumference * percent / 100
      return h('svg', {
        viewBox: `0 0 ${size} ${size}`,
        width: size,
        height: size,
        'aria-hidden': 'true',
        focusable: 'false',
        style: { flex: 'none', display: 'block' },
      },
      h('circle', { cx: size / 2, cy: size / 2, r: radius, fill: 'none', stroke: 'var(--dsw-alias-border-l2)', strokeWidth: stroke }),
      h('circle', {
        cx: size / 2, cy: size / 2, r: radius, fill: 'none', stroke: 'currentColor', strokeWidth: stroke,
        strokeLinecap: 'round', strokeDasharray: `${filled} ${circumference}`,
        transform: `rotate(-90 ${size / 2} ${size / 2})`,
      }))
    }

    function Dot(props) {
      const style = {
        width: props.size ?? 6, height: props.size ?? 6, borderRadius: '999px', flex: 'none',
        background: props.color ?? 'var(--dsw-alias-state-idle-primary)', display: 'inline-block',
      }
      return h('span', { 'aria-hidden': 'true', style })
    }

    function Tag(props) {
      const tone = props.tone ?? 'neutral'
      return h('span', { className: 'qp-tag', 'data-tone': tone }, props.children)
    }

    function Button(props) {
      const { variant = 'outline', type = 'button', className = '', children, ...rest } = props
      return h('button', { ...rest, type, className: `qp-btn ${className}`.trim(), 'data-variant': variant }, children)
    }

    function Switch(props) {
      const id = useRef(`qp-switch-${Math.random().toString(36).slice(2)}`).current
      return h('span', { className: 'qp-switch-label', 'data-disabled': props.disabled ? 'true' : 'false' },
        h('button', {
          id, type: 'button', role: 'switch', className: 'qp-switch',
          'aria-checked': props.checked === true, 'aria-label': props.label, disabled: props.disabled === true,
          onClick: () => { if (!props.disabled) props.onChange(!props.checked) },
        }, h('span', { 'aria-hidden': 'true' })),
        h('label', { htmlFor: id }, props.label))
    }

    // ── Reading renderers ────────────────────────────────────────────────────

    function balanceText(reading) {
      if (!reading) return ''
      if (reading.balance && typeof reading.balance.amount === 'number' && typeof reading.balance.currency === 'string') {
        return formatMoney(reading.balance.amount, reading.balance.currency)
      }
      return typeof reading.balanceText === 'string' ? reading.balanceText : ''
    }

    /**
     * A Magpie route carries a model id such as `opencode-go/deepseek-v4.1-flash`;
     * the prefix names the upstream account that owns the quota. Prefer an exact
     * provider-prefix match, then Magpie's last-served account, then the first.
     */
    function pickMagpieAccount(reading, model) {
      const accounts = Array.isArray(reading?.magpieAccounts) ? reading.magpieAccounts : []
      if (accounts.length === 0) return undefined
      if (typeof model === 'string' && model.trim() !== '') {
        const id = model.trim()
        const matches = accounts.filter(account => typeof account.provider === 'string' && (id === account.provider || id.startsWith(`${account.provider}/`)))
        if (matches.length > 0) return matches.find(account => account.last === true) ?? matches[0]
      }
      return accounts.find(account => account.last === true) ?? accounts[0]
    }

    function readingForModel(reading, model) {
      if (!reading || !Array.isArray(reading.magpieAccounts)) return reading
      const account = pickMagpieAccount(reading, model)
      if (account === undefined) return { ...reading, windows: [], balance: undefined, balanceText: undefined }
      return { ...reading, ...account }
    }

    function ReadingSummary(props) {
      const { reading, config, t, now, ringSize = 14 } = props
      if (!reading) return null
      const nodes = []
      const balance = balanceText(reading)
      if (balance !== '') {
        nodes.push(h('strong', { key: 'balance' }, balance))
      }
      if (Array.isArray(reading.windows)) {
        for (const window of reading.windows) {
          const severity = thresholdSeverity(window.usedPercent, config)
          const countdown = formatCountdown(window.resetsAt, now, t)
          const label = windowLabel(window.id, t, window.label)
          nodes.push(h('span', {
            key: `window-${window.id}`, style: { display: 'inline-flex', alignItems: 'center', gap: '4px', color: severityColor(severity), whiteSpace: 'nowrap' },
            title: `${label}: ${formatPercent(window.usedPercent)}%${countdown ? ` · ${countdown}` : ''}`,
          },
          config.showRings ? h(Ring, { percent: window.usedPercent, size: ringSize }) : null,
          h('span', { style: { color: 'var(--dsw-alias-label-secondary)' } }, label),
          h('strong', { style: { color: 'inherit', fontWeight: 600 } }, `${formatPercent(window.usedPercent)}%`),
          countdown ? h('span', { style: { color: 'var(--dsw-alias-label-secondary)' } }, countdown) : null))
        }
      }
      if (reading.spend) {
        if (reading.spend.amount === null || reading.spend.amount === undefined) {
          nodes.push(h('span', { key: 'spend' }, t('noReportedSpend')))
        } else {
          nodes.push(h('span', { key: 'spend', style: { display: 'inline-flex', alignItems: 'center', gap: '5px' } },
            h('span', null, t('usageSpend')),
            h('strong', null, formatMoney(reading.spend.amount, reading.spend.currency))))
        }
      }
      return nodes.length === 0 ? h('span', null, '—') : nodes
    }

    function ProviderReadingSummary(props) {
      const { reading } = props
      if (!Array.isArray(reading?.magpieAccounts)) {
        return h(ReadingSummary, { reading, config: props.config, t: props.t, now: props.now })
      }
      return h(React.Fragment, null, ...reading.magpieAccounts.map((account, index) =>
        h('span', { key: `${account.provider}-${index}`, style: { display: 'inline-flex', alignItems: 'center', gap: '5px', flexWrap: 'wrap', minWidth: 0 } },
          h('span', { style: { fontWeight: 500, color: 'var(--dsw-alias-label-primary)' } }, account.name),
          h(ReadingSummary, { reading: account, config: props.config, t: props.t, now: props.now }))))
    }

    function buildTooltip(provider, data, t, now, model) {
      const lines = [`${t('brand')} · ${provider.name}`]
      if (provider.status !== 'ready') {
        if (provider.status === 'unsupported') {
          lines.push(providerProblem(provider, t))
          lines.push(t('stateUnsupportedReason'))
        } else if (provider.status === 'unconfigured') {
          lines.push(t('stateUnconfigured'))
          lines.push(t('stateUnsupportedReason'))
        } else if (provider.status === 'error') {
          lines.push(describeProblem(provider.error, t))
          if (provider.error?.detail) lines.push(provider.error.detail)
        }
        return lines.join('\n')
      }
      const rawReading = provider.reading
      const isMagpie = Array.isArray(rawReading?.magpieAccounts)
      const selected = isMagpie ? pickMagpieAccount(rawReading, model) : undefined
      const reading = isMagpie ? (selected ? { ...rawReading, ...selected } : { ...rawReading, windows: [], balance: undefined, balanceText: undefined }) : rawReading
      const cfg = data.config
      const label = sourceName(data, provider.sourceId)
      lines.push(t('tooltipSource', { source: label }))
      if (isMagpie) lines.push(t('magpieUpstream', { name: selected?.name ?? '—' }))
      if (provider.reason === 'auto') {
        lines.push(t('tooltipAuto'))
      } else {
        lines.push(t('tooltipMode', { mode: modeLabel(provider.mode, t) }))
      }
      if (provider.mode === 'admin') {
        lines.push(t('tooltipOrgSpend', { month: formatMonth(reading.spend?.monthStart ?? data.generatedAt, t) }))
      }
      if (reading.balance) {
        lines.push(`${t('usageBalance')}: ${formatMoney(reading.balance.amount, reading.balance.currency)}`)
        if (typeof reading.balance.toppedUp === 'number' && typeof reading.balance.granted === 'number') {
          lines.push(t('tooltipBalanceComposition', {
            toppedUp: formatMoney(reading.balance.toppedUp, reading.balance.currency),
            granted: formatMoney(reading.balance.granted, reading.balance.currency),
          }))
        }
      } else if (typeof reading.balanceText === 'string' && reading.balanceText !== '') {
        lines.push(`${t('usageBalance')}: ${reading.balanceText}`)
      }
      if (Array.isArray(reading.windows)) {
        for (const window of reading.windows) {
          const reset = typeof window.resetsAt === 'number' && Number.isFinite(window.resetsAt)
            ? ` (${t('tooltipResets', { time: formatResetTime(window.resetsAt, t) })})`
            : ''
          lines.push(`${t('tooltipUsed', { label: windowLabel(window.id, t, window.label), percent: formatPercent(window.usedPercent) })}${reset}`)
        }
      }
      if (reading.spend && reading.spend.amount !== null && reading.spend.amount !== undefined) {
        lines.push(`${t('usageSpend')}: ${formatMoney(reading.spend.amount, reading.spend.currency)}`)
      } else if (reading.spend) {
        lines.push(t('noReportedSpend'))
      }
      if (typeof reading.fetchedAt === 'number') {
        lines.push(t('tooltipFetched', { age: formatAge(reading.fetchedAt, now, t) }))
      }
      if (reading.stale) {
        lines.push(t('staleTooltip', { message: describeProblem(reading.error, t) }))
        if (reading.error?.detail) lines.push(reading.error.detail)
      }
      if (provider.credential?.ref) lines.push(t('tooltipCredential', { ref: provider.credential.ref }))
      lines.push(t('thresholdsTooltip', { warn: cfg.warnPercent, critical: cfg.criticalPercent }))
      return lines.join('\n')
    }

    // ── Composer status strip ────────────────────────────────────────────────

    function StatusStrip(props) {
      const t = tOf(props)
      const store = props.quotaPulse
      const snapshot = useStore(store)
      const now = useNow(30_000)
      const selection = typeof props.useProjection === 'function' ? props.useProjection('modelSelection') : undefined
      const current = selection?.next ?? selection?.lastUsed ?? null
      if (!current || typeof current.provider !== 'string') return null

      const wrapperStyle = {
        display: 'flex', justifyContent: 'center', width: '100%',
        maxWidth: 'var(--dsh-composer-card-max-width, 800px)', margin: '0 auto',
        padding: '0 var(--dsh-composer-side-clearance, 0px)', boxSizing: 'border-box',
        fontVariantNumeric: 'tabular-nums',
      }
      const pillStyle = {
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap',
        columnGap: '8px', rowGap: '2px', minWidth: 0, maxWidth: '100%',
        padding: '2px 10px', borderRadius: '999px',
        border: '1px solid var(--dsw-alias-border-l1)', background: 'var(--dsw-alias-bg-layer-1)',
        color: 'var(--dsw-alias-label-secondary)',
        fontSize: 'calc(var(--dsh-content-font-size-secondary, 13px) - 1px)',
        lineHeight: 'calc(20px + var(--dsh-content-font-delta-secondary, 0px))',
        boxSizing: 'border-box',
      }
      const groupStyle = { display: 'inline-flex', alignItems: 'center', gap: '6px', minWidth: 0, whiteSpace: 'nowrap' }
      const separator = key => h('span', { key, 'aria-hidden': 'true', style: { width: '3px', height: '3px', borderRadius: '99px', background: 'var(--dsw-alias-border-l2)', flex: 'none' } })

      const data = snapshot.data
      if (!data) {
        if (snapshot.status === 'error') {
          return h('div', { style: wrapperStyle, 'data-usage-query': 'status' },
            h('div', { style: { ...pillStyle, color: 'var(--dsw-alias-state-warn-primary)' }, role: 'group', title: snapshot.error || '' },
              h(Dot, { color: 'var(--dsw-alias-state-warn-primary)' }),
              h('span', null, t('brand')),
              h('span', null, t('unavailable'))))
        }
        return h('div', { style: wrapperStyle, 'data-usage-query': 'status' },
          h('div', { style: pillStyle, role: 'group', 'aria-busy': 'true' },
            h(Dot, { color: 'var(--dsw-alias-state-idle-primary)' }),
            h('span', null, `${t('brand')} · ${t('checking')}`)))
      }

      const provider = data.providers.find(candidate => candidate.id === current.provider)
      if (!provider) {
        return h('div', { style: wrapperStyle, 'data-usage-query': 'status' },
          h('div', { style: pillStyle, role: 'group', title: t('stateUnsupportedReason') },
            h(Dot, { color: 'var(--dsw-alias-state-idle-primary)' }),
            h('span', { style: { color: 'var(--dsw-alias-label-primary)', fontWeight: 500 } }, current.provider),
            h('span', { style: { color: 'var(--dsw-alias-state-warn-primary)' } }, t('unknownProvider'))))
      }
      if (provider.status === 'hidden') return null

      const config = data.config
      const rawReading = provider.reading
      const magpieAccount = Array.isArray(rawReading?.magpieAccounts) ? pickMagpieAccount(rawReading, current.model) : undefined
      const title = buildTooltip(provider, data, t, now, current.model)
      const nodes = []
      nodes.push(h(Dot, {
        key: 'dot',
        color: provider.status === 'ready'
          ? (provider.reading?.stale ? 'var(--dsw-alias-state-warn-primary)' : 'var(--dsw-alias-brand-primary)')
          : (provider.status === 'error' ? 'var(--dsw-alias-state-warn-primary)' : 'var(--dsw-alias-state-idle-primary)'),
      }))
      if (config.showProviderLabel) {
        nodes.push(h('span', { key: 'provider', style: { color: 'var(--dsw-alias-label-secondary)', fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '170px' } }, provider.name))
        nodes.push(separator('sep-label'))
        if (magpieAccount) {
          nodes.push(h('span', { key: 'upstream', style: { color: 'var(--dsw-alias-label-secondary)', fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '190px' } }, magpieAccount.name))
          nodes.push(separator('sep-upstream'))
        }
      }

      if (provider.status === 'ready' && rawReading) {
        const reading = readingForModel(rawReading, current.model)
        const groups = []
        const balance = balanceText(reading)
        if (balance !== '') {
          groups.push(h('span', { key: 'balance', style: { display: 'inline-flex', alignItems: 'baseline', gap: '5px' } },
            h('span', { style: { color: 'var(--dsw-alias-label-secondary)' } }, `${t('usageBalance')} `),
            h('strong', { style: { color: 'var(--dsw-alias-label-primary)', fontWeight: 600 } }, balance)))
        }
        if (Array.isArray(reading.windows) && reading.windows.length > 0) {
          groups.push(h('span', { key: 'windows', style: { display: 'inline-flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', rowGap: '2px' } },
            ...reading.windows.map(window => {
              const severity = thresholdSeverity(window.usedPercent, config)
              const countdown = formatCountdown(window.resetsAt, now, t)
              return h('span', {
                key: window.id, style: { display: 'inline-flex', alignItems: 'center', gap: '4px', color: severityColor(severity), whiteSpace: 'nowrap' },
              },
              config.showRings ? h(Ring, { percent: window.usedPercent, size: 14, stroke: 2 }) : null,
              h('span', { style: { color: 'var(--dsw-alias-label-secondary)' } }, windowLabel(window.id, t, window.label)),
              h('span', { style: { color: 'inherit', fontWeight: 600 } }, `${formatPercent(window.usedPercent)}%`),
              countdown ? h('span', { style: { color: 'var(--dsw-alias-label-secondary)', fontWeight: 400 } }, countdown) : null)
            })))
        }
        if (reading.spend) {
          groups.push(h('span', { key: 'spend', style: { display: 'inline-flex', alignItems: 'baseline', gap: '5px' } },
            h('span', { style: { color: 'var(--dsw-alias-label-secondary)' } }, `${t('usageSpend')} `),
            reading.spend.amount === null || reading.spend.amount === undefined
              ? h('span', { style: { color: 'var(--dsw-alias-label-secondary)' } }, t('noReportedSpend'))
              : h('strong', { style: { color: 'var(--dsw-alias-label-primary)', fontWeight: 600 } }, formatMoney(reading.spend.amount, reading.spend.currency))))
        }
        groups.forEach((group, index) => {
          if (index > 0) nodes.push(separator(`sep-${index}`))
          nodes.push(group)
        })
        if (reading.stale) {
          nodes.push(separator('sep-stale'))
          nodes.push(h('span', { key: 'stale', style: { color: 'var(--dsw-alias-state-warn-primary)', whiteSpace: 'nowrap' } }, `⚠ ${t('staleShort')}`))
        }
      } else {
        const problem = providerProblem(provider, t)
        nodes.push(h('span', { key: 'problem', style: { color: 'var(--dsw-alias-state-warn-primary)', whiteSpace: 'nowrap' } }, problem))
        if (provider.status === 'error' && provider.credential?.ref) {
          nodes.push(separator('sep-ref'))
          nodes.push(h('span', { key: 'ref', style: { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace', fontSize: '11px' } }, provider.credential.ref))
        }
      }

      return h('div', { style: wrapperStyle, 'data-usage-query': 'status' },
        h('div', {
          style: pillStyle, role: 'group', tabIndex: 0, title, 'aria-label': title.replace(/\n/g, '; '),
          'data-provider': provider.id, 'data-status': provider.status, 'data-stale': provider.status === 'ready' && provider.reading?.stale ? 'true' : 'false',
        }, ...nodes))
    }

    // ── Settings surface ─────────────────────────────────────────────────────

    const TARGET_CHOICES = [
      ['auto', 'modeAutoOption'],
      ['deepseek:account', 'optionDeepSeekAccount'],
      ['deepseek:api', 'optionDeepSeekApi'],
      ['zai:coding-plan', 'optionZai'],
      ['kimi:coding-plan', 'optionKimiCoding'],
      ['kimi:api', 'optionKimiApi'],
      ['opencode:coding-plan', 'optionOpenCode'],
      ['magpie:quotas', 'optionMagpie'],
      ['openai:admin', 'optionOpenAIAdmin'],
      ['hidden', 'modeHiddenOption'],
    ]

    const REFRESH_CHOICES = [15, 30, 60, 120, 300, 900]

    const SETTINGS_CSS = `
.qp-settings { display:flex; flex-direction:column; gap:14px; width:100%; max-width:820px; min-width:0; box-sizing:border-box; color:var(--dsw-alias-label-primary); font-size:13px; line-height:1.55; }
.qp-settings * { box-sizing:border-box; }
.qp-top { display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap; }
.qp-lede { margin:0; color:var(--dsw-alias-label-secondary); font-size:13px; max-width:610px; line-height:20px; }
.qp-card { border:1px solid var(--dsw-alias-border-l1); background:var(--dsw-alias-bg-layer-1); border-radius:12px; padding:16px; display:flex; flex-direction:column; gap:12px; min-width:0; }
.qp-card-head { display:flex; align-items:flex-start; justify-content:space-between; gap:12px; flex-wrap:wrap; min-width:0; }
.qp-card-title { margin:0; font-size:14px; font-weight:600; line-height:20px; letter-spacing:.01em; }
.qp-card-desc { margin:3px 0 0; color:var(--dsw-alias-label-secondary); font-size:12px; line-height:18px; max-width:650px; }
.qp-btn { display:inline-flex; align-items:center; justify-content:center; gap:6px; min-height:30px; padding:4px 12px; border:1px solid var(--dsw-alias-border-l2); border-radius:7px; background:transparent; color:var(--dsw-alias-label-primary); font:inherit; font-size:12px; font-weight:500; line-height:18px; cursor:pointer; white-space:nowrap; transition:background-color .15s ease, border-color .15s ease, opacity .15s ease; }
.qp-btn:hover:not(:disabled) { background:var(--dsw-alias-bg-layer-2); }
.qp-btn:disabled { opacity:.45; cursor:not-allowed; }
.qp-btn[data-variant="primary"] { border-color:color-mix(in srgb, var(--dsw-alias-brand-primary) 68%, transparent); background:color-mix(in srgb, var(--dsw-alias-brand-primary) 14%, transparent); color:var(--dsw-alias-brand-primary); }
.qp-btn[data-variant="primary"]:hover:not(:disabled) { background:color-mix(in srgb, var(--dsw-alias-brand-primary) 22%, transparent); }
.qp-btn[data-variant="ghost"] { border-color:transparent; color:var(--dsw-alias-label-secondary); }
.qp-btn[data-variant="ghost"]:hover:not(:disabled) { color:var(--dsw-alias-label-primary); }
.qp-provider { border:1px solid var(--dsw-alias-border-l1); border-radius:10px; background:var(--dsw-alias-bg-base); padding:12px 14px; display:flex; flex-direction:column; gap:10px; min-width:0; }
.qp-provider-top { display:flex; align-items:flex-start; justify-content:space-between; gap:10px 14px; flex-wrap:wrap; min-width:0; }
.qp-provider-name { display:flex; align-items:center; gap:7px; flex-wrap:wrap; min-width:0; }
.qp-provider-name strong { font-size:13px; font-weight:600; line-height:20px; overflow-wrap:anywhere; }
.qp-id { color:var(--dsw-alias-label-secondary); font-size:11px; line-height:17px; overflow-wrap:anywhere; }
.qp-dot { width:7px; height:7px; border-radius:50%; flex:none; background:var(--dsw-alias-state-idle-primary); }
.qp-reading { display:flex; align-items:center; gap:5px 9px; flex-wrap:wrap; color:var(--dsw-alias-label-secondary); font-size:12px; line-height:20px; font-variant-numeric:tabular-nums; min-width:0; }
.qp-reading strong { color:var(--dsw-alias-label-primary); font-weight:600; }
.qp-reading-err { color:var(--dsw-alias-state-warn-primary); }
.qp-controls { display:grid; grid-template-columns:minmax(180px, 1fr) auto; gap:8px 12px; align-items:center; min-width:0; }
.qp-field { display:flex; flex-direction:column; gap:4px; min-width:0; color:var(--dsw-alias-label-secondary); font-size:11px; line-height:16px; }
.qp-select, .qp-input { width:100%; min-width:0; height:30px; padding:4px 8px; border:1px solid var(--dsw-alias-border-l2); border-radius:7px; background:var(--dsw-alias-bg-layer-1); color:var(--dsw-alias-label-primary); font:inherit; font-size:12px; line-height:20px; }
.qp-select { cursor:pointer; }
.qp-select:disabled, .qp-input:disabled { opacity:.5; cursor:not-allowed; }
.qp-input::placeholder { color:var(--dsw-alias-label-secondary); opacity:.78; }
.qp-select:focus-visible, .qp-input:focus-visible, .qp-btn:focus-visible, .qp-details > summary:focus-visible, .qp-switch:focus-visible { outline:2px solid var(--dsw-alias-brand-primary); outline-offset:2px; }
.qp-details { min-width:0; }
.qp-details > summary { display:inline-flex; align-items:center; gap:5px; cursor:pointer; color:var(--dsw-alias-label-secondary); font-size:12px; line-height:20px; list-style:none; padding:3px 2px; border-radius:5px; margin-left:-2px; user-select:none; }
.qp-details > summary::-webkit-details-marker { display:none; }
.qp-details > summary::before { content:'›'; display:inline-block; font-size:15px; line-height:1; transform:translateY(-1px); transition:transform .15s ease; }
.qp-details[open] > summary::before { transform:rotate(90deg) translateX(-1px); }
.qp-details > summary:hover { color:var(--dsw-alias-label-primary); }
.qp-details-body { display:flex; flex-direction:column; gap:10px; padding:10px 0 2px; min-width:0; }
.qp-details-grid { display:grid; grid-template-columns:repeat(2, minmax(0,1fr)); gap:10px; }
.qp-hint { margin:0; color:var(--dsw-alias-label-secondary); font-size:11px; line-height:17px; overflow-wrap:anywhere; }
.qp-cred { display:flex; flex-direction:column; gap:8px; border-top:1px dashed var(--dsw-alias-border-l1); padding-top:10px; min-width:0; }
.qp-cred-row { display:flex; align-items:center; gap:7px; flex-wrap:wrap; min-width:0; }
.qp-cred code { font-family:ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size:11px; overflow-wrap:anywhere; }
.qp-tag { display:inline-flex; align-items:center; border-radius:999px; padding:1px 7px; line-height:17px; white-space:nowrap; background:var(--dsw-alias-bg-layer-2); color:var(--dsw-alias-label-secondary); font-size:11px; }
.qp-tag[data-tone="ok"] { color:var(--dsw-alias-state-success-primary); background:color-mix(in srgb, var(--dsw-alias-state-success-primary) 11%, transparent); }
.qp-tag[data-tone="warn"] { color:var(--dsw-alias-state-warn-primary); background:color-mix(in srgb, var(--dsw-alias-state-warn-primary) 12%, transparent); }
.qp-key-row { display:flex; gap:8px; align-items:center; flex-wrap:wrap; min-width:0; }
.qp-key-row .qp-input { flex:1 1 200px; }
.qp-prefs-grid { display:grid; grid-template-columns:repeat(3, minmax(0,1fr)); gap:12px; min-width:0; }
.qp-switches { display:flex; flex-wrap:wrap; gap:10px 22px; align-items:center; }
.qp-switch-label { display:inline-flex; align-items:center; gap:8px; cursor:pointer; font-size:12px; color:var(--dsw-alias-label-primary); line-height:20px; }
.qp-switch-label[data-disabled="true"] { cursor:not-allowed; opacity:.5; }
.qp-switch { position:relative; flex:none; width:34px; height:20px; padding:2px; border:1px solid var(--dsw-alias-border-l2); border-radius:999px; background:var(--dsw-alias-bg-layer-2); cursor:pointer; transition:background-color .15s ease, border-color .15s ease; }
.qp-switch[aria-checked="true"] { background:var(--dsw-alias-brand-primary); border-color:var(--dsw-alias-brand-primary); }
.qp-switch > span { display:block; width:14px; height:14px; border-radius:50%; background:var(--dsw-alias-bg-overlay); transition:transform .15s ease; }
.qp-switch[aria-checked="true"] > span { transform:translateX(14px); }
.qp-actions { display:flex; align-items:center; gap:8px; flex-wrap:wrap; padding-top:2px; }
.qp-note { margin:0; font-size:12px; line-height:18px; color:var(--dsw-alias-label-secondary); overflow-wrap:anywhere; }
.qp-note[data-tone="ok"] { color:var(--dsw-alias-state-success-primary); }
.qp-note[data-tone="error"] { color:var(--dsw-alias-state-error-primary); }
.qp-empty { margin:0; color:var(--dsw-alias-label-secondary); font-size:12px; line-height:19px; }
.qp-loading { display:flex; align-items:center; gap:10px; color:var(--dsw-alias-label-secondary); font-size:12px; padding:8px 0; }
@media (max-width:640px) {
  .qp-controls { grid-template-columns:1fr; }
  .qp-details-grid, .qp-prefs-grid { grid-template-columns:1fr; }
  .qp-card { padding:13px; }
  .qp-provider { padding:12px; }
  .qp-key-row .qp-btn { flex:1; }
}
`

    function setProviderDraft(draft, providerId, patch) {
      const current = { ...(draft.providers?.[providerId] ?? {}) }
      const merged = { ...current, ...patch }
      const setting = {}
      setting.target = merged.target || 'auto'
      if (typeof merged.credentialRef === 'string' && merged.credentialRef.trim() !== '') setting.credentialRef = merged.credentialRef.trim()
      if (typeof merged.baseUrl === 'string' && merged.baseUrl.trim() !== '') setting.baseUrl = merged.baseUrl.trim()
      const providers = { ...(draft.providers ?? {}) }
      if (setting.target === 'auto' && !setting.credentialRef && !setting.baseUrl) delete providers[providerId]
      else providers[providerId] = setting
      return { ...draft, providers }
    }

    function readingTone(provider) {
      if (provider.status === 'error') return 'error'
      if (provider.status === 'hidden') return 'idle'
      if (provider.status === 'unsupported' || provider.status === 'unconfigured') return 'idle'
      if (provider.reading?.stale) return 'warn'
      return 'ok'
    }

    function ReadingToneDot(props) {
      const tone = props.tone
      const color = tone === 'ok' ? 'var(--dsw-alias-state-success-primary)'
        : tone === 'warn' ? 'var(--dsw-alias-state-warn-primary)'
          : tone === 'error' ? 'var(--dsw-alias-state-error-primary)'
            : 'var(--dsw-alias-state-idle-primary)'
      return h('span', { className: 'qp-dot', 'aria-hidden': 'true', style: { background: color } })
    }

    function credentialBlock(props) {
      const { provider, data, t, draftDirty, keyDrafts, setKeyDrafts, keyBusy, onSaveKey, onClearKey } = props
      if (provider.status === 'hidden') return null
      const draft = props.draft
      const savedTarget = draft?.providers?.[provider.id]?.target ?? 'auto'
      void savedTarget
      if (provider.mode === 'account') {
        const configured = provider.credential?.configured === true
        return h('div', { className: 'qp-cred' },
          h('div', { className: 'qp-cred-row' },
            h('span', { className: 'qp-hint' }, t('savedCredential')),
            h(Tag, { tone: configured ? 'ok' : 'warn' }, configured ? t('signedIn') : t('notSignedIn'))),
          h('p', { className: 'qp-hint' }, t('accountHint')))
      }
      if (provider.sourceId === 'magpie') {
        const credential = provider.credential
        return h('div', { className: 'qp-cred' },
          credential ? h('div', { className: 'qp-cred-row' },
            h('span', { className: 'qp-hint' }, t('savedCredential')),
            h('code', null, credential.ref),
            credential.configured
              ? h(Tag, { tone: 'ok' }, credential.source ? t('configuredVia', { source: credential.source }) : t('configured'))
              : h(Tag, { tone: 'neutral' }, t('magpieGatewayLocal'))) : null,
          h('p', { className: 'qp-hint' }, t('magpieGatewayHint')))
      }
      const credential = provider.credential
      if (!credential) {
        return h('div', { className: 'qp-cred' },
          h('p', { className: 'qp-hint' }, t('noCredentialMapping')))
      }
      const configured = credential.configured === true
      const writable = credential.writable === true
      const busy = keyBusy === provider.id
      const draftValue = keyDrafts[provider.id] ?? ''
      return h('div', { className: 'qp-cred' },
        h('div', { className: 'qp-cred-row' },
          h('span', { className: 'qp-hint' }, t('savedCredential')),
          h('code', null, credential.ref),
          configured
            ? h(Tag, { tone: 'ok' }, credential.source ? t('configuredVia', { source: credential.source }) : t('configured'))
            : h(Tag, { tone: 'warn' }, t('notConfigured'))),
        !writable ? h('p', { className: 'qp-hint' }, t('readonlyCredential')) : null,
        writable ? h('div', { className: 'qp-key-row' },
          h('input', {
            className: 'qp-input', type: 'password', autoComplete: 'off', spellCheck: false,
            'aria-label': `${t('credentialName')} ${credential.ref}`,
            placeholder: t('saveKeyPlaceholder'), value: draftValue,
            onChange: event => setKeyDrafts(prev => ({ ...prev, [provider.id]: event.target.value })),
            onKeyDown: event => { if (event.key === 'Enter') { event.preventDefault(); if (!busy) onSaveKey(provider.id, credential.ref) } },
          }),
          h(Button, { variant: 'primary', disabled: busy || draftValue.trim() === '', onClick: () => onSaveKey(provider.id, credential.ref) }, busy ? t('savingKey') : t('saveKey')),
          h(Button, { variant: 'ghost', disabled: busy || !configured, onClick: () => onClearKey(provider.id, credential.ref) }, t('clearKey'))) : null,
        draftDirty && writable ? h('p', { className: 'qp-hint' }, t('draftCredentialNote')) : null,
        !configured ? h('p', { className: 'qp-hint' }, providerProblem(provider, t)) : null)
    }

    function providerAdvanced(props) {
      const { provider, t, draft, setDraft, data } = props
      const saved = draft.providers?.[provider.id] ?? {}
      const target = saved.target ?? 'auto'
      const update = patch => setDraft(prev => setProviderDraft(prev, provider.id, patch))
      if (target === 'hidden') {
        return h('div', { className: 'qp-details-body' },
          h('p', { className: 'qp-hint' }, t('hiddenStatus')))
      }
      if (target === 'deepseek:account') {
        return h('div', { className: 'qp-details-body' },
          h('p', { className: 'qp-hint' }, t('accountHint')),
          credentialBlock(props))
      }
      const adminOnly = target === 'openai:admin'
      const magpieTarget = target === 'magpie:quotas' || (target === 'auto' && provider.sourceId === 'magpie')
      const effective = provider.target === target && same(data.config, props.savedConfig)
      void effective
      return h('div', { className: 'qp-details-body' },
        adminOnly ? h('p', { className: 'qp-hint' }, t('openaiAdminHint')) : null,
        h('div', { className: 'qp-details-grid' },
          h('label', { className: 'qp-field' },
            h('span', null, t('credentialName')),
            h('input', {
              className: 'qp-input', type: 'text', autoComplete: 'off', spellCheck: false,
              value: saved.credentialRef ?? '',
              placeholder: adminOnly ? 'OPENAI_ADMIN_KEY' : t('autoCredentialPlaceholder'),
              onChange: event => update({ credentialRef: event.target.value }),
            })),
          !adminOnly ? h('label', { className: 'qp-field' },
            h('span', null, t('baseUrl')),
            h('input', {
              className: 'qp-input', type: 'url', inputMode: 'url', autoComplete: 'off', spellCheck: false,
              value: saved.baseUrl ?? '', placeholder: magpieTarget ? 'http://127.0.0.1:3425' : 'https://api.example.com',
              onChange: event => update({ baseUrl: event.target.value }),
            })) : null),
        h('p', { className: 'qp-hint' }, t('credentialHint')),
        !adminOnly ? h('p', { className: 'qp-hint' }, t('baseUrlHint')) : null,
        credentialBlock(props))
    }

    function SettingsPanel(props) {
      const t = tOf(props)
      const store = props.quotaPulse
      const snapshot = useStore(store)
      const now = useNow(30_000)
      const data = snapshot.data
      const savedConfig = data?.config ?? null
      const savedKey = savedConfig ? JSON.stringify(canonical(savedConfig)) : ''
      const [draft, setDraft] = useState(null)
      const [draftBase, setDraftBase] = useState('')
      const [saving, setSaving] = useState(false)
      const [note, setNote] = useState(null)
      const [keyDrafts, setKeyDrafts] = useState({})
      const [keyBusy, setKeyBusy] = useState(null)

      useEffect(() => {
        if (!data) return
        const next = clone(data.config)
        const nextKey = JSON.stringify(canonical(next))
        if (draft === null) {
          setDraft(next)
          setDraftBase(nextKey)
        } else if (draftBase === JSON.stringify(canonical(draft)) && draftBase !== nextKey) {
          // Clean draft: follow an external saved-config change.
          setDraft(next)
          setDraftBase(nextKey)
        }
        // A dirty draft is never silently overwritten.
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [savedKey])

      useEffect(() => {
        if (snapshot.status === 'idle') void store.refresh(false)
      }, [snapshot.status, store])

      if (!data || !draft) {
        return h('div', { className: 'qp-settings', 'data-usage-query': 'settings' },
          h('style', null, SETTINGS_CSS),
          snapshot.status === 'error'
            ? h('div', { className: 'qp-card' },
              h('p', { className: 'qp-note', 'data-tone': 'error', role: 'alert' }, t('loadFailed', { message: snapshot.error || '' })),
              h('div', null, h(Button, { onClick: () => void store.refresh(true) }, t('retry'))))
            : h('div', { className: 'qp-loading', 'aria-busy': 'true' }, h('span', null, t('loadingSettings'))))
      }

      const dirty = !same(draft, savedConfig)
      const refresh = async () => {
        setNote(null)
        await store.refresh(true)
        if (store.getSnapshot().error) setNote({ tone: 'error', text: t('refreshFailed', { message: store.getSnapshot().error }) })
      }
      const saveSettings = async () => {
        if (saving) return
        setSaving(true)
        setNote(null)
        try {
          const payload = await api('/config', { body: { config: draft } })
          store.adopt(payload.state)
          const next = clone(payload.state.config)
          setDraft(next)
          setDraftBase(JSON.stringify(canonical(next)))
          setNote({ tone: 'ok', text: t('settingsSaved') })
        } catch (error) {
          setNote({ tone: 'error', text: t('saveFailed', { message: error instanceof Error ? error.message : String(error) }) })
        } finally {
          setSaving(false)
        }
      }
      const resetDraft = () => {
        const next = clone(data.config)
        setDraft(next)
        setDraftBase(JSON.stringify(canonical(next)))
        setNote(null)
      }
      const saveKey = async (providerId, ref) => {
        const value = (keyDrafts[providerId] ?? '').trim()
        if (value === '' || keyBusy !== null) return
        setKeyBusy(providerId)
        setNote(null)
        try {
          const payload = await api('/credentials', { body: { ref, value } })
          store.adopt(payload.state)
          setKeyDrafts(prev => ({ ...prev, [providerId]: '' }))
          setNote({ tone: 'ok', text: t('keySaved') })
        } catch (error) {
          setNote({ tone: 'error', text: t('keyFailed', { message: error instanceof Error ? error.message : String(error) }) })
        } finally {
          setKeyBusy(null)
        }
      }
      const clearKey = async (providerId, ref) => {
        if (keyBusy !== null) return
        setKeyBusy(providerId)
        setNote(null)
        try {
          const payload = await api('/credentials/clear', { body: { ref } })
          store.adopt(payload.state)
          setNote({ tone: 'ok', text: t('keyCleared') })
        } catch (error) {
          setNote({ tone: 'error', text: t('clearFailed', { message: error instanceof Error ? error.message : String(error) }) })
        } finally {
          setKeyBusy(null)
        }
      }

      const providers = Array.isArray(data.providers) ? data.providers : []
      const refreshChoices = REFRESH_CHOICES.includes(draft.refreshSeconds)
        ? REFRESH_CHOICES
        : [...REFRESH_CHOICES, draft.refreshSeconds].sort((a, b) => a - b)
      const updateDraft = patch => setDraft(prev => ({ ...prev, ...patch }))

      const providerCards = providers.map(provider => {
        const saved = draft.providers?.[provider.id] ?? {}
        const target = saved.target ?? 'auto'
        const reading = provider.status === 'ready' && provider.reading
        const sourceLabel = provider.status === 'ready' ? sourceName(data, provider.sourceId) : ''
        return h('div', { className: 'qp-provider', key: provider.id, 'data-provider': provider.id },
          h('div', { className: 'qp-provider-top' },
            h('div', { className: 'qp-provider-name' },
              h(ReadingToneDot, { tone: readingTone(provider) }),
              h('strong', null, provider.name),
              h('span', { className: 'qp-id' }, provider.id),
              !provider.active ? h(Tag, { tone: 'neutral' }, t('providerSavedOnly')) : null),
            h('div', { className: 'qp-reading', title: provider.error?.detail ?? '' },
              provider.status === 'ready' && provider.reading
                ? h(React.Fragment, null,
                  h(ProviderReadingSummary, { reading: provider.reading, config: data.config, t, now }),
                  provider.reading.stale ? h('span', { className: 'qp-reading-err' }, `⚠ ${t('staleShort')}`) : null,
                  h('span', { style: { opacity: .85 } }, `${sourceLabel} · ${modeLabel(provider.mode, t)}`),
                  typeof provider.reading.fetchedAt === 'number' ? h('span', null, t('updatedAgo', { age: formatAge(provider.reading.fetchedAt, now, t) })) : null)
                : provider.status === 'ready'
                  ? h('span', null, t('checkingProvider'))
                  : h('span', { className: provider.status === 'error' || provider.status === 'unconfigured' ? 'qp-reading-err' : '' }, providerProblem(provider, t)))),
          h('div', { className: 'qp-controls' },
            h('label', { className: 'qp-field' },
              h('span', null, t('usageSource')),
              h('select', {
                className: 'qp-select', value: target, disabled: saving,
                'aria-label': `${t('usageSource')} — ${provider.name}`,
                onChange: event => setDraft(prev => setProviderDraft(prev, provider.id, { target: event.target.value })),
              }, ...TARGET_CHOICES.map(([value, key]) => h('option', { key: value, value }, t(key))))),
            h('details', { className: 'qp-details' },
              h('summary', null, t('advanced')),
              providerAdvanced({ ...props, provider, t, draft, setDraft, data, savedConfig, draftDirty: dirty, keyDrafts, setKeyDrafts, keyBusy, onSaveKey: saveKey, onClearKey: clearKey }))),
        )
      })

      return h('div', { className: 'qp-settings', 'data-usage-query': 'settings', 'data-view': props.view ?? 'section' },
        h('style', null, SETTINGS_CSS),
        h('div', { className: 'qp-top' },
          h('p', { className: 'qp-lede' }, t('subtitle')),
          h(Button, { disabled: snapshot.refreshing, 'aria-busy': snapshot.refreshing ? 'true' : 'false', onClick: () => void refresh() },
            snapshot.refreshing ? t('refreshing') : t('refreshNow'))),
        h('section', { className: 'qp-card', 'aria-label': t('providerCardTitle') },
          h('div', { className: 'qp-card-head' },
            h('div', null,
              h('h3', { className: 'qp-card-title' }, t('providerCardTitle')),
              h('p', { className: 'qp-card-desc' }, t('providerCardDesc')))),
          providers.length === 0 ? h('p', { className: 'qp-empty' }, t('providersEmpty')) : h(React.Fragment, null, ...providerCards)),
        h('section', { className: 'qp-card', 'aria-label': t('prefsTitle') },
          h('div', { className: 'qp-card-head' },
            h('div', null,
              h('h3', { className: 'qp-card-title' }, t('prefsTitle')),
              h('p', { className: 'qp-card-desc' }, t('prefsDesc')))),
          h('div', { className: 'qp-prefs-grid' },
            h('label', { className: 'qp-field' },
              h('span', null, t('refreshEvery')),
              h('select', {
                className: 'qp-select', value: String(draft.refreshSeconds), disabled: saving,
                onChange: event => updateDraft({ refreshSeconds: Number(event.target.value) }),
              }, ...refreshChoices.map(value => h('option', { key: value, value: String(value) }, t('secondsShort', { value }))))),
            h('label', { className: 'qp-field' },
              h('span', null, t('warnAt')),
              h('input', {
                className: 'qp-input', type: 'number', inputMode: 'numeric', min: 50, max: 99, step: 1,
                value: String(draft.warnPercent), disabled: saving,
                onChange: event => updateDraft({ warnPercent: Number(event.target.value) }),
              })),
            h('label', { className: 'qp-field' },
              h('span', null, t('criticalAt')),
              h('input', {
                className: 'qp-input', type: 'number', inputMode: 'numeric', min: 51, max: 100, step: 1,
                value: String(draft.criticalPercent), disabled: saving,
                onChange: event => updateDraft({ criticalPercent: Number(event.target.value) }),
              }))),
          h('p', { className: 'qp-hint' }, t('thresholdsHint')),
          h('div', { className: 'qp-switches' },
            h(Switch, { checked: draft.showRings, disabled: saving, label: t('showRings'), onChange: next => updateDraft({ showRings: next }) }),
            h(Switch, { checked: draft.showProviderLabel, disabled: saving, label: t('showProviderLabel'), onChange: next => updateDraft({ showProviderLabel: next }) }))),
        h('div', { className: 'qp-actions' },
          h(Button, { variant: 'primary', disabled: saving || !dirty, onClick: () => void saveSettings() }, saving ? t('saving') : t('saveSettings')),
          h(Button, { variant: 'ghost', disabled: saving || !dirty, onClick: resetDraft }, t('resetChanges')),
          h('span', { className: 'qp-note' }, dirty ? t('unsavedChanges') : t('noUnsavedChanges'))),
        note ? h('p', { className: 'qp-note', 'data-tone': note.tone, role: note.tone === 'error' ? 'alert' : 'status' }, note.text) : null,
        snapshot.error && note?.tone !== 'error' ? h('p', { className: 'qp-note', 'data-tone': 'error', role: 'alert' }, t('loadFailed', { message: snapshot.error })) : null)
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'dsh-usage-query: dictionaries')

        const store = new ClientStore()
        const translateNow = () => {
          try { return ctx.locale.bind(NS) } catch { return FALLBACK_TRANSLATE }
        }

        ctx.effect(() => {
          let stopped = false
          const refresh = force => { if (!stopped) void store.refresh(force) }
          void store.refresh(false)
          const timer = setInterval(() => refresh(false), POLL_MS)
          const offStatus = ctx.on('api-session/status', (...args) => {
            if (args[1] === false) refresh(false)
          })
          const offReset = ctx.on('connection/reset', () => refresh(true))
          return () => {
            stopped = true
            clearInterval(timer)
            if (typeof offStatus === 'function') offStatus()
            if (typeof offReset === 'function') offReset()
          }
        }, 'dsh-usage-query: polling and lifecycle')

        const seat = () => ({ quotaPulse: store })

        ctx.slots.inject('conversation.input.dock', () => ctx.slots.register({
          name: 'conversation.input.dock', id: STATUS_ID, order: 160, locale: NS, inject: seat,
        }, props => h(StatusStrip, { ...props, t: typeof props.t === 'function' ? props.t : translateNow() })))

        ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section', id: SETTINGS_ID, order: 45, locale: NS, label: () => translateNow()('sectionLabel'), inject: seat,
        }, props => h(SettingsPanel, { ...props, t: typeof props.t === 'function' ? props.t : translateNow() })))

        ctx.slots.inject('plugins.row.config', () => ctx.slots.register({
          name: 'plugins.row.config', key: 'dsh-usage-query#usage-query', locale: NS, inject: seat,
        }, props => {
          const t = typeof props.t === 'function' ? props.t : translateNow()
          return props.view === 'summary'
            ? (typeof t('configSummary') === 'string' ? t('configSummary') : en.configSummary)
            : h(SettingsPanel, { ...props, t })
        }))
      },
    }
  },
})
