# Implementation Plan: grimoire-core

## Overview

This plan breaks down the implementation of grimoire-core into small, verifiable tasks following a bottom-up dependency order. Each task includes both implementation and tests (unit tests + property-based tests with fast-check). Core modules are implemented first, followed by build scripts, UI, and app scaffolding.

## Tasks

- [x] 1. Set up project structure and test framework
  - Create `grimoire/core/` directory structure
  - Create `package.json` with fast-check dev dependency
  - Create `grimoire/core/test-utils.js` with shared test helpers and fast-check arbitraries (arbOpportunity, arbRule)
  - Verify: Run `npm install` and import fast-check in a test file
  - _Requirements: 10.2_

- [x] 2. Implement opportunity normalizer
  - [x] 2.1 Implement `grimoire/core/model.js` with normalize() function
    - Create Opportunity_Model type (JSDoc)
    - Implement normalize(raw, defaults) with defensive error handling
    - Apply defaults before setting null for missing fields
    - Handle all edge cases (null input, missing fields, invalid types)
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 9.4, 9.5, 9.6_

  - [x]* 2.2 Write property tests for model.js
    - **Property 1: Normalizer output structure**
    - **Validates: Requirements 1.2**
    - **Property 2: Normalizer handles missing fields**
    - **Validates: Requirements 1.3, 1.6**
    - **Property 3: Normalizer never throws**
    - **Validates: Requirements 1.4**
    - **Property 4: Normalizer idempotence**
    - **Validates: Requirements 1.5**

  - [x]* 2.3 Write unit tests for model.js
    - Test specific examples (known input → known output)
    - Test edge cases (empty object, null, undefined, malformed dates)
    - Test default application (defaults override missing fields)
    - _Requirements: 10.1_

- [x] 3. Implement rule parser, validator, and printer
  - [x] 3.1 Implement `grimoire/core/rules.js` with parseRules(), printRules(), validateRules()
    - Create Rule and Condition types (JSDoc)
    - Implement simple YAML parser (list of objects with scalars only)
    - Implement validator for required fields, valid operators, valid effects
    - Implement YAML printer with proper indentation
    - Return errors array instead of throwing
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9, 3.1, 3.2_

  - [x]* 3.2 Write property tests for rules.js
    - **Property 5: Rule parser extracts fields correctly**
    - **Validates: Requirements 2.2, 2.3**
    - **Property 6: Rule validation reports missing fields**
    - **Validates: Requirements 2.7**
    - **Property 7: Rule validation reports invalid operators**
    - **Validates: Requirements 2.8**
    - **Property 8: Rule validation reports invalid effects**
    - **Validates: Requirements 2.9**
    - **Property 9: Rule printer produces valid YAML**
    - **Validates: Requirements 3.1**
    - **Property 10: Rule printer/parser round-trip equivalence**
    - **Validates: Requirements 3.2**

  - [x]* 3.3 Write unit tests for rules.js
    - Test specific YAML examples (valid rules, invalid syntax, missing fields)
    - Test each supported operator
    - Test error message format (includes line numbers, field names)
    - Test round-trip with specific rule objects
    - _Requirements: 10.5_

