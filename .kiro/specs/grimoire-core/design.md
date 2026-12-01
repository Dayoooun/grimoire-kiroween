# Design Document: grimoire-core

## Overview

grimoire-core is a reusable skeleton template for building "opportunity radar" applications. It provides a complete stack from data ingestion to UI rendering, enabling developers to stand up a new radar app in an afternoon by writing only source-specific fetchers and rules.

The core consists of:
- **Shared data model** (`model.js`) — normalize any source into one shape
- **Rule engine** (`judge.js`) — evaluate declarative rules against opportunities and profiles
- **Rule parser/printer** (`rules.js`) — read and write human-readable YAML rules
- **Deadline board** (`board.js`) — bucket and sort opportunities by time remaining
- **Static UI shell** (`ui/`) — browser-based interface for viewing, filtering, and re-judging opportunities
- **Build orchestration** (`scripts/build.js`) — fetch, normalize, judge, and publish data
- **App scaffolding** (`new-app.js`) — generate a new radar app from the template

The design prioritizes:
1. **Simplicity**: No build step, no framework, no TypeScript — just modern JavaScript ESM
2. **Portability**: Core modules run in both Node.js and browsers without modification
3. **Transparency**: Judgments always explain why (fired rules visible in UI)
4. **Declarative rules**: Non-programmers can read and modify YAML rule files
5. **Correctness**: Property-based testing with fast-check ensures core logic handles all inputs

## Architecture

### High-Level System Architecture

```mermaid
graph TB
    subgraph "Build Time (Node.js)"
        Sources[sources/*.js<br/>App-specific fetchers]
        BuildScript[scripts/build.js<br/>Orchestrator]
        RawData[Raw opportunity data]
        
        Sources -->|fetch| RawData
        RawData -->|normalize| Normalizer
        Normalizer -->|Opportunity_Model| Judge
        Rules[rules.yaml] -->|parse| Judge
        DefaultProfile[Default profile] --> Judge
        Judge -->|Verdict + Score| DataFile[data/opportunities.json]
    end
    
    subgraph "Runtime (Browser)"
        DataFile -->|fetch| UIShell[ui/app.js<br/>Static UI Shell]
        UIShell -->|render| Display[Deadline Board<br/>Filters<br/>Search]
        Display -->|user edits profile| ProfileEditor
        ProfileEditor -->|re-judge| Judge2[judge.js<br/>in browser]
        Judge2 -->|update verdicts| Display
    end
    
    subgraph "Shared Core Modules"
        Normalizer[core/model.js<br/>normalize]
        Judge[core/judge.js<br/>rule engine]
        RulesParser[core/rules.js<br/>parse/print YAML]
        Board[core/board.js<br/>bucket by deadline]
    end
    
    Judge -.->|imports| RulesParser
    UIShell -.->|imports| Judge
    UIShell -.->|imports| Board
    BuildScript -.->|imports| Normalizer
    BuildScript -.->|imports| Judge
    BuildScript -.->|imports| RulesParser
    
    style Normalizer fill:#e1f5ff
    style Judge fill:#e1f5ff
    style RulesParser fill:#e1f5ff
    style Board fill:#e1f5ff
```

**Key architectural decisions:**

1. **Browser-Node code sharing**: Core modules (`grimoire/core/*.js`) contain zero Node.js built-ins. They export pure functions that work identically in Node 20+ and evergreen browsers. Network I/O, file system access, and other platform-specific operations live in `sources/*.js` (Node only) and `ui/app.js` (browser only).

2. **Static site architecture**: No server required. The build script writes `data/opportunities.json` as a static asset. The UI loads this file with `fetch()`, renders opportunities, and re-judges them in the browser when the user edits their profile. Hosting requires only static file serving (GitHub Pages, Vercel, Netlify, S3+CloudFront).

3. **Separation of concerns**:
   - **App-specific code**: Lives in `app-{name}/` folders (sources, rules, config, data)
   - **Template code**: Lives in `grimoire/` folder (core logic, UI shell, scripts)
   - Apps copy the template at creation time and may add files but must not edit `grimoire/core/`

4. **Build-time pre-judging + runtime re-judging**: Opportunities are judged once at build time with a default profile, written to JSON, then re-judged live in the browser when the user customizes their profile. This enables instant feedback without a backend.

### Module Dependency Graph

```mermaid
graph LR
    model[core/model.js<br/>normalize]
    judge[core/judge.js<br/>evaluate rules]
    rules[core/rules.js<br/>parse/print YAML]
    board[core/board.js<br/>bucket by deadline]
    build[scripts/build.js]
    ui[ui/app.js]
    newapp[new-app.js]
    
    judge -->|imports| rules
    build -->|imports| model
    build -->|imports| judge
    build -->|imports| rules
    ui -->|imports| judge
    ui -->|imports| board
    
    style model fill:#d4edda
    style judge fill:#d4edda
    style rules fill:#d4edda
    style board fill:#d4edda
```

**Import rules:**
- Core modules may import other core modules but never Node built-ins
- Build scripts may import core modules and Node built-ins
- UI may import core modules but never Node built-ins
- Sources may import Node built-ins (e.g., `fetch`, `fs`)

## Components and Interfaces

### 1. Opportunity Normalizer (`core/model.js`)

**Responsibility**: Transform raw opportunity data from any source into a consistent `Opportunity_Model` shape. Handle missing fields gracefully and apply source-specific defaults.

**Public API**:

```javascript
/**
 * Normalize a raw opportunity object into the standard model.
 * @param {object} raw - Raw opportunity data from a source
 * @param {object} defaults - Source-specific default values
 * @returns {Opportunity_Model} Normalized opportunity
 */
export function normalize(raw, defaults) { ... }
```

**Data Types**:

```javascript
/**
 * @typedef {object} Opportunity_Model
 * @property {string} id - Unique identifier
 * @property {string} source - Source name (e.g., "bizinfo", "devpost")
 * @property {string} title - Opportunity title
 * @property {string} url - Link to full details
 * @property {string} org - Organizing entity
 * @property {string[]} tags - Category tags
 * @property {string|null} region - Geographic region (nullable)
 * @property {string|null} deadline - ISO YYYY-MM-DD in source's local zone (nullable)
 * @property {string} deadlineZone - IANA timezone name (e.g., "Asia/Seoul")
 * @property {string|null} prize - Prize amount or description (nullable)
 * @property {string|null} amountText - Funding amount as text (nullable)
 * @property {string} summary - Brief description
 * @property {string} fetchedAt - ISO 8601 timestamp when data was fetched
 */
```

**Design decisions**:

