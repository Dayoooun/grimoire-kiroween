# Requirements Document

## Introduction

grimoire-core is the reusable skeleton template for building "opportunity radar" applications. These applications pull public lists of opportunities (grants, hackathons, calls for proposals), normalize them into a consistent data shape, judge each opportunity against a reader's profile using human-readable rules, and display them on a deadline-organized board. The core provides the shared data model, rule engine, board logic, and UI shell that multiple radar apps can build upon.

## Glossary

- **Opportunity**: A single item from a data source representing a grant, hackathon, call for proposals, or similar time-sensitive offering
- **Opportunity_Model**: The normalized data structure that all opportunities are transformed into
- **Normalizer**: The function that transforms raw source data into the Opportunity_Model
- **Rule**: A declarative condition with an effect and reason, written in YAML
- **Rule_Engine**: The judge function that evaluates rules against an opportunity and profile
- **Profile**: User-provided values that customize rule evaluation (e.g., business type, location, interests)
- **Verdict**: The judgment result for an opportunity: "recommend", "maybe", or "excluded"
- **Score**: Numeric value computed by summing weights of fired boost rules
- **Board**: Deadline-organized view that buckets opportunities by time remaining
- **UI_Shell**: The static browser-based interface for viewing and filtering opportunities
- **Build_Script**: The Node.js script that fetches, normalizes, judges, and writes the data file
- **App_Scaffold**: The new-app.js script that generates a new radar app from the template

## Requirements

### Requirement 1: Opportunity Normalization

**User Story:** As a radar app developer, I want a standard opportunity shape, so that I can write sources for different data providers without changing downstream code.

#### Acceptance Criteria

1. THE Normalizer SHALL accept a raw opportunity object and source defaults object as input
2. THE Normalizer SHALL keep tag spelling as given by the source (trimmed, de-duplicated, never lower-cased, so non-Latin tags survive) and SHALL produce an Opportunity_Model object with fields: id, source, title, url, org, tags (array), region (nullable), deadline (nullable ISO YYYY-MM-DD string), deadlineZone (string), prize (nullable), amountText (nullable), summary, fetchedAt (ISO timestamp)
3. WHEN a field is missing from the raw input, THE Normalizer SHALL set that field to null in the Opportunity_Model
4. THE Normalizer SHALL never throw an error for any input
5. WHEN the Normalizer is called twice on the same normalized opportunity, THE Normalizer SHALL produce an equivalent result (idempotence property)
6. THE Normalizer SHALL apply source defaults for fields missing in the raw input before setting null

### Requirement 2: Rule File Format

**User Story:** As a radar app developer, I want to write rules in a readable format, so that non-programmers can understand and modify them.

#### Acceptance Criteria

1. THE Rule_Parser SHALL parse a YAML file containing a list of rule objects
2. THE Rule_Parser SHALL recognize rule objects with fields: id (string), when (object), effect (string), weight (integer), reason (string)
3. THE Rule_Parser SHALL recognize when objects with fields: field (string), op (string), value (any)
4. THE Rule_Parser SHALL support operators: contains, not_contains, equals, in, before_days, after_days, missing (contains and not_contains compare case-insensitively; equals and in are exact)
5. THE Rule_Parser SHALL support effects: exclude, boost, flag
6. WHEN the YAML contains a syntax error, THE Rule_Parser SHALL return an error with the line number
7. WHEN a rule is missing a required field, THE Rule_Validator SHALL return an error identifying the rule and missing field
8. WHEN a rule references an unknown operator, THE Rule_Validator SHALL return an error identifying the rule and invalid operator
9. WHEN a rule specifies an unknown effect, THE Rule_Validator SHALL return an error identifying the rule and invalid effect

### Requirement 3: Rule Pretty Printer

**User Story:** As a radar app developer, I want to generate valid YAML from rule objects, so that I can programmatically create or modify rule files.

#### Acceptance Criteria

1. THE Rule_Printer SHALL accept a list of rule objects and produce valid YAML text
2. WHEN the Rule_Printer output is parsed by the Rule_Parser, THE Rule_Parser SHALL produce equivalent rule objects (round-trip property)

### Requirement 4: Rule Engine Judgment

**User Story:** As an opportunity radar user, I want opportunities judged against my profile, so that I see only relevant items.

#### Acceptance Criteria

1. THE Rule_Engine SHALL accept an opportunity, rule list, profile object, and today's date as input
2. THE Rule_Engine SHALL produce a verdict object with fields: verdict (string), score (integer), fired (array of objects)
3. THE Rule_Engine SHALL substitute ${profile.field} placeholders in rule values and in the reason text of fired rules with the corresponding profile field value
4. WHEN any fired rule has effect "exclude", THE Rule_Engine SHALL set verdict to "excluded"
5. WHEN no exclude rules fire and score is greater than or equal to profile.threshold, THE Rule_Engine SHALL set verdict to "recommend"
6. WHEN no exclude rules fire and score is less than profile.threshold, THE Rule_Engine SHALL set verdict to "maybe"
7. THE Rule_Engine SHALL compute score as the sum of weights from all fired rules with effect "boost"
8. THE Rule_Engine SHALL include in the fired array all rules whose when condition matches the opportunity
9. WHEN profile.threshold is not provided, THE Rule_Engine SHALL use a default threshold of 2
10. THE Rule_Engine SHALL never throw an error for any normalized opportunity
11. THE Rule_Engine SHALL produce the same verdict for the same inputs (deterministic property)
12. WHEN a boost rule is added to the rule list, THE Rule_Engine SHALL never produce a lower score than without that rule (monotonicity property)