- [x] 4. Checkpoint - Ensure model and rules tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 5. Implement rule engine
  - [x] 5.1 Implement `grimoire/core/judge.js` with judge() function
    - Create Verdict and FiredRule types (JSDoc)
    - Implement profile placeholder substitution (${profile.field})
    - Implement condition evaluation for all operators (contains, not_contains, equals, in, before_days, after_days, missing)
    - Implement verdict logic (exclude trumps all, then score threshold)
    - Compute score as sum of boost rule weights
    - Collect all fired rules with their metadata
    - Use default threshold of 2 if not provided
    - Never throw on invalid input
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8, 4.9, 4.10, 4.11, 4.12, 9.1, 9.2, 9.3_

  - [x]* 5.2 Write property tests for judge.js
    - **Property 11: Judge output structure**
    - **Validates: Requirements 4.2**
    - **Property 12: Judge placeholder substitution**
    - **Validates: Requirements 4.3**
    - **Property 13: Exclude rule forces excluded verdict**
    - **Validates: Requirements 4.4**
    - **Property 14: Verdict is recommend when score meets threshold**
    - **Validates: Requirements 4.5, 4.9**
    - **Property 15: Verdict is maybe when score below threshold**
    - **Validates: Requirements 4.6, 4.9**
    - **Property 16: Score is sum of fired boost weights**
    - **Validates: Requirements 4.7**
    - **Property 17: Fired array contains all matching rules**
    - **Validates: Requirements 4.8**
    - **Property 18: Judge never throws**
    - **Validates: Requirements 4.10**
    - **Property 19: Judge is deterministic**
    - **Validates: Requirements 4.11**
    - **Property 20: Judge score monotonicity with boost rules**
    - **Validates: Requirements 4.12**

  - [x]* 5.3 Write unit tests for judge.js
    - Test each operator with specific examples
    - Test exclude trumps boost logic
    - Test threshold boundary conditions (score = threshold, score = threshold - 1)
    - Test placeholder substitution with missing profile fields
    - Test empty rule list, empty profile
    - _Requirements: 10.3_

- [x] 6. Implement deadline board
  - [x] 6.1 Implement `grimoire/core/board.js` with createBoard() function
    - Create Board type (JSDoc)
    - Implement bucketing logic (overdue, today, thisWeek, thisMonth, later, noDeadline)
    - Calculate days remaining for each opportunity
    - Place each opportunity in exactly one bucket
    - Sort within buckets (deadline asc then score desc for deadline buckets, score desc for no-deadline)
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 5.8, 5.9, 5.10, 5.11_

  - [x]* 6.2 Write property tests for board.js
    - **Property 21: Board bucketing is a partition**
    - **Validates: Requirements 5.9**
    - **Property 22: Board overdue bucket correctness**
    - **Validates: Requirements 5.3**
    - **Property 23: Board today bucket correctness**
    - **Validates: Requirements 5.4**
    - **Property 24: Board this-week bucket correctness**
    - **Validates: Requirements 5.5**
    - **Property 25: Board this-month bucket correctness**
    - **Validates: Requirements 5.6**
    - **Property 26: Board later bucket correctness**
    - **Validates: Requirements 5.7**
    - **Property 27: Board no-deadline bucket correctness**
    - **Validates: Requirements 5.8**
    - **Property 28: Board sorting within deadline buckets**
    - **Validates: Requirements 5.10**
    - **Property 29: Board sorting within no-deadline bucket**
    - **Validates: Requirements 5.11**

  - [x]* 6.3 Write unit tests for board.js
    - Test specific date ranges (today, 3 days out, 15 days out, 60 days out)
    - Test null deadline handling
    - Test sorting with equal deadlines (should sort by score)
    - Test empty opportunity list
    - _Requirements: 10.7_

- [x] 7. Checkpoint - Ensure all core module tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 8. Implement build pipeline orchestration
  - [x] 8.1 Create `grimoire/scripts/build.js` with pipeline logic
    - Discover all source modules in sources/ directory
    - Execute each source's fetch() function
    - Pass raw opportunities through normalize() with source defaults
    - Parse rules.yaml using parseRules()
    - Judge each opportunity using judge() with rules and default profile
    - Write opportunities with verdicts to data/opportunities.json
    - Add generatedAt timestamp to output
    - Log progress for each source
    - Handle source errors gracefully (log and continue)
    - Fail build if rules.yaml is invalid
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 7.7_

  - [x]* 8.2 Write integration tests for build.js
    - Create mock source modules with controlled output
    - Test complete pipeline (fetch → normalize → judge → write)
    - Test source error handling (one source fails, others continue)
    - Test rule parsing error (build fails)
    - Test output file format (generatedAt, opportunities array)
    - Verify build script can be run with `node scripts/build.js`

