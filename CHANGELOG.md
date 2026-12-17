# Changelog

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