1. **Never throw**: The normalizer catches all errors and returns a valid `Opportunity_Model` with null fields where data is missing. This prevents one malformed opportunity from breaking the entire build.

2. **Defaults first, then null**: Apply `defaults` for missing fields before setting null. This allows sources to specify fallback values (e.g., `deadlineZone: "Asia/Seoul"` for all Korean grants).

3. **Idempotence**: Normalizing an already-normalized opportunity produces an equivalent result. This simplifies testing and allows safe re-normalization.

4. **Minimal validation**: The normalizer does not validate business rules (e.g., deadline must be in the future). Validation happens in the rule engine via exclude rules.

### 2. Rule Parser and Printer (`core/rules.js`)

**Responsibility**: Parse human-readable YAML rule files into JavaScript objects and serialize rule objects back to YAML. Validate rule structure and report actionable errors.

**Public API**:

```javascript
/**
 * Parse a YAML rule file into rule objects.
 * @param {string} yamlText - YAML content
 * @returns {{rules: Rule[], errors: string[]}} Parsed rules and validation errors
 */
export function parseRules(yamlText) { ... }

/**
 * Print rule objects as YAML text.
 * @param {Rule[]} rules - Rule objects to serialize
 * @returns {string} YAML text
 */
export function printRules(rules) { ... }

/**
 * Validate rule objects for structural correctness.
 * @param {Rule[]} rules - Rules to validate
 * @returns {string[]} Array of error messages (empty if valid)
 */
export function validateRules(rules) { ... }
```

**Data Types**:

```javascript
/**
 * @typedef {object} Rule
 * @property {string} id - Unique rule identifier
 * @property {Condition} when - Condition to evaluate
 * @property {string} effect - One of: "exclude", "boost", "flag"
 * @property {number} weight - Integer score (used only for boost rules)
 * @property {string} reason - Human-readable explanation
 */

/**
 * @typedef {object} Condition
 * @property {string} field - Opportunity field to test (e.g., "tags", "region")
 * @property {string} op - Operator: contains, not_contains, equals, in, before_days, after_days, missing
 * @property {any} value - Value to compare against (may include ${profile.field} placeholders)
 */
```

**Rule YAML format** (small subset for readability):

```yaml
- id: exclude-closed
  when:
    field: deadline
    op: before_days
    value: 0
  effect: exclude
  reason: Deadline has passed

- id: boost-tech-grants
  when:
    field: tags
    op: contains
    value: technology
  effect: boost
  weight: 3
  reason: Technology-focused program
```

**Supported operators**:
- `contains`: Array includes value or string contains substring
- `not_contains`: Inverse of contains
- `equals`: Exact match (string or number)
- `in`: Value is one of a list
- `before_days`: Date is before today + N days (N can be negative)
- `after_days`: Date is after today + N days
- `missing`: Field is null or undefined

**Design decisions**:

1. **Small YAML subset**: Only support the minimal YAML needed for rule files (list of objects with scalars and nested objects). No anchors, no multi-line strings, no complex types. This allows a simple hand-rolled parser without a full YAML library dependency.

2. **Validation at parse time**: Report all structural errors (missing fields, invalid operators, unknown effects) when parsing, not at judgment time. This catches mistakes early.

3. **Line numbers in errors**: Include YAML line numbers in error messages so developers can quickly locate problems.

4. **Round-trip fidelity**: `printRules(parseRules(yaml).rules)` produces equivalent YAML (modulo whitespace and comments). This enables programmatic rule generation and modification.

### 3. Rule Engine (`core/judge.js`)

**Responsibility**: Evaluate a list of rules against an opportunity and profile to produce a verdict, score, and list of fired rules.

**Public API**:

```javascript
/**
 * Judge an opportunity against rules and profile.
 * @param {Opportunity_Model} opportunity - Normalized opportunity
 * @param {Rule[]} rules - Parsed rule list
 * @param {object} profile - User profile with field values
 * @param {string} today - ISO date string (YYYY-MM-DD) for relative date calculations
 * @returns {Verdict} Judgment result
 */
export function judge(opportunity, rules, profile, today) { ... }
```

**Data Types**:

```javascript
/**
 * @typedef {object} Verdict
 * @property {string} verdict - One of: "recommend", "maybe", "excluded"
 * @property {number} score - Sum of boost rule weights
 * @property {FiredRule[]} fired - All rules whose conditions matched
 */

/**
 * @typedef {object} FiredRule
 * @property {string} id - Rule identifier
 * @property {string} effect - Rule effect
 * @property {number} weight - Rule weight (0 for non-boost rules)
 * @property {string} reason - Human-readable explanation
 */
```

**Judgment algorithm**:

1. **Profile substitution**: For each rule, replace `${profile.field}` placeholders in `when.value` with the corresponding profile field value. If the profile field is missing, treat the value as literal text.

2. **Condition evaluation**: For each rule, evaluate `when` against the opportunity:
   - Extract `opportunity[when.field]`
   - Apply `when.op` with `when.value`
   - Rules with false conditions do not fire

3. **Score calculation**: Sum the `weight` of all fired rules with `effect: "boost"`

4. **Verdict determination**:
   - If any fired rule has `effect: "exclude"` → `verdict: "excluded"`
   - Else if `score >= profile.threshold` → `verdict: "recommend"`
   - Else → `verdict: "maybe"`
   - Default threshold is 2 if not provided in profile

5. **Collect fired rules**: Include all rules whose conditions matched in the `fired` array

**Design decisions**:

1. **Deterministic evaluation**: Given the same inputs, `judge()` always returns the same verdict. No randomness, no side effects, no external state.

2. **Never throw**: Handle malformed opportunities gracefully (treat missing fields as null). This ensures one bad opportunity does not crash the build or UI.

3. **Exclude trumps all**: Even if an opportunity has a high score, a single exclude rule makes it excluded. This ensures critical filters (e.g., "not in my region") always apply.

4. **Score monotonicity**: Adding a boost rule can only increase or maintain the score, never decrease it. This makes rule behavior predictable.

5. **Profile as dependency injection**: The rule engine does not know what profile fields exist. Apps define their own profiles and reference them in rules via `${profile.field}` syntax.

### 4. Deadline Board (`core/board.js`)

**Responsibility**: Bucket opportunities by deadline proximity and sort them within buckets for display.

**Public API**:

```javascript
/**
 * Bucket and sort opportunities by deadline.
 * @param {Opportunity_Model[]} opportunities - List of opportunities
 * @param {string} today - ISO date string (YYYY-MM-DD) for calculating days remaining
 * @returns {Board} Opportunities organized by deadline bucket
 */
export function createBoard(opportunities, today) { ... }
```