### Requirement 5: Deadline Board Bucketing

**User Story:** As an opportunity radar user, I want opportunities organized by deadline, so that I can focus on urgent items.

#### Acceptance Criteria

1. THE Board SHALL accept a list of opportunities and today's date as input
2. THE Board SHALL produce buckets named: overdue, today, this-week, this-month, later, no-deadline
3. THE Board SHALL place opportunities with deadline before today in the overdue bucket
4. THE Board SHALL place opportunities with deadline equal to today in the today bucket
5. THE Board SHALL place opportunities with deadline within 7 days of today in the this-week bucket
6. THE Board SHALL place opportunities with deadline within 30 days of today in the this-month bucket
7. THE Board SHALL place opportunities with deadline more than 30 days from today in the later bucket
8. THE Board SHALL place opportunities with null deadline in the no-deadline bucket
9. THE Board SHALL place each opportunity in exactly one bucket (partition property)
10. WITHIN each bucket, THE Board SHALL sort opportunities by deadline ascending then by score descending
11. WITHIN the no-deadline bucket, THE Board SHALL sort opportunities by score descending

### Requirement 6: Static UI Shell

**User Story:** As an opportunity radar user, I want to view and filter opportunities in my browser, so that I can find relevant items quickly.

#### Acceptance Criteria

1. THE UI_Shell SHALL display a list of opportunities from the data/opportunities.json file
2. THE UI_Shell SHALL provide filters for verdict values: recommend, maybe, excluded
3. THE UI_Shell SHALL provide a search input that filters opportunities by title, org, and summary text
4. THE UI_Shell SHALL provide a tag filter that filters opportunities by selected tags
5. WHEN an opportunity is clicked, THE UI_Shell SHALL display a detail drawer showing the opportunity's fired rules
6. THE UI_Shell SHALL provide a deadline board view that shows opportunities grouped by deadline bucket
7. THE UI_Shell SHALL provide a profile editor that accepts user input for profile fields
8. WHEN the profile is edited, THE UI_Shell SHALL re-judge all opportunities in the browser using the Rule_Engine
9. THE UI_Shell SHALL apply theme colors from app.config.js using CSS variables
10. THE UI_Shell SHALL use Kiroween styling (spooky but readable aesthetic)

### Requirement 7: Build Script

**User Story:** As a radar app developer, I want to fetch and process all opportunities with one command, so that I can publish updated data.

#### Acceptance Criteria

1. THE Build_Script SHALL execute all source modules found in the app's sources/ directory
2. THE Build_Script SHALL pass each raw opportunity from each source through the Normalizer
3. THE Build_Script SHALL judge each normalized opportunity using the Rule_Engine with the app's default profile
4. THE Build_Script SHALL write all judged opportunities to data/opportunities.json
5. THE Build_Script SHALL include a generatedAt timestamp in the output file
6. THE Build_Script SHALL log progress for each source being fetched
7. WHEN a source module throws an error, THE Build_Script SHALL log the error and continue with remaining sources

### Requirement 8: New App Scaffolding

**User Story:** As a radar app developer, I want to create a new app from the template, so that I can start building a new radar quickly.

#### Acceptance Criteria

1. THE App_Scaffold SHALL accept a new app name as input
2. THE App_Scaffold SHALL create a new directory named app-{name}
3. THE App_Scaffold SHALL copy the grimoire/ui/ files to the new app directory
4. THE App_Scaffold SHALL create an app.config.js file with placeholder values
5. THE App_Scaffold SHALL create an empty rules.yaml file
6. THE App_Scaffold SHALL create a sources/ directory with a template source module
7. THE App_Scaffold SHALL create a data/ directory
8. THE App_Scaffold SHALL create an index.html file that loads the UI_Shell

### Requirement 9: Browser-Node Code Sharing

**User Story:** As a radar app developer, I want the Rule_Engine to run in both Node and browsers, so that I can pre-judge opportunities at build time and re-judge them live when users edit their profile.

#### Acceptance Criteria

1. THE Rule_Engine SHALL not import any Node.js built-in modules
2. THE Rule_Engine SHALL execute successfully in Node.js 20+
3. THE Rule_Engine SHALL execute successfully in evergreen browsers
4. THE Normalizer SHALL not import any Node.js built-in modules
5. THE Normalizer SHALL execute successfully in Node.js 20+
6. THE Normalizer SHALL execute successfully in evergreen browsers

### Requirement 10: Property-Based Testing

**User Story:** As a radar app developer, I want high-confidence tests, so that I can trust the core logic.

#### Acceptance Criteria

1. THE core/model.js module SHALL have unit tests
2. THE core/model.js module SHALL have at least one property-based test using fast-check
3. THE core/judge.js module SHALL have unit tests
4. THE core/judge.js module SHALL have at least one property-based test using fast-check
5. THE core/rules.js module SHALL have unit tests
6. THE core/rules.js module SHALL have at least one property-based test using fast-check
7. THE core/board.js module SHALL have unit tests
8. THE core/board.js module SHALL have at least one property-based test using fast-check
9. THE test suite SHALL execute with the command: node --test
