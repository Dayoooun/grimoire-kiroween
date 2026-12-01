// Test utilities for grimoire-core
// Shared arbitraries and helpers for property-based testing with fast-check

import fc from 'fast-check';

/**
 * Arbitrary for generating valid opportunity objects
 * @returns {import('fast-check').Arbitrary} Arbitrary Opportunity_Model
 */
export const arbOpportunity = fc.record({
  id: fc.string().filter(s => s.length > 0), // Ensure non-empty ID
  source: fc.string(),
  title: fc.string(),
  url: fc.webUrl(),
  org: fc.string(),
  tags: fc.array(fc.string()),
  region: fc.option(fc.string()),
  deadline: fc.option(fc.date().map(d => d.toISOString().split('T')[0])),
  deadlineZone: fc.oneof(fc.constant('UTC'), fc.constant('Asia/Seoul'), fc.constant('America/New_York')),
  prize: fc.option(fc.string()),
  amountText: fc.option(fc.string()),
  summary: fc.string(),
  fetchedAt: fc.date().map(d => d.toISOString())
});

/**
 * Arbitrary for generating rule objects
 * @returns {import('fast-check').Arbitrary} Arbitrary Rule
 */
export const arbRule = fc.record({
  id: fc.string(),
  when: fc.record({
    field: fc.oneof(
      fc.constant('tags'),
      fc.constant('region'),
      fc.constant('deadline'),
      fc.constant('source'),
      fc.constant('title')
    ),
    op: fc.oneof(
      fc.constant('contains'),
      fc.constant('not_contains'),
      fc.constant('equals'),
      fc.constant('in'),
      fc.constant('before_days'),
      fc.constant('after_days'),
      fc.constant('missing')
    ),
    value: fc.oneof(
      fc.string(),
      fc.integer(),
      fc.array(fc.string())
    )
  }),
  effect: fc.oneof(
    fc.constant('exclude'),
    fc.constant('boost'),
    fc.constant('flag')
  ),
  weight: fc.integer({min: 0, max: 10}),
  reason: fc.string()
});

/**
 * Generate a minimal valid opportunity for unit tests
 * @param {Partial<import('./model.js').Opportunity_Model>} overrides
 * @returns {import('./model.js').Opportunity_Model}
 */
export const minimalOpportunity = (overrides = {}) => ({
  id: 'test-123',
  source: 'test-source',
  title: 'Test Opportunity',
  url: 'https://example.com/test',
  org: 'Test Organization',
  tags: ['test'],
  region: null,
  deadline: null,
  deadlineZone: 'UTC',
  prize: null,
  amountText: null,
  summary: 'Test summary',
  fetchedAt: new Date().toISOString(),
  ...overrides
});

/**
 * Generate a minimal valid rule for unit tests
 * @param {Partial<import('./rules.js').Rule>} overrides
 * @returns {import('./rules.js').Rule}
 */
export const minimalRule = (overrides = {}) => ({
  id: 'test-rule',
  when: {
    field: 'tags',
    op: 'contains',
    value: 'test'
  },
  effect: 'boost',
  weight: 1,
  reason: 'Test rule',
  ...overrides
});

/**
 * Assert that two values are deeply equal with helpful message
 * @param {any} actual
 * @param {any} expected
 * @param {string} message
 */
export const assertDeepEqual = (actual, expected, message = '') => {
  const actualJson = JSON.stringify(actual, Object.keys(actual).sort());
  const expectedJson = JSON.stringify(expected, Object.keys(expected).sort());
  if (actualJson !== expectedJson) {
    throw new Error(
      `${message}\nExpected: ${expectedJson}\nActual:   ${actualJson}`
    );
  }
};