**Data Types**:

```javascript
/**
 * @typedef {object} Board
 * @property {Opportunity_Model[]} overdue - Deadline before today
 * @property {Opportunity_Model[]} today - Deadline equals today
 * @property {Opportunity_Model[]} thisWeek - Deadline within 7 days
 * @property {Opportunity_Model[]} thisMonth - Deadline within 30 days
 * @property {Opportunity_Model[]} later - Deadline more than 30 days out
 * @property {Opportunity_Model[]} noDeadline - Deadline is null
 */
```

**Bucketing algorithm**:

1. Parse `opportunity.deadline` and `today` as dates
2. Calculate `daysRemaining = deadline - today`
3. Place opportunity in exactly one bucket:
   - `daysRemaining < 0` → overdue
   - `daysRemaining === 0` → today
   - `0 < daysRemaining <= 7` → thisWeek
   - `7 < daysRemaining <= 30` → thisMonth
   - `daysRemaining > 30` → later
   - `deadline === null` → noDeadline

**Sorting within buckets**:
- **Buckets with deadlines**: Sort by deadline ascending (earliest first), then by score descending (highest first)
- **noDeadline bucket**: Sort by score descending only

**Design decisions**:

1. **Partition property**: Each opportunity appears in exactly one bucket. This ensures no duplicates and no missing items.

2. **Timezone handling**: The board compares dates as strings (YYYY-MM-DD) without timezone conversion. The source is responsible for providing dates in the user's local zone (or a consistent zone).

3. **Explicit bucket names**: Use human-readable bucket names (`thisWeek`, `thisMonth`) instead of numeric ranges. This makes the UI code clearer.

### 5. Build Script (`scripts/build.js`)

**Responsibility**: Orchestrate the data pipeline from fetching to publishing. Execute all sources, normalize opportunities, judge them, and write the final JSON file.

**Pipeline**:

1. **Discover sources**: Read all `.js` files in `sources/` directory
2. **Execute sources**: For each source, call its exported `fetch()` function to get raw opportunities
3. **Normalize**: Pass each raw opportunity through `normalize()` with source defaults
4. **Judge**: Pass each normalized opportunity through `judge()` with rules and default profile
5. **Write output**: Serialize all opportunities with verdicts to `data/opportunities.json`
6. **Error handling**: Log errors from individual sources but continue with remaining sources

**Output format**:

```json
{
  "generatedAt": "2026-10-31T12:00:00Z",
  "opportunities": [
    {
      "id": "grant-123",
      "source": "bizinfo",
      "title": "Tech Startup Grant",
      ...
      "verdict": "recommend",
      "score": 5,
      "fired": [
        {"id": "boost-tech", "effect": "boost", "weight": 3, "reason": "Technology-focused program"},
        {"id": "boost-startup", "effect": "boost", "weight": 2, "reason": "Startup-friendly"}
      ]
    }
  ]
}
```

**Design decisions**:

1. **Fail-safe execution**: If one source throws an error, log it and continue with other sources. This prevents one flaky API from blocking the entire build.

2. **Progress logging**: Print source names and opportunity counts as they are processed. This helps debug builds and shows progress in CI logs.

3. **Default profile**: Use the app's default profile for build-time judging. Users can customize their profile in the UI to re-judge opportunities live.

### 6. Static UI Shell (`ui/`)

**Responsibility**: Provide a browser-based interface for viewing, filtering, searching, and re-judging opportunities without a backend.

**File structure**:

```
ui/
  index.html       HTML shell with app mounting point
  app.js           Main application logic (fetch data, render UI, handle interactions)
  style.css        Kiroween-themed styles (spooky but readable)
```

**Core features**:

1. **Data loading**: Fetch `data/opportunities.json` on page load
2. **Deadline board view**: Render opportunities grouped by deadline bucket with collapsible sections
3. **Filters**: Toggle between recommend/maybe/excluded verdicts
4. **Search**: Filter by title, org, and summary text (case-insensitive substring match)
5. **Tag filter**: Multi-select tag checkboxes
6. **Detail drawer**: Slide-out panel showing full opportunity details and fired rules
7. **Profile editor**: Form for editing profile fields with live re-judging
8. **Theming**: CSS variables for app-specific colors defined in `app.config.js`

**Profile re-judging flow**:

1. User edits a profile field (e.g., changes region from "Seoul" to "Busan")
2. UI calls `judge(opportunity, rules, newProfile, today)` for every opportunity
3. UI updates verdicts, scores, and fired rules in memory
4. UI re-renders the board with new filters applied

**Design decisions**:

1. **Vanilla JavaScript**: No framework. Use ES modules, standard DOM APIs, and CSS for styling. This keeps the UI simple, fast, and free of build tooling.

2. **CSS variables for theming**: Apps provide color values in `app.config.js`. The UI injects them as CSS custom properties. This enables app-specific branding without editing CSS.

3. **Kiroween aesthetic**: Spooky but readable theme with dark backgrounds, orange accents, friendly ghost icons, and high contrast. See `style.css` for specifics.

4. **Local state only**: All data lives in memory. No localStorage, no cookies, no tracking. Profile edits are lost on page refresh (by design — users can re-enter their profile anytime).

5. **Responsive design**: Mobile-first layout with collapsible buckets and a slide-out detail drawer.

### 7. App Scaffolding (`new-app.js`)

**Responsibility**: Generate a new radar app from the grimoire template with one command.

**Usage**:

```bash
node grimoire/new-app.js my-radar
```

**Generated structure**:

```
app-my-radar/
  index.html          HTML entry point (loads grimoire/ui/app.js)
  app.config.js       App name, theme colors, profile field definitions
  rules.yaml          Empty rule file (developer fills this in)
  sources/
    example.js        Template source module with TODOs
  data/
    opportunities.json  Empty until first build
```

**Design decisions**:

1. **Copy UI, not symlink**: Copy `grimoire/ui/` files into the new app directory. This allows per-app customization of HTML and config without affecting other apps.

2. **Template source**: Include a commented source module showing the expected API (`export async function fetch() { ... }`).

3. **Minimal config**: Only require name, theme colors, and profile fields in `app.config.js`. Everything else has sensible defaults.

## Data Models

### Opportunity_Model

