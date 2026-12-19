# Usage Query

Account balance and plan quota, right beside the model you are using.

Usage Query is a community plugin for [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness). It reads the account behind your current model provider and shows one compact, account-level strip above the composer: a wallet balance, coding-plan usage windows with reset countdowns, the upstream quota Magpie has collected for your gateway account, or an OpenAI organization's month-to-date spend. It does not estimate per-turn costs, keep a ledger, or build a history of your bills.

English | [中文](README.zh.md)

## Features

- **One line above the composer.** Shows the provider, balance or used percentages, SVG progress rings, and reset countdowns. Rings turn amber at the warning threshold and red at the critical threshold.
- **Works with what DSH already has.** Known provider ids are auto-detected and use DSH's credential store and environment fallback. `deepseek-account` reads the account you signed into in DSH without asking for an API key.
- **Magpie behind one route.** `magpie`, `magpie-responses` and `magpie-anthropic` are auto-detected. The strip shows the upstream quota or balance that matches the active model's provider prefix (for example `opencode-go/...` shows OpenCode Go), while Settings lists every account Magpie reports. A local Magpie needs no key, and the gateway address follows the provider's DSH `baseURL`.
- **Per-provider control.** Choose auto-detect, a specific source/mode, or hide a provider. Override a credential name or endpoint when needed.
- **Keys stay on the host.** The browser receives only sanitized readings and credential *status*; key values never appear in config, RPC state, logs or rendered HTML. Keys can be stored from the settings page through DSH's credential service.
- **Honest stale state.** If a later refresh fails under the same account identity, the last successful reading stays visible with a stale marker and the failure reason in its tooltip. A different account or token can never reuse the previous account's reading.
- **English / 中文 UI**, following DSH's locale.
- **Lightweight by design.** Plain ESM host code and one browser module loaded through DSH's module loader; no bundler, native modules or build scripts.

## Supported sources

| Source | Mode | What is shown | Default credential names |
|---|---|---|---|
| Magpie gateway | `magpie:quotas` | Account quota windows and balances reported by Magpie for the active model's upstream provider (all reported accounts in Settings) | none on localhost; DSH's `MAGPIE_GATEWAY_KEY` is forwarded if present. A remote gateway needs its own credential name |
| DeepSeek | `deepseek:account` | Topped-up plus bonus wallets from the DSH account sign-in, in CNY or USD | none — uses the DSH account |
| DeepSeek | `deepseek:api` | API-key wallet balance and its topped-up / granted breakdown | `DEEPSEEK_API_KEY` |
| z.ai / Zhipu GLM | `zai:coding-plan` | 5-hour and 7-day used percentages with reset times | `ZAI_API_KEY`, `GLM_API_KEY`, `ZHIPU_API_KEY` |
| Kimi Code | `kimi:coding-plan` | Returned 5-hour, 7-day, monthly and coding-month windows | `KIMI_CODING_API_KEY`, `KIMI_API_KEY`, `MOONSHOT_API_KEY` |
| Kimi / Moonshot | `kimi:api` | CNY wallet balance | `MOONSHOT_API_KEY`, `KIMI_API_KEY` |
| OpenCode Zen Go | `opencode:coding-plan` | Rolling 5-hour, weekly and monthly used percentages | `OPENCODE_GO_API_KEY`, `OPENCODE_API_KEY` |
| OpenAI | `openai:admin` | Whole organization's reported USD spend for the current UTC month, using a dedicated Admin key | none — a credential name must be set explicitly |

Unknown providers show a short prompt to choose a source. Sub2API gateways are not supported in this version. OpenAI official ordinary API keys do not expose a usable balance endpoint here; the optional `openai:admin` mode reads organization Costs API data and is **spend, not a balance or a remaining budget**.

See [docs/architecture.md](docs/architecture.md) for the code map and API surface.

## Requirements