- [x] 9. Implement static UI shell
  - [x] 9.1 Create `grimoire/ui/index.html` with app structure
    - Create semantic HTML shell with mounting points
    - Include app.js and style.css as ES modules
    - Add meta tags for viewport and charset
    - _Requirements: 6.1_

  - [x] 9.2 Implement `grimoire/ui/app.js` with UI logic
    - Implement data loading (fetch data/opportunities.json)
    - Implement board rendering with deadline buckets
    - Implement verdict filters (recommend, maybe, excluded)
    - Implement search input (filter by title, org, summary)
    - Implement tag filter (multi-select checkboxes)
    - Implement detail drawer (slide-out panel with opportunity details and fired rules)
    - Implement profile editor form with field inputs
    - Implement live re-judging (call judge() when profile changes)
    - Apply theme colors from app.config.js using CSS variables
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 6.8, 6.9_

  - [x] 9.3 Create `grimoire/ui/style.css` with Kiroween theme
    - Implement dark background with spooky aesthetic
    - Define CSS custom properties for theme colors
    - Implement responsive layout (mobile-first, breakpoint at 768px)
    - Style board buckets with collapsible sections
    - Style detail drawer with slide-in animation
    - Style profile editor form
    - Style filters and search inputs
    - Ensure high contrast for readability (AAA compliance)
    - _Requirements: 6.10_

- [x] 10. Implement app scaffolding script
  - [x] 10.1 Create `grimoire/new-app.js` with scaffolding logic
    - Accept app name as command-line argument
    - Create app-{name} directory
    - Copy grimoire/ui/ files to new app directory
    - Create app.config.js with placeholder values (name, theme, profile fields)
    - Create empty rules.yaml file
    - Create sources/ directory with template source module
    - Create data/ directory
    - Create index.html that loads UI shell
    - Log success message with next steps
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7, 8.8_

  - [x]* 10.2 Write integration test for new-app.js
    - Run scaffolding script with test app name
    - Verify directory structure created
    - Verify all required files exist (index.html, app.config.js, rules.yaml, sources/example.js, data/)
    - Verify template source module has correct structure
    - Clean up test app directory after test

- [x] 11. Final checkpoint - End-to-end smoke test
  - Ensure all tests pass, ask the user if questions arise.
  - Done outside Kiro: 81/81 tests, both apps built and opened in a browser with 0 console errors (2026-12-01).

## Notes

- Tasks marked with `*` are optional property-based and unit test tasks that can be skipped for faster MVP
- Each core module is implemented with its tests before moving to the next module
- Build pipeline comes after all core modules are complete
- UI shell comes after build pipeline so it can reference generated data format
- App scaffolding comes last as it depends on all other components being complete
- Property tests use fast-check with minimum 100 iterations per property
- All core modules (grimoire/core/*.js) must not import Node.js built-ins to enable browser-node sharing
- Build script and scaffolding script may import Node.js built-ins (fs, path, etc.)
- Each task is small (1-3 files) and can be verified immediately after completion

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1"] },
    { "id": 1, "tasks": ["2.1"] },
    { "id": 2, "tasks": ["2.2", "2.3"] },
    { "id": 3, "tasks": ["3.1"] },
    { "id": 4, "tasks": ["3.2", "3.3"] },
    { "id": 5, "tasks": ["4"] },
    { "id": 6, "tasks": ["5.1"] },
    { "id": 7, "tasks": ["5.2", "5.3"] },
    { "id": 8, "tasks": ["6.1"] },
    { "id": 9, "tasks": ["6.2", "6.3"] },
    { "id": 10, "tasks": ["7"] },
    { "id": 11, "tasks": ["8.1"] },
    { "id": 12, "tasks": ["8.2"] },
    { "id": 13, "tasks": ["9.1", "9.2", "9.3"] },
    { "id": 14, "tasks": ["10.1"] },
    { "id": 15, "tasks": ["10.2"] },
    { "id": 16, "tasks": ["11"] }
  ]
}
```