```javascript
{
  id: string,                 // Unique identifier (source-generated or derived)
  source: string,             // Source name (e.g., "bizinfo", "devpost")
  title: string,              // Opportunity title
  url: string,                // Link to full details
  org: string,                // Organizing entity
  tags: string[],             // Category tags (e.g., ["technology", "grant"])
  region: string | null,      // Geographic region (nullable)
  deadline: string | null,    // ISO YYYY-MM-DD in source's local zone (nullable)
  deadlineZone: string,       // IANA timezone name (e.g., "Asia/Seoul", "America/New_York")
  prize: string | null,       // Prize amount or description (nullable)
  amountText: string | null,  // Funding amount as text (nullable)
  summary: string,            // Brief description
  fetchedAt: string           // ISO 8601 timestamp when data was fetched
}
```

**Field notes**:

- **id**: Must be unique within a source. Sources often provide IDs; if not, derive from URL or title hash.
- **deadline**: Store as `YYYY-MM-DD` string for simplicity. The source is responsible for converting to the user's intended zone.
- **deadlineZone**: Required even if deadline is null. Default to source's primary zone (e.g., "Asia/Seoul" for Korean grants).
- **tags**: Lowercase, hyphenated (e.g., `["web-dev", "ai-ml"]`). Used for filtering and boost rules.
- **fetchedAt**: ISO 8601 string with timezone (e.g., `2026-10-31T12:00:00Z`). Used for cache invalidation and debugging.

### Rule

```javascript
{
  id: string,       // Unique rule identifier (kebab-case recommended)
  when: {
    field: string,  // Opportunity field to test
    op: string,     // Operator: contains, not_contains, equals, in, before_days, after_days, missing
    value: any      // Value to compare (may include ${profile.field} placeholders)
  },
  effect: string,   // One of: "exclude", "boost", "flag"
  weight: number,   // Integer score (only used for boost rules, ignored otherwise)
  reason: string    // Human-readable explanation shown in UI
}
```

### Verdict

```javascript
{
  verdict: string,     // One of: "recommend", "maybe", "excluded"
  score: number,       // Sum of boost rule weights
  fired: [             // All rules whose conditions matched
    {
      id: string,
      effect: string,
      weight: number,
      reason: string
    }
  ]
}
```

### Board

```javascript
{
  overdue: Opportunity_Model[],
  today: Opportunity_Model[],
  thisWeek: Opportunity_Model[],
  thisMonth: Opportunity_Model[],
  later: Opportunity_Model[],
  noDeadline: Opportunity_Model[]
}
```

## Data Flow

### Build-Time Data Flow

```
1. Sources fetch raw data
   ↓
2. Build script calls normalize(raw, defaults) for each opportunity
   ↓
3. Build script parses rules.yaml
   ↓
4. Build script calls judge(opportunity, rules, defaultProfile, today) for each opportunity
   ↓
5. Build script writes {opportunities: [...], generatedAt: "..."} to data/opportunities.json
```

### Runtime Data Flow (Browser)

```
1. UI fetches data/opportunities.json
   ↓
2. UI calls createBoard(opportunities, today) to organize by deadline
   ↓
3. UI renders board with filters and search
   ↓
4. User edits profile
   ↓
5. UI calls judge(opportunity, rules, newProfile, today) for every opportunity in memory
   ↓
6. UI re-renders board with updated verdicts and scores
```

## Browser-Node Sharing Strategy

**Goal**: Write core logic once and run it in both Node.js (for build scripts) and browsers (for live re-judging).

**Constraints**:
- Node.js has built-in modules (`fs`, `path`, `process`) that browsers lack
- Browsers have `fetch`, `DOM` APIs that Node.js lacks (though Node 20+ has `fetch`)
- ESM import syntax works in both environments

**Strategy**:

1. **Core modules are pure functions**: `grimoire/core/*.js` files export only pure functions with no side effects, no I/O, no platform-specific APIs.

2. **Platform-specific code lives outside core**:
   - Node-only code (file system, child processes): `scripts/`, `sources/`
   - Browser-only code (DOM, `fetch` to load data): `ui/app.js`

3. **ESM imports work identically**: Both Node and browsers support `import { judge } from './core/judge.js'` syntax. No conditional imports, no build step.

