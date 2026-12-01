# Grimoire — one skeleton, two opportunity radars

**Kiroween 2026 · Category: Skeleton Crew**

Grimoire is a skeleton template for *opportunity radars*: apps that pull a public list of
opportunities, normalize every item into one shape, judge each item against the reader's
profile with rules a person can read, and show a deadline board that explains every verdict.

Two very different apps rise from the same bones:

| App | Who it is for | Data source | Folder |
|---|---|---|---|
| **Grant Hunter · 지원사업 사냥꾼** | Korean small-business owners and solo founders | 기업마당 (bizinfo.go.kr), the Korean government's public portal of support programs | [`app-grant-hunter/`](app-grant-hunter/) |
| **Hackathon Radar** | Builders looking for their next hackathon | Devpost's public hackathon list | [`app-hackathon-radar/`](app-hackathon-radar/) |

- Live: `https://dayoooun.github.io/grimoire-kiroween/` (landing) ·
  [`/app-grant-hunter/`](https://dayoooun.github.io/grimoire-kiroween/app-grant-hunter/) ·
  [`/app-hackathon-radar/`](https://dayoooun.github.io/grimoire-kiroween/app-hackathon-radar/)
- Demo video (2:18): https://youtu.be/gsT_1APRBCg
- No login, no server, no tracking. Data refreshes daily through a GitHub Action.

## The problem

Every week the Korean government posts hundreds of support programs for small businesses on
기업마당. Most are reserved for one province, many are loans dressed as "support", and the
deadline is buried in a column. A founder in Busan scrolls past 100 notices for Jeonnam to
find the five that fit. Hackathon hunters have the same problem on a different list:
in-person events on another continent, invite-only events, events that close tomorrow.

Both are the same shape of problem: **a long public list + a personal filter that the list
does not know about + a deadline.** Grimoire is that shape, written once.

## What the template gives you

```
grimoire/
  core/model.js     normalize(raw) -> Opportunity (never throws; unknown -> null)
  core/rules.js     tiny YAML rule format: parse, validate (line numbers), print
  core/judge.js     judge(item, rules, profile, today) -> {verdict, score, fired[]}
  core/board.js     deadline buckets: today / this week / this month / later / rolling / closed
  ui/               static shell: profile editor, filters, board, "why this verdict" drawer
  scripts/build.js  sources -> normalize -> judge -> data/opportunities.json
  new-app.js        scaffold a new radar
```

A rule is one readable line of intent:

```yaml
- id: other-region
  when: { field: region, op: not_contains, value: ${profile.region} }
  effect: exclude
  reason: 다른 지역 기업 전용 공고입니다. Reserved for businesses in another region.
```

`exclude` beats everything, `boost` adds weight, `flag` only explains. Every verdict lists the
rules that fired, so nothing is hidden silently. The **same `judge.js` runs in Node and in the
browser**: change your profile and all items are re-judged instantly on the page.

Make a third radar:

```bash
node grimoire/new-app.js my-radar          # scaffold
# edit app.config.js, sources/*.js, rules.yaml
node grimoire/scripts/build.js app-my-radar
```

## The two apps differ where it matters

| | Grant Hunter | Hackathon Radar |
|---|---|---|
| Source | HTML list page (Korean), regions from title prefix or provincial ministry | JSON API, deadline parsed from "Oct 30 - Dec 04, 2026" |
| Profile | region, stage (예비창업/창업/기존), keyword, kind to hide (Loan…), threshold | format, can travel, favourite theme, prize floor, keyword, threshold |
| Signature rules | banish other provinces; hide loans; boost cash/voucher and AI programs | banish invite-only and travel-only; boost $50k+ prizes and your theme |
| UI language | Korean + English | English |

Neither app edits `grimoire/core/`. That boundary is enforced by a Kiro hook (below).

## How Kiro was used

Everything under [`/.kiro`](.kiro) is the real working set, committed as it was used.

### Steering (`.kiro/steering/`)
Three always-included files written before any code: `product.md` (who it is for, "every
verdict says why", "never hide silently"), `tech.md` (no build step, zero runtime deps,
core must not import Node built-ins so it runs in the browser, polite fetchers with a
named User-Agent and 700 ms spacing, secrets only from env), `structure.md` (template vs app
boundary). The browser/Node rule is what made live re-judging possible without a second
implementation: Kiro never reached for `fs` or `path` inside `grimoire/core/`.

### Spec-driven development (`.kiro/specs/grimoire-core/`)
I gave Kiro CLI one paragraph of intent plus five correctness properties and ran it in
**spec mode** (`kiro-cli chat --mode spec`, Claude Sonnet 4.5). It produced
`requirements.md` (172 lines, EARS-style acceptance criteria), `design.md` (1,537 lines,
29 testable properties) and `tasks.md` (11 tasks, 20 sub-tasks, with a dependency-wave graph).

Then implementation ran task by task from `tasks.md`:
- Tasks 1–4 (model, rules, judge, board + unit and property tests) were implemented by Kiro
  CLI headless (`--no-interactive`) with the cheapest model, `qwen3-coder-next` (0.05×
  credits): 2,855 lines across 10 files, first pass 54/75 tests green, after Kiro's own
  repair loop 70/75.
- Tasks 5–11, the two apps and the fixes after the repair loop were **not** written in Kiro.
  They were written outside Kiro with another AI coding agent (GJC, running Claude), from the
  same `tasks.md`, and reviewed by the author. The spec stayed the source of truth: when behaviour changed (case-insensitive `contains`, tags keep
  their original spelling so Korean tags survive, placeholders also filled in reasons) the
  **requirement was edited first**, then the code.

Compared with vibe coding: the spec caught decisions early (what does `missing` mean, which
bucket gets "8 days left", is exclude stronger than any boost) and the property list turned
into real fast-check tests. The places where things went wrong were exactly the places the
spec was silent — see "What broke" below.

### Agent hooks (`.kiro/hooks/`)
- `test-on-save.json` — `PostFileSave` on `grimoire/core/**` or `tests/**`: reruns the suite
  so a failing property shows up in the same agent turn.
- `no-secrets.json` — `PostFileSave` on any text file: runs `scripts/scan-secrets.js`
  (API keys, tokens, absolute home paths). The repo is public; this is the guard.
- `task-verify.json` — `PostTaskExecution`: full `npm test` after every spec task;
  `PreTaskExecution` agent prompt: "do not edit `grimoire/core/` from an app task".

Measured from the Kiro CLI session logs (`~/.kiro/sessions`, `hookId` entries): during the
Kiro runs `no-secrets` fired 67 times and `test-on-save` 62 times. The two `task-verify`
hooks never appear in those logs, so I do not claim they ran.

### Property-based testing
Properties from `design.md`, written with fast-check: normalize never throws and is
idempotent; any fired exclude ⇒ `excluded`; adding a boost never lowers the score; judge
never throws on any normalized item; the board is a partition (every item in exactly one
bucket); rule print → parse round-trips.

PBT found a real bug unit tests missed: the rule printer/parser round-trip failed on a rule
id of a single space and on reasons containing `'` — YAML single-quote escaping (`''`) was
written but never read back. Fixed in `rules.js`, property now green.

### What broke, honestly
- Kiro's headless run hit a transient `NetworkUnreachableError` mid-task and stopped; resuming
  with `--resume` continued the same session.
- Three board tests written by Kiro contradicted its own requirements (8 days left was
  expected in "later" while the requirement says "within 30 days" ⇒ this month). The spec
  was right; the tests were fixed.
- Kiro lower-cased all tags and generated tags from English title words — not in the spec,
  and it silently broke Korean tags and `equals` rules. Requirement added, behaviour fixed.
- Kiro left four `console.log('DEBUG …')` lines in the parser. Removed.

### Free-tier budget (measured)
This was built on the **Kiro Free tier (50 credits/month)**, no paid plan.

| Step | Model | Credits used (cumulative) |
|---|---|---|
| First spec attempt (tools not trusted, nothing written) | Sonnet 4.5 | 0.66 |
| Spec: requirements → design → tasks | Sonnet 4.5 | 11.33 |
| Tasks 1–4 implementation | qwen3-coder-next | 13.56 |
| Repair loop to 70/75 (40-minute autonomous run) | qwen3-coder-next | 41.21 |

The cheap model was cheap per token but a long autonomous repair loop still used ~28
credits. Lesson: on a small budget, spend credits on the spec (it paid for itself) and keep
repair loops short. The remaining work was done outside Kiro (see the split below).

### Who wrote what (counted from `git diff --numstat`, saved fixtures and generated data excluded)

| Part | Kiro (CLI, Free tier) | Other AI agent (GJC / Claude) | Human (author) |
|---|---|---|---|
| Steering `.kiro/steering/` | — | 75 lines | chose the idea and constraints, reviewed |
| Spec `.kiro/specs/grimoire-core/` | requirements, design, tasks: 1,975 lines | the one-paragraph intent and 5 properties fed to spec mode; 3 requirement edits; task checkboxes | reviewed |
| Hooks, secret scan, package | — | 110 lines | chose what to guard, reviewed |
| Core + unit/property tests (tasks 1–4) | 2,861 lines incl. repair loop (commits `0952a4d`, `15f1bb4`) | 41 lines added, 40 removed in fixes afterwards | reviewed |
| Tasks 5–11, both apps, UI, build, scaffolder, docs, CI | — | ~1,240 lines up to `ae2fd69` (commits `d7aeac3`…`ae2fd69`) | product decisions, review, acceptance in the browser |

Commit timestamps after `15f1bb4` are minutes apart because that work was done by the other
agent, not typed by hand.

Note: `design.md` (Kiro's own output, kept unedited) says the UI uses "hand-written components". It means plain JavaScript components without a UI framework, not who typed the code; the UI was written by the other AI agent as shown above.

## Known limitations

- Grant Hunter judges from the list page only (title, region, ministry, dates). Eligibility
  details inside each notice (company age, revenue, industry codes) are not read, so
  "Summoned" means "worth opening", not "you qualify".
- Region detection uses the title prefix or a provincial ministry name; a central-ministry
  program that is in fact regional is treated as nationwide.
- Tasks 5–11 and both apps were written outside Kiro by another AI agent after the free
  credits ran low. Kiro hooks fire only inside Kiro, so that part ran the same checks through
  `npm test` and `npm run scan` instead.
- The `stage` rule matches the stage word in the notice title (e.g. 예비창업); notices that
  state the stage only inside the body are not boosted.
- Deadlines are dates without times; "today" uses the reader's local date.

## Run it

```bash
npm install                 # dev only: fast-check
npm test                    # 81 tests: unit, property-based, pipeline integration
node grimoire/scripts/build.js app-grant-hunter --fixtures     # offline, from saved pages
node grimoire/scripts/build.js app-hackathon-radar             # live
python3 -m http.server 8765 # then open http://localhost:8765/
```

## Data and etiquette

- Both sources are public pages anyone can open without logging in. Fetchers send a
  User-Agent naming this repository, wait 700–800 ms between requests, and run once a day.
- Every card links to the original notice; Grimoire never republishes full notice text.
- `sources/fixtures/` holds real list pages saved on 2026-12-01 so tests and the offline demo
  are reproducible.

## Built before / during the hackathon

All code in this repository was written during the Kiroween 2026 submission period. The idea
comes from the author's day job (helping Korean small businesses find support programs); no
code from earlier projects was copied.

## License

MIT — see [LICENSE](LICENSE).
