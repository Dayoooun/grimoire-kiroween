---
inclusion: always
---
# Tech stack and conventions

- Language: modern JavaScript (ES modules), **no build step, no framework, no TypeScript**.
  Use JSDoc types on exported functions.
- Runtime: Node.js 20+ for fetch scripts and tests; any evergreen browser for the UI.
- Dependencies: none at runtime. Dev only: `fast-check` for property-based tests.
- Tests: `node --test`. Every pure module in `grimoire/core/` has unit tests and at least
  one property-based test.
- The rule engine is shared code: the same `grimoire/core/judge.js` runs in Node (tests,
  prebuilt verdicts) and in the browser (live re-judging when the reader edits a profile).
  It must therefore not import Node built-ins.
- Network code lives only in `sources/*.js` of each app. Fetchers must:
  - send a descriptive User-Agent that names the project repository,
  - wait at least 700 ms between requests to the same host,
  - never send credentials or cookies,
  - parse defensively: a missing field becomes `null`, never a crash.
- Secrets: none are needed. If a future source needs an API key it is read from an
  environment variable and never written to the repository, logs or generated JSON.
- Dates: store ISO `YYYY-MM-DD` (deadline date in the source's local zone) plus the
  source zone name; convert for display only.