4. **Date handling**: Use `Date` constructor and `toISOString()`, which work identically in both environments. Avoid `Intl` for core logic (it's available but has subtle cross-platform quirks).

5. **Testing in Node**: Run tests with `node --test`. Core modules are tested in Node, but their pure-function design ensures they behave identically in browsers.

**Example import pattern**:

```javascript
// In scripts/build.js (Node only):
import { readFile } from 'fs/promises';  // Node built-in
import { normalize } from '../grimoire/core/model.js';  // Shared core

// In ui/app.js (Browser only):
import { judge } from '../grimoire/core/judge.js';  // Shared core
const data = await fetch('data/opportunities.json');  // Browser API
```

## Static UI Architecture

### Technology Choices

- **HTML5**: Semantic markup, no templating language
- **Vanilla JavaScript ES modules**: Zero framework, zero build step
- **CSS3**: Custom properties for theming, Grid and Flexbox for layout
- **No dependencies**: UI runs with zero npm packages at runtime

### UI Component Structure

The UI is organized as a single-page application with hand-written components:

```javascript
// ui/app.js structure (conceptual)

// 1. Data loading
async function loadData() {
  const response = await fetch('data/opportunities.json');
  return response.json();
}

// 2. Rendering
function renderBoard(board, filters, searchQuery) {
  // Render deadline buckets with opportunities
}

function renderDetailDrawer(opportunity) {
  // Render full opportunity details and fired rules
}

// 3. Event handling
function setupFilters() {
  // Wire up verdict filter buttons
}

function setupSearch() {
  // Wire up search input with debouncing
}

function setupProfileEditor() {
  // Wire up profile form with live re-judging
}

// 4. App initialization
async function main() {
  const data = await loadData();
  const board = createBoard(data.opportunities, today());
  renderBoard(board);
  setupFilters();
  setupSearch();
  setupProfileEditor();
}

main();
```

### CSS Theming with Custom Properties

Apps define theme colors in `app.config.js`:

```javascript
export const config = {
  name: "Hackathon Radar",
  theme: {
    primary: "#ff6b35",      // Orange for accents
    background: "#1a1a2e",   // Dark purple-black
    surface: "#16213e",      // Slightly lighter surface
    text: "#eaeaea",         // Light gray text
    textMuted: "#a0a0a0"     // Muted gray for secondary text
  },
  profile: {
    threshold: { type: "number", default: 2 },
    region: { type: "text", default: "" }
  }
};
```

The UI injects these as CSS custom properties:

```javascript
// In ui/app.js
import { config } from '../app.config.js';

function applyTheme() {
  const root = document.documentElement;
  root.style.setProperty('--color-primary', config.theme.primary);
  root.style.setProperty('--color-background', config.theme.background);
  // ... etc
}
```

CSS uses these variables:

```css
/* In ui/style.css */
body {
  background: var(--color-background);
  color: var(--color-text);
}

.button-primary {
  background: var(--color-primary);
  color: var(--color-background);
}
```

### Kiroween Styling

The Kiroween theme is spooky but readable:

- **Dark background** with subtle texture (optional: canvas noise or SVG pattern)
- **Orange/purple accent colors** for buttons and highlights
- **High contrast text** (light text on dark background, AAA compliance)
- **Friendly ghost icons** for empty states and loading
- **Smooth transitions** for hover states and drawer animations
- **Rounded corners and soft shadows** to balance the spookiness

**Typography**:
- Headers: Bold sans-serif (e.g., system font stack)
- Body: Regular sans-serif with 1.6 line height for readability
- Monospace: For IDs and dates

**Layout**:
- **Mobile-first**: Single-column layout with collapsible sections
- **Desktop**: Two-column layout (board + detail drawer side-by-side)
- **Responsive breakpoint**: 768px

## Build Pipeline Design

### Pipeline Steps

1. **Source discovery**: Read all `.js` files in `app-{name}/sources/` directory
2. **Fetch**: For each source, call `await source.fetch()` to get raw opportunities
3. **Normalize**: Transform each raw opportunity into `Opportunity_Model` with `normalize(raw, source.defaults)`
4. **Parse rules**: Read `app-{name}/rules.yaml` and parse into rule objects
5. **Judge**: Evaluate each opportunity with `judge(opportunity, rules, defaultProfile, today)`
6. **Bucket** (optional): Organize by deadline with `createBoard(opportunities, today)` for preview
7. **Write output**: Serialize to `app-{name}/data/opportunities.json` with `generatedAt` timestamp

### Error Handling

- **Source errors**: Log error with source name and stack trace, continue with other sources
- **Normalization errors**: Log raw opportunity that failed, continue with other opportunities
- **Rule parsing errors**: Log line numbers and error messages, fail build (rules must be valid)
- **Judgment errors**: Log opportunity ID, continue with other opportunities

### Logging

```
[build] Starting build for Hackathon Radar...
[build] Discovered 2 sources: devpost, github
[source:devpost] Fetching opportunities from devpost.com...
[source:devpost] Fetched 150 opportunities
[source:devpost] Normalized 150 opportunities
[source:github] Fetching opportunities from GitHub API...
[source:github] Error: Rate limit exceeded (retrying in 60s)
[source:github] Fetched 80 opportunities
[source:github] Normalized 80 opportunities
[build] Parsing rules from rules.yaml...
[build] Loaded 25 rules
[build] Judging 230 opportunities...
[build] Recommend: 45, Maybe: 120, Excluded: 65
[build] Writing data/opportunities.json...
[build] Build complete in 12.3s
```

### CI Integration

The build script is designed to run in CI (GitHub Actions, etc.):

```yaml
# .github/workflows/build.yml (example)
name: Build Opportunities
on:
  schedule:
    - cron: '0 0 * * *'  # Daily at midnight UTC
  workflow_dispatch:

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
      - uses: actions/setup-node@v3
        with:
          node-version: '20'
      - run: node app-hackathon-radar/scripts/build.js
      - run: git add app-hackathon-radar/data/opportunities.json
      - run: git commit -m "Update opportunities data" || true
      - run: git push
```

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system—essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

The following properties define the correctness guarantees for grimoire-core. Each property will be implemented as a property-based test using fast-check with minimum 100 iterations per test.

### Property 1: Normalizer output structure

*For any* raw opportunity object and defaults object, the normalizer SHALL produce an output with all required Opportunity_Model fields (id, source, title, url, org, tags array, region nullable, deadline nullable, deadlineZone string, prize nullable, amountText nullable, summary, fetchedAt) with correct types.

**Validates: Requirements 1.2**

### Property 2: Normalizer handles missing fields

*For any* raw opportunity object with randomly missing fields and any defaults object, the normalizer SHALL set missing fields to null after applying defaults, ensuring a complete Opportunity_Model.

**Validates: Requirements 1.3, 1.6**

### Property 3: Normalizer never throws

*For any* input (including malformed, null, undefined, or invalid types), the normalize function SHALL complete without throwing an error and return a valid Opportunity_Model.

**Validates: Requirements 1.4**

### Property 4: Normalizer idempotence

*For any* opportunity, normalizing an already-normalized opportunity SHALL produce an equivalent result: `normalize(normalize(x)) ≈ normalize(x)`.

**Validates: Requirements 1.5**

### Property 5: Rule parser extracts fields correctly

*For any* valid rule object with fields id, when, effect, weight, reason, the parser SHALL extract these fields correctly when round-tripped through YAML serialization and parsing.

**Validates: Requirements 2.2, 2.3**

### Property 6: Rule validation reports missing fields

*For any* rule object with randomly omitted required fields, the validator SHALL return an error message identifying the specific missing field.

**Validates: Requirements 2.7**

### Property 7: Rule validation reports invalid operators

*For any* rule with an operator not in the supported set (contains, not_contains, equals, in, before_days, after_days, missing), the validator SHALL return an error identifying the invalid operator.

**Validates: Requirements 2.8**

### Property 8: Rule validation reports invalid effects

*For any* rule with an effect not in the supported set (exclude, boost, flag), the validator SHALL return an error identifying the invalid effect.

**Validates: Requirements 2.9**

### Property 9: Rule printer produces valid YAML

*For any* list of valid rule objects, the printer SHALL produce YAML text that can be successfully parsed back into rule objects.

**Validates: Requirements 3.1**

### Property 10: Rule printer/parser round-trip equivalence

*For any* list of rule objects, printing to YAML and parsing back SHALL produce equivalent rule objects: `parse(print(rules)) ≈ rules`.

**Validates: Requirements 3.2**

### Property 11: Judge output structure

*For any* opportunity, rule list, profile, and today date, the judge function SHALL produce a verdict object with fields: verdict (string), score (integer), and fired (array).

**Validates: Requirements 4.2**

### Property 12: Judge placeholder substitution

*For any* rules containing `${profile.field}` placeholders and any profile object, the judge SHALL substitute placeholders with corresponding profile values before evaluating conditions.

**Validates: Requirements 4.3**

### Property 13: Exclude rule forces excluded verdict

*For any* opportunity, rule list, and profile where at least one exclude rule's condition matches, the judge SHALL set verdict to "excluded" regardless of score.

**Validates: Requirements 4.4**

### Property 14: Verdict is recommend when score meets threshold

*For any* opportunity, rule list, and profile where no exclude rules fire and score >= profile.threshold (or >= 2 if threshold not provided), the judge SHALL set verdict to "recommend".

**Validates: Requirements 4.5, 4.9**

### Property 15: Verdict is maybe when score below threshold

*For any* opportunity, rule list, and profile where no exclude rules fire and score < profile.threshold (or < 2 if threshold not provided), the judge SHALL set verdict to "maybe".

**Validates: Requirements 4.6, 4.9**

### Property 16: Score is sum of fired boost weights

*For any* opportunity, rule list, and profile, the judge SHALL compute score as the exact sum of weights from all fired rules with effect "boost".

**Validates: Requirements 4.7**

### Property 17: Fired array contains all matching rules

*For any* opportunity, rule list, and profile, the judge SHALL include in the fired array exactly those rules whose when conditions match the opportunity (no more, no less).

**Validates: Requirements 4.8**

### Property 18: Judge never throws

*For any* normalized opportunity, rule list, profile, and today date (including edge cases like empty lists, null profiles, invalid dates), the judge function SHALL complete without throwing an error.

**Validates: Requirements 4.10**

### Property 19: Judge is deterministic

*For any* opportunity, rule list, profile, and today date, calling judge multiple times with identical inputs SHALL produce identical verdicts, scores, and fired arrays.

**Validates: Requirements 4.11**

### Property 20: Judge score monotonicity with boost rules

*For any* opportunity, rule list, profile, and today date, adding a boost rule that fires SHALL never decrease the score (score may increase or stay the same).

**Validates: Requirements 4.12**

### Property 21: Board bucketing is a partition

*For any* list of opportunities and today date, the board SHALL place each opportunity in exactly one bucket (sum of all bucket sizes equals input size, no opportunity appears in multiple buckets).

**Validates: Requirements 5.9**

### Property 22: Board overdue bucket correctness

*For any* opportunity with deadline before today, the board SHALL place it in the overdue bucket.

**Validates: Requirements 5.3**

### Property 23: Board today bucket correctness

*For any* opportunity with deadline equal to today, the board SHALL place it in the today bucket.

**Validates: Requirements 5.4**

### Property 24: Board this-week bucket correctness

*For any* opportunity with deadline 1-7 days from today (exclusive of today), the board SHALL place it in the this-week bucket.

**Validates: Requirements 5.5**

### Property 25: Board this-month bucket correctness

*For any* opportunity with deadline 8-30 days from today, the board SHALL place it in the this-month bucket.

**Validates: Requirements 5.6**

### Property 26: Board later bucket correctness

*For any* opportunity with deadline more than 30 days from today, the board SHALL place it in the later bucket.

**Validates: Requirements 5.7**

### Property 27: Board no-deadline bucket correctness

*For any* opportunity with null deadline, the board SHALL place it in the no-deadline bucket.

**Validates: Requirements 5.8**

### Property 28: Board sorting within deadline buckets

*For any* opportunities in a bucket with deadlines (overdue, today, this-week, this-month, later), the board SHALL sort them by deadline ascending, then by score descending for opportunities with equal deadlines.

**Validates: Requirements 5.10**

### Property 29: Board sorting within no-deadline bucket

*For any* opportunities in the no-deadline bucket, the board SHALL sort them by score descending only.

**Validates: Requirements 5.11**



## Error Handling

grimoire-core follows a **fail-safe, never-throw** philosophy for core modules and **fail-fast** for build scripts and app scaffolding.

### Core Modules (model.js, judge.js, rules.js, board.js)

**Strategy**: Defensive programming with graceful degradation

1. **Never throw from pure functions**: `normalize()`, `judge()`, `createBoard()` handle invalid inputs by returning valid outputs with safe defaults
   - Missing fields → null
   - Invalid types → coerced or null
   - Malformed data → best-effort parsing with fallbacks

2. **Validation in parser/validator**: `parseRules()` and `validateRules()` return error arrays instead of throwing
   - Parse errors include line numbers
   - Validation errors include rule IDs and field names
   - Multiple errors collected and returned together

3. **Explicit error returns**: Functions that can fail return `{data, errors}` objects:
   ```javascript
   const {rules, errors} = parseRules(yamlText);
   if (errors.length > 0) {
     // Handle errors
   }
   ```

4. **Type coercion**: When a value has the wrong type, attempt coercion:
   - String to number: `parseInt()` / `parseFloat()` with fallback to 0
   - String to date: `new Date()` with fallback to null
   - Non-array to array: wrap in array `[value]`

5. **Null propagation**: Null/undefined values propagate through functions safely:
   - `judge(null, rules, profile, today)` → valid verdict with score 0
   - `createBoard(null, today)` → board with all empty buckets

**Example**: Normalizer error handling

```javascript
export function normalize(raw, defaults) {
  const safe = {
    id: raw?.id || defaults?.id || generateId(),
    source: raw?.source || defaults?.source || 'unknown',
    title: raw?.title || defaults?.title || '(no title)',
    // ... etc, every field gets a safe default
  };
  
  // Deadline parsing with try-catch
  try {
    safe.deadline = parseDate(raw.deadline);
  } catch {
    safe.deadline = null;
  }
  
  return safe;
}
```

### Build Scripts (scripts/build.js, new-app.js)

**Strategy**: Fail-fast with informative errors and partial success

1. **Source-level isolation**: If one source fails, log the error and continue with other sources
   ```javascript
   for (const source of sources) {
     try {
       const opportunities = await source.fetch();
       // ... process opportunities
     } catch (error) {
       console.error(`[source:${source.name}] Error: ${error.message}`);
       console.error(error.stack);
       // Continue with next source
     }
   }
   ```

2. **Rule parsing failure is fatal**: If `rules.yaml` is invalid, fail the build immediately
   - Invalid rules → build fails (do not publish broken data)
   - Errors printed with line numbers for quick fixes

3. **Network retries**: Sources should implement retry logic for transient failures
   - Exponential backoff for rate limits
   - Maximum 3 retries per request
   - Log retry attempts

4. **Validation at build time**: Check data quality before writing JSON
   - Warn if no opportunities fetched
   - Warn if all opportunities are excluded
   - Fail if output file cannot be written

5. **Exit codes**:
   - 0: Success (opportunities written)
   - 1: Partial success (some sources failed but data was written)
   - 2: Fatal error (rule parsing failed, cannot write output)

### UI Error Handling (ui/app.js)

**Strategy**: User-friendly error messages and graceful degradation

1. **Network failures**: Show retry button and error message
   - `fetch()` errors → "Could not load data. Retry?"
   - JSON parse errors → "Data file is corrupted. Contact admin."

2. **Missing data**: Render empty state with helpful message
   - No opportunities → "No opportunities found. Check back later."
   - No results after filtering → "No matches. Try adjusting filters."

3. **Profile validation**: Validate profile fields before re-judging
   - Invalid threshold → reset to default (2)
   - Invalid dates → show inline error, do not re-judge

4. **Browser compatibility**: Detect missing APIs and show upgrade message
   - Check for `fetch`, `Promise`, `Array.from` on page load
   - If missing → "Please use a modern browser (Chrome, Firefox, Safari, Edge)"

## Testing Strategy

grimoire-core uses a **dual testing approach**: property-based tests for universal correctness guarantees and example-based unit tests for specific scenarios and edge cases.

### Property-Based Testing with fast-check

**Coverage**: All core modules (`model.js`, `judge.js`, `rules.js`, `board.js`)

**Configuration**:
- **Library**: [fast-check](https://github.com/dubzzz/fast-check) (Content rephrased for compliance with licensing restrictions)
- **Runner**: Node.js built-in test runner (`node --test`)
- **Iterations**: Minimum 100 per property test (overridable with `fc.assert(property, {numRuns: 1000})`)
- **Shrinking**: Enabled by default (fast-check automatically finds minimal failing examples)

**Property test structure**:

```javascript
// In grimoire/core/model.test.js
import fc from 'fast-check';
import { test } from 'node:test';
import { normalize } from './model.js';

test('Property 3: Normalizer never throws', () => {
  // Feature: grimoire-core, Property 3: Normalizer never throws
  fc.assert(
    fc.property(
      fc.anything(),  // Generate completely random input
      fc.anything(),  // Generate random defaults
      (raw, defaults) => {
        // This should never throw
        const result = normalize(raw, defaults);
        
        // Result should be a valid Opportunity_Model
        assert(typeof result.id === 'string');
        assert(typeof result.source === 'string');
        // ... verify all required fields exist
      }
    ),
    { numRuns: 100 }
  );
});
```

**Custom arbitraries** (generators for domain-specific types):

```javascript
// In grimoire/core/test-utils.js
import fc from 'fast-check';

export const arbOpportunity = fc.record({
  id: fc.string(),
  source: fc.string(),
  title: fc.string(),
  url: fc.webUrl(),
  org: fc.string(),
  tags: fc.array(fc.string()),
  region: fc.option(fc.string()),
  deadline: fc.option(fc.date().map(d => d.toISOString().split('T')[0])),
  deadlineZone: fc.constant('UTC').or(fc.constant('Asia/Seoul')),
  prize: fc.option(fc.string()),
  amountText: fc.option(fc.string()),
  summary: fc.string(),
  fetchedAt: fc.date().map(d => d.toISOString())
});

export const arbRule = fc.record({
  id: fc.string(),
  when: fc.record({
    field: fc.constantFrom('tags', 'region', 'deadline'),
    op: fc.constantFrom('contains', 'equals', 'missing', 'before_days'),
    value: fc.anything()
  }),
  effect: fc.constantFrom('exclude', 'boost', 'flag'),
  weight: fc.integer({min: 0, max: 10}),
  reason: fc.string()
});
```

**Test organization**:

```
grimoire/core/
  model.js          → model.test.js (5 property tests + 3 unit tests)
  judge.js          → judge.test.js (10 property tests + 5 unit tests)
  rules.js          → rules.test.js (5 property tests + 4 unit tests)
  board.js          → board.test.js (9 property tests + 2 unit tests)
  test-utils.js     → Shared arbitraries and test helpers
```

### Example-Based Unit Testing

**Coverage**: Specific scenarios, edge cases, and integration points

**Examples of unit tests**:

1. **API signatures**: Verify functions accept expected parameters
   ```javascript
   test('normalize accepts raw and defaults', () => {
     const result = normalize({title: 'Test'}, {source: 'test'});
     assert(result !== null);
   });
   ```

2. **Specific examples**: Document expected behavior for known inputs
   ```javascript
   test('judge excludes opportunities with passed deadlines', () => {
     const opp = {/* ... */, deadline: '2026-01-01'};
     const rules = [{id: 'past', when: {field: 'deadline', op: 'before_days', value: 0}, effect: 'exclude', reason: 'Past'}];
     const result = judge(opp, rules, {}, '2026-10-31');
     assert.equal(result.verdict, 'excluded');
   });
   ```

3. **Edge cases**: Boundary conditions and special values
   ```javascript
   test('board handles empty opportunity list', () => {
     const board = createBoard([], '2026-10-31');
     assert.equal(board.overdue.length, 0);
     assert.equal(board.today.length, 0);
     // ... all buckets empty
   });
   ```

4. **Integration tests**: Multiple modules working together
   ```javascript
   test('normalize + judge pipeline', () => {
     const raw = {title: 'Grant', tags: ['tech']};
     const opp = normalize(raw, {source: 'test'});
     const rules = parseRules('- id: boost\n  when: {field: tags, op: contains, value: tech}\n  effect: boost\n  weight: 3').rules;
     const verdict = judge(opp, rules, {}, '2026-10-31');
     assert.equal(verdict.score, 3);
   });
   ```

### Testing Fast-Check Properties

Each property from the Correctness Properties section above will be implemented as a fast-check test tagged with:

```javascript
// Feature: grimoire-core, Property N: <property title>
```

This tag allows traceability from requirements → design properties → test code.

### Browser Compatibility Testing

**Strategy**: Run the same test suite in Node.js and in a browser

1. **Node.js tests**: `node --test` for all core modules (primary test environment)

2. **Browser tests**: Optional HTML test harness that imports tests and runs them in a real browser
   - Loads `model.test.js`, `judge.test.js`, etc. as ES modules
   - Uses fast-check in the browser (it's ESM-compatible)
   - Displays test results in a simple HTML page

3. **CI check**: Run browser tests in headless Chrome (Puppeteer or Playwright)

### Test Commands

```bash
# Run all tests
npm test

# Run tests with coverage
npm test -- --coverage

# Run specific test file
npm test -- grimoire/core/judge.test.js

# Run with more property test iterations
NUM_RUNS=1000 npm test
```

### Test File Example

```javascript
// grimoire/core/judge.test.js
import fc from 'fast-check';
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { judge } from './judge.js';
import { arbOpportunity, arbRule } from './test-utils.js';

test('Property 18: Judge never throws', () => {
  // Feature: grimoire-core, Property 18: Judge never throws
  fc.assert(
    fc.property(
      arbOpportunity,
      fc.array(arbRule),
      fc.anything(),  // Random profile (including malformed)
      fc.date().map(d => d.toISOString().split('T')[0]),
      (opportunity, rules, profile, today) => {
        // Should never throw
        const verdict = judge(opportunity, rules, profile, today);
        
        // Should return valid verdict structure
        assert(['recommend', 'maybe', 'excluded'].includes(verdict.verdict));
        assert(typeof verdict.score === 'number');
        assert(Array.isArray(verdict.fired));
      }
    ),
    { numRuns: 100 }
  );
});

test('Property 19: Judge is deterministic', () => {
  // Feature: grimoire-core, Property 19: Judge is deterministic
  fc.assert(
    fc.property(
      arbOpportunity,
      fc.array(arbRule),
      fc.record({ threshold: fc.integer({min: 0, max: 10}) }),
      fc.date().map(d => d.toISOString().split('T')[0]),
      (opportunity, rules, profile, today) => {
        const result1 = judge(opportunity, rules, profile, today);
        const result2 = judge(opportunity, rules, profile, today);
        
        // Both calls should produce identical results
        assert.deepEqual(result1, result2);
      }
    ),
    { numRuns: 100 }
  );
});

test('Example: Exclude rule forces excluded verdict', () => {
  const opportunity = {
    id: '1',
    source: 'test',
    title: 'Old Grant',
    deadline: '2026-01-01',
    tags: [],
    // ... other fields
  };
  
  const rules = [
    {
      id: 'exclude-past',
      when: { field: 'deadline', op: 'before_days', value: 0 },
      effect: 'exclude',
      weight: 0,
      reason: 'Deadline has passed'
    },
    {
      id: 'boost-always',
      when: { field: 'title', op: 'contains', value: '' },
      effect: 'boost',
      weight: 10,
      reason: 'Always fires'
    }
  ];
  
  const verdict = judge(opportunity, rules, { threshold: 2 }, '2026-10-31');
  
  // Even though boost rule fires with weight 10, exclude trumps all
  assert.equal(verdict.verdict, 'excluded');
  assert.equal(verdict.score, 10);  // Score still computed
  assert.equal(verdict.fired.length, 2);  // Both rules fired
});
```

### Integration and E2E Testing

**Build script integration tests**:
- Mock source modules with controlled output
- Verify complete pipeline: fetch → normalize → judge → write
- Test error handling (source failure, rule parsing error)

**UI integration tests** (optional, manual):
- Load UI in browser with sample data
- Verify filters, search, and profile editing work
- Test on mobile viewport

**E2E smoke test** (manual or CI):
1. Scaffold a new app: `node grimoire/new-app.js test-radar`
2. Add a simple source that returns 1 opportunity
3. Add 1 rule to rules.yaml
4. Run build: `node app-test-radar/scripts/build.js`
5. Verify `data/opportunities.json` exists and contains 1 opportunity with verdict
6. Open `app-test-radar/index.html` in browser
7. Verify opportunity renders on board

### Performance Testing

**Property test performance**:
- Each property test with 100 runs should complete in < 1 second
- Full test suite should complete in < 10 seconds

**Build script performance**:
- Normalize 1000 opportunities: < 100ms
- Judge 1000 opportunities with 50 rules: < 500ms
- Full build (fetch + normalize + judge + write): target < 30 seconds

**UI performance**:
- Render 500 opportunities: < 500ms (initial render)
- Re-judge 500 opportunities: < 200ms (profile edit)
- Filter/search response: < 50ms (interactive)

### Mutation Testing (Future Enhancement)

Consider adding mutation testing with [Stryker](https://stryker-mutator.io/) to verify test quality:
- Mutate code (flip operators, change constants, remove conditions)
- Verify that tests fail when code is mutated
- Target > 80% mutation score for core modules

---

## Implementation Notes

### Module Development Order

Recommended order for implementing modules (bottom-up dependency order):

1. **model.js** (no dependencies)
   - Implement `normalize()`
   - Write property tests for idempotence, never-throw, field handling
   - Write unit tests for specific edge cases

2. **rules.js** (no dependencies)
   - Implement simple YAML parser (list of objects only)
   - Implement `parseRules()`, `printRules()`, `validateRules()`
   - Write property tests for round-trip, validation errors
   - Write unit tests for specific YAML examples

3. **judge.js** (depends on rules.js)
   - Implement condition evaluation for each operator
   - Implement placeholder substitution
   - Implement verdict logic
   - Write property tests for determinism, monotonicity, never-throw
   - Write unit tests for specific judgment scenarios

4. **board.js** (no dependencies)
   - Implement bucketing logic
   - Implement sorting within buckets
   - Write property tests for partition, bucketing correctness
   - Write unit tests for specific date ranges

5. **build.js** (depends on model, judge, rules)
   - Implement source discovery and execution
   - Implement pipeline orchestration
   - Write integration tests with mock sources

6. **UI** (depends on judge, board)
   - Implement data loading
   - Implement board rendering
   - Implement filters, search, profile editor
   - Manual testing in browser

7. **new-app.js** (no dependencies)
   - Implement directory creation and file copying
   - Write integration test that scaffolds and verifies structure

### File Structure

```
grimoire/
  core/
    model.js              Normalizer implementation
    model.test.js         Property + unit tests
    judge.js              Rule engine implementation
    judge.test.js         Property + unit tests
    rules.js              Parser/printer/validator
    rules.test.js         Property + unit tests
    board.js              Deadline board
    board.test.js         Property + unit tests
    test-utils.js         Shared test helpers and arbitraries
  ui/
    index.html            HTML shell
    app.js                UI implementation
    style.css             Kiroween styles
  scripts/
    build.js              Build orchestration
    build.test.js         Integration tests
  new-app.js              App scaffolding script
  package.json            Dependencies (fast-check dev only)

app-grant-hunter/         (Example app 1)
  index.html
  app.config.js
  rules.yaml
  sources/
    bizinfo.js
  data/
    opportunities.json

app-hackathon-radar/      (Example app 2)
  index.html
  app.config.js
  rules.yaml
  sources/
    devpost.js
  data/
    opportunities.json
```

### Dependencies

**Runtime dependencies**: None (zero)

**Dev dependencies**:
```json
{
  "devDependencies": {
    "fast-check": "^3.0.0"
  }
}
```

**Node.js version**: 20+ (required for `node --test` and native `fetch`)

**Browser targets**: Evergreen browsers (Chrome, Firefox, Safari, Edge latest)

---

This design document provides a complete specification for implementing grimoire-core. The architecture emphasizes simplicity, correctness, and portability. The property-based testing strategy ensures that core modules handle all inputs correctly, while the browser-Node sharing design enables both pre-judging at build time and live re-judging in the UI without code duplication.
