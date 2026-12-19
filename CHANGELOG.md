# Changelog

## 0.3.0

- Rename the plugin, npm package and GitHub repository to
  `dsh-usage-query` (display name **Usage Query / 用量查询**).
- Rename the bundle/config row to `usage-query`, the API prefix to
  `/usage-query`, and the same-origin mutation header to `X-Usage-Query`.
- The renamed package keeps the Magpie gateway quota support added in 0.2.0.
  To upgrade, remove the old bundle and install `dsh-usage-query`; hand-edited
  config overrides belong under the new `usage-query` row. Stored DSH
  credentials keep their names.

## 0.2.0

- Add Magpie gateway support (`magpie:quotas`). `magpie`, `magpie-responses`
  and `magpie-anthropic` auto-detect behind the gateway.
- Read the gateway's collected quota/balance accounts from
  `GET /v1/magpie/quotas`, normalize 5-hour, 7-day and monthly windows, reset
  times and localized balances.
- Status strip and tooltip choose the upstream account named by the active
  model's provider prefix (e.g. `opencode-go/...`), with last-served fallback.
  Settings list every quota account Magpie reports for a route.
- Follow the DSH `llm-pi-ai` `baseURL` endpoint hint (default
  `http://127.0.0.1:3425`), forward an existing `MAGPIE_GATEWAY_KEY` when
  present, allow keyless loopback access, and require a dedicated credential
  name before sending Magpie credentials to a remote gateway.
- Add parser, service, status rendering and settings tests (64 checks total).

## 0.1.1

- Keep the HTTP timeout timer referenced until the request settles, fixing the
  Node 22 CI failure where an awaited timeout could be cancelled because the
  event loop had already drained. The timer is still cleared in `finally`.
- Regression test asserts a pending timeout is referenced and released after
  settlement.
- Update the CI actions to `actions/checkout@v7` and `actions/setup-node@v7`.
- Install documentation now points at the 0.1.1 tarball; no feature or
  configuration changes from 0.1.0.

## 0.1.0

- Initial release for DSH `0.3.0-rc.3`.
- Composer strip for provider balances, coding-plan windows and OpenAI
  organization month-to-date spend.
- Provider settings, credential management through DSH credentials, refresh
  policy, thresholds and bilingual English / Chinese UI.
- DeepSeek account and API-key balance, z.ai / GLM coding plan, Kimi Code and
  Moonshot API balance, OpenCode Zen Go, and OpenAI Admin costs adapters.
- Authenticated same-origin HTTP API with CSRF checks, stale fallback and tests.