- DSH `0.3.0-rc.3` (built and registered on DSH Desktop, Windows). The plugin declares `engines.dsh: "^0.3.0-rc.3"` and refuses older hosts rather than guessing.
- Node.js 20 or newer (DSH's runtime supplies it; Node 24.20 was used for local checks).
- A DSH Web or Desktop profile. Plain CLI profiles without the Web server simply do not activate the plugin.

## Install

From the GitHub repository (source is already ready to run; no build step):

```sh
dsh plugin --profile web add github:liang040602/dsh-usage-query
```

Or install the prebuilt tarball attached to the [v0.3.0 release](https://github.com/liang040602/dsh-usage-query/releases/tag/v0.3.0):

```sh
dsh plugin --profile web add https://github.com/liang040602/dsh-usage-query/releases/download/v0.3.0/dsh-usage-query-0.3.0.tgz
```

For DSH Desktop, open **Plugins → Add plugin** and enter the GitHub address or the release tarball URL, then install/enable it. On this machine the plugin is already installed from its local checkout for testing. (The package name is `dsh-usage-query`; an npm publication is optional and is not required for either install route above.)

**Upgrading from the earlier package name:** remove the old `dsh-quota-pulse` bundle before installing `dsh-usage-query`. Version 0.3.0 renames the bundle row to `usage-query`; port any hand-edited config overrides to the new row. Credentials stored in DSH remain available by name.

If DSH asks to restart after installation, restart it; other bundles often reload live.

## Quick start

1. Open **Settings → Usage Query**. (The same page is also reachable from the plugin's row on the **Plugins** page.)
2. Providers that DSH already lists appear as cards. **Auto-detect** normally needs no work: if DSH can resolve the provider's key, Usage Query reads it. `deepseek-account` uses the signed-in DSH account instead.
3. To store a key for a provider, expand **Advanced**, check that the credential name is the one you want (or enter a dedicated one), click **Save settings**, then paste the key and click **Save key**. A key is never shown again after saving.
4. Choose the refresh interval and warning/critical thresholds under **Display & refresh**, then **Save settings**. **Reset changes** restores the saved config.
5. Hover or focus the strip above the composer for its source, mode, update time, reset times, wallet breakdown and any stale/error detail.

### OpenAI organization spend

OpenAI's normal API keys are not used for this reading. Create an organization **Admin key** with the least privilege you need (ideally usage read only), enter a dedicated credential name in the provider's **Advanced** section (for example `OPENAI_ADMIN_READ`), save settings, then store that Admin key. Requests go only to `https://api.openai.com/v1/organization/costs`; redirects, HTTP, custom hosts/ports and endpoint overrides are refused. The whole current UTC month is re-read on each refresh. A complete response with no amount rows displays "No reported spend yet"; an explicit zero displays `$0.00`.

### Custom endpoints and gateways

A provider can point at a custom HTTPS base URL (HTTP is allowed only on loopback). Vendor-default credential names are never sent to a custom host: you must set a dedicated **credential name** for that provider. Custom endpoint support targets a compatible provider API; a generic gateway with a different usage protocol (such as Sub2API) is not supported.

## Configuration

Normal use needs no manual YAML. For a reproducible profile, configure the row inserted by the bundle:

```yaml
- id: usage-query
  config:
    providers:
      deepseek-account:
        target: deepseek:account
      openai:
        target: openai:admin
        credentialRef: OPENAI_ADMIN_READ
      glm-gateway:
        target: zai:coding-plan
        baseUrl: https://gateway.example
        credentialRef: GLM_GATEWAY_KEY
    refreshSeconds: 60
    warnPercent: 80
    criticalPercent: 95
    showRings: true
    showProviderLabel: true
```

- A provider entry is optional. An absent entry means `auto`.
- `target` is one of `auto`, `hidden`, `deepseek:account`, `deepseek:api`, `zai:coding-plan`, `kimi:coding-plan`, `kimi:api`, `opencode:coding-plan`, `openai:admin`.
- `credentialRef` is a credential **name** matching `[A-Za-z_][A-Za-z0-9_]*`, never a key value.
- `baseUrl` must be HTTPS, or HTTP on localhost. Credentials, query strings and fragments in the URL are rejected.
- `refreshSeconds`: 15–3600 (default 60). `warnPercent`: 50–99, `criticalPercent`: 51–100 and greater than `warnPercent`.

The Settings page writes configuration through DSH's `configEditor`, so a rejected value leaves the previous config active. Keys are stored separately through DSH's credential service; resetting the settings draft does not delete a stored key.

## Privacy and security

- No telemetry, analytics, ads or remote code. The only outbound requests are the provider usage requests listed in the table above, sent from the DSH host process.
- Secret values remain in host memory only long enough to call the provider. They are not written to config, sent to the browser, included in error messages, or used in cache keys (cache keys contain a one-way digest).
- Credential names and key actions apply only to saved settings. The UI warns when a draft differs from what is active.
- Reading endpoints are authenticated by DSH (`auth: required`). The settings API rejects requests without DSH's session; mutations additionally require same-origin `Origin`, JSON content type and the `X-Usage-Query: 1` header.
- Stored API keys can be removed from the plugin, but environment variables and DSH-managed sign-ins must be changed in their own source. Removing a stored key may reveal an environment fallback again.
- API and parsing behavior was verified with fixtures; always confirm your provider's current billing terms and permissions before using an Admin key.

## Known limitations

- Only the current reading is kept, in memory, and only for the life of the host process. There is no history, chart, budget, alert push or per-turn cost attribution.
- One reading per provider route; multiple routes that resolve to the same source and credential share a cached reading.
- Automatic source detection uses the provider id. A provider with an unusual id needs a manual source choice; its DSH provider definition's endpoint is not inspected.
- `z.ai / GLM` quota, `Kimi Code` quota and `OpenCode Zen Go` quota endpoints are provider-side usage interfaces that can change. A parse error leaves any last successful reading marked stale rather than showing invented numbers.
- Magpie readings come from the quota/balance cards Magpie has collected at `GET /v1/magpie/quotas`; they are not per-request token or cost statistics. If Magpie has not collected a provider's quota yet, configure or refresh that account in Magpie first. The status line matches the model's upstream prefix and falls back to Magpie's last-served account; the plugin never estimates a missing quota.
- The settings page needs DSH Web/Desktop. This package was built and registered on DSH `0.3.0-rc.3`; it has not been verified on older or newer DSH releases.
- Live provider accounts were not called by the automated test suite. Fixture tests do not guarantee a particular vendor account's response shape or current pricing.

## Development

```sh
npm install
npm run check       # syntax checks + 64 tests
npm pack --dry-run  # inspect the published file set
```

The tests run without spawning child processes, so they also work in restricted environments. CI runs the same check on Node 22 and 24.

```
index.js                 package entry
client.js                browser module (DSH module-loader factory)
src/host/config.js       config and provider resolution
src/host/sources.js      adapters, parsers and HTTP transport
src/host/service.js      cache, credentials, HTTP API
src/host/index.js        Cordis entry
cordis.patch.yml         bundle row
locale/                  plugin-manager display metadata
tests/                   config, adapter, service, client tests
```

## Credits and license

Usage Query was independently designed and implemented for DSH `0.3.0-rc.3`. It was inspired by the scope of [takboo/dsh-usage-state](https://github.com/takboo/dsh-usage-state) (MIT): showing the current provider's balance or plan quota above the composer. It is a separate project, not a fork, and is not affiliated with or endorsed by that project. Provider names and endpoints belong to their respective owners.

[MIT](LICENSE)
