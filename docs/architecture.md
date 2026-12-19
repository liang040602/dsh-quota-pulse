# Usage Query architecture

Usage Query is split into a small Cordis host plugin and one browser module. It
has no build step, no runtime framework dependency in the browser, and no
database.

## Host

- `src/host/config.js` validates and normalizes the plugin config and resolves
  DSH provider ids to a usage source and mode. It makes no network requests and
  never reads credentials.
- `src/host/sources.js` contains pure payload parsers plus the HTTP transport.
  Vendor endpoints are isolated in adapters. The OpenAI Admin adapter is fixed to
  `https://api.openai.com/v1/organization/costs`, rejects redirects, reads every
  page, and returns a number only after all pages pass validation.
- The Magpie adapter reads `GET /v1/magpie/quotas` at the gateway origin. Its
  parser keeps each upstream account separate and normalizes Magpie windows and
  localized balance strings. The host service reads the `baseURL` hints of live
  `llm-pi-ai` providers through `configEditor`, so the local gateway port follows
  DSH configuration. Loopback gateways work without a gateway key; a configured
  `MAGPIE_GATEWAY_KEY` is forwarded as a Bearer token, and remote gateways need
  their own credential name.
- `src/host/service.js` owns credential selection, the in-memory reading cache,
  stale fallback, account identity checks for DeepSeek account mode, and the
  authenticated HTTP API.
- `src/host/index.js` registers one prefix route (`/usage-query`) on DSH's
  `webServer`, requires DSH authentication, updates its live config through
  `configEditor`, and disposes its route, cache and in-flight signal with the
  plugin.

Readings are cached by source, mode, credential **name**, endpoint and a SHA-256
digest of the credential value. Secret values are never part of keys returned to
the browser. A failed refresh may reuse only a prior success under the same
identity; signing out of a DeepSeek account or changing its token starts a new
identity and cannot resurrect the previous account's reading.

## Browser

`client.js` registers three slots:

- `conversation.input.dock` (`id: usage-query`, order 160): a compact account
  strip above the composer. It selects the provider from the session's
  `modelSelection` projection and renders a cached reading. For Magpie, the
  model id's upstream prefix selects the matching quota account; otherwise the
  last-served account is used.
- `settings.section` (`id: usage-query`, order 45): the settings page under
  **Settings → Usage Query**.
- `plugins.row.config` (`key: dsh-usage-query#usage-query`): the same settings
  page and a one-line summary on the plugin's row in Plugins.

The browser uses only `fetch` against same-origin `/usage-query/api/*`. Mutation
requests carry `X-Usage-Query: 1` and JSON content type; the host requires that
custom header, a matching `Origin` host, and DSH's authenticated web session.
The API never returns a credential value or account token.

## API

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/usage-query/api/state` | Sanitized config, provider statuses and cached/refreshed readings. `?force=1` bypasses freshness. |
| `POST` | `/usage-query/api/refresh` | Force a refresh of all resolved providers. |
| `POST` | `/usage-query/api/config` | Validate and save the plugin config through `configEditor`. |
| `POST` | `/usage-query/api/credentials` | Store one non-empty value in DSH credentials. |
| `POST` | `/usage-query/api/credentials/clear` | Remove a stored value from DSH credentials (environment fallback may remain). |

## Verification

The test suite runs without a DSH process or real credentials:

- configuration validation and provider resolution;
- fixture-based adapter parsing, pagination, fallback, timeout and error mapping;
- service integration with fake DSH services, cache, stale reads, rotation,
  account identity changes, CSRF checks and the HTTP handler;
- browser module loading in a VM, i18n key parity, slot registrations and
  server-rendered status strip output including escaping.

Live account responses depend on the user's own provider accounts and are not
exercised by `npm test`.
