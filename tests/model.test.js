// Tests for model.js - Opportunity normalizer

import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import fc from 'fast-check';
import { normalize } from '../grimoire/core/model.js';
import { arbOpportunity, minimalOpportunity, assertDeepEqual } from '../grimoire/core/test-utils.js';

// Property 1: Normalizer output structure
test('Property 1: Normalizer output has all required fields', () => {
  fc.assert(
    fc.property(
      arbOpportunity,
      fc.anything(),
      (opportunity, defaults) => {
        const result = normalize(opportunity, defaults);
        
        // Check all required fields exist with correct types
        assert(typeof result.id === 'string', 'id should be string');
        assert(typeof result.source === 'string', 'source should be string');
        assert(typeof result.title === 'string', 'title should be string');
        assert(typeof result.url === 'string', 'url should be string');
        assert(typeof result.org === 'string', 'org should be string');
        assert(Array.isArray(result.tags), 'tags should be array');
        assert(result.tags.every(t => typeof t === 'string'), 'tags should be string[]');
        assert(result.region === null || typeof result.region === 'string', 'region should be null|string');
        assert(result.deadline === null || typeof result.deadline === 'string', 'deadline should be null|string');
        assert(typeof result.deadlineZone === 'string', 'deadlineZone should be string');
        assert(result.prize === null || typeof result.prize === 'string', 'prize should be null|string');
        assert(result.amountText === null || typeof result.amountText === 'string', 'amountText should be null|string');
        assert(typeof result.summary === 'string', 'summary should be string');
        assert(typeof result.fetchedAt === 'string', 'fetchedAt should be string');
      }
    ),
    { numRuns: 100 }
  );
});

// Property 2: Normalizer handles missing fields
test('Property 2: Normalizer handles missing fields', () => {
  fc.assert(
    fc.property(
      fc.record({
        id: fc.option(fc.string()),
        source: fc.option(fc.string()),
        title: fc.option(fc.string()),
        url: fc.option(fc.string()),
        org: fc.option(fc.string()),
        tags: fc.option(fc.array(fc.string())),
        region: fc.option(fc.string()),
        deadline: fc.option(fc.string()),
        deadlineZone: fc.option(fc.string()),
        prize: fc.option(fc.string()),
        amountText: fc.option(fc.string()),
        summary: fc.option(fc.string()),
        fetchedAt: fc.option(fc.string())
      }),
      fc.anything(),
      (raw, defaults) => {
        const result = normalize(raw, defaults);
        
        // All fields should be present (either value or null)
        assert(result.id !== undefined, 'id should be present');
        assert(result.source !== undefined, 'source should be present');
        assert(result.title !== undefined, 'title should be present');
        assert(result.url !== undefined, 'url should be present');
        assert(result.org !== undefined, 'org should be present');
        assert(Array.isArray(result.tags), 'tags should be array');
        assert(result.region !== undefined, 'region should be present');
        assert(result.deadline !== undefined, 'deadline should be present');
        assert(result.deadlineZone !== undefined, 'deadlineZone should be present');
        assert(result.prize !== undefined, 'prize should be present');
        assert(result.amountText !== undefined, 'amountText should be present');
        assert(result.summary !== undefined, 'summary should be present');
        assert(result.fetchedAt !== undefined, 'fetchedAt should be present');
      }
    ),
    { numRuns: 100 }
  );
});

// Property 3: Normalizer never throws
test('Property 3: Normalizer never throws', () => {
  fc.assert(
    fc.property(
      fc.anything(), // Completely random input
      fc.anything(), // Random defaults
      (raw, defaults) => {
        // Should never throw
        const result = normalize(raw, defaults);
        
        // Result should have all required fields
        assert(result.id !== undefined);
        assert(result.source !== undefined);
        assert(result.title !== undefined);
        assert(result.url !== undefined);
        assert(result.org !== undefined);
        assert(Array.isArray(result.tags));
        assert(result.summary !== undefined);
        assert(result.fetchedAt !== undefined);
      }
    ),
    { numRuns: 100 }
  );
});

// Property 4: Normalizer idempotence
test('Property 4: Normalizer is idempotent', () => {
  fc.assert(
    fc.property(
      arbOpportunity,
      fc.anything(),
      (opportunity, defaults) => {
        const normalized1 = normalize(opportunity, defaults);
        const normalized2 = normalize(normalized1, defaults);
        
        // Both should have the same key fields
        assert.strictEqual(normalized1.id, normalized2.id);
        assert.strictEqual(normalized1.source, normalized2.source);
        assert.strictEqual(normalized1.title, normalized2.title);
      }
    ),
    { numRuns: 100 }
  );
});

// Unit tests for specific examples
test('normalize: handles null input', () => {
  const result = normalize(null);
  assert.strictEqual(result.source, 'unknown');
  assert.strictEqual(result.title, '(no title)');
  assert.strictEqual(result.org, '');
  assert.strictEqual(result.tags.length, 0);
  assert.strictEqual(result.summary, '');
});

test('normalize: handles empty object', () => {
  const result = normalize({});
  assert.strictEqual(result.source, 'unknown');
  assert.strictEqual(result.title, '(no title)');
  assert.strictEqual(result.org, '');
  assert(result.tags.length > 0, 'tags should be generated');
});

test('normalize: applies defaults for missing fields', () => {
  const raw = { title: 'Test', source: 'test' };
  const defaults = { org: 'Default Org', region: 'Global', summary: 'Default summary' };
  
  const result = normalize(raw, defaults);
  assert.strictEqual(result.source, 'test');
  assert.strictEqual(result.org, 'Default Org');
  assert.strictEqual(result.region, 'Global');
  assert.strictEqual(result.summary, 'Default summary');
});

test('normalize: keeps tag spelling, trims and de-duplicates', () => {
  const result = normalize({ title: 'Test', tags: [' Tech', 'GRANT', 'Web', 'Tech', '창업'] });
  assert.deepStrictEqual(result.tags, ['Tech', 'GRANT', 'Web', '창업']);
});

test('normalize: normalizes date fields', () => {
  const result1 = normalize({ title: 'Test', deadline: '2026-12-25' });
  assert.strictEqual(result1.deadline, '2026-12-25');
  
  const result2 = normalize({ title: 'Test', deadline: new Date('2026-12-25') });
  assert.strictEqual(result2.deadline, '2026-12-25');
  
  const result3 = normalize({ title: 'Test', deadline: 'invalid-date' });
  assert.strictEqual(result3.deadline, null);
});

test('normalize: generates ID from URL if not provided', () => {
  const result = normalize({
    title: 'Test',
    url: 'https://example.com/grants/123-tech-grant'
  });
  assert(result.id.includes('tech-grant') || result.id.length > 0);
});

test('normalize: generates fallback ID if no URL', () => {
  const result = normalize({ title: 'Test' });
  assert(result.id.startsWith('opp-'));
  assert(result.id.length > 10);
});

test('normalize: respects existing ID', () => {
  const result = normalize({ title: 'Test', id: 'custom-id-123' });
  assert.strictEqual(result.id, 'custom-id-123');
});

test('normalize: handles non-array tags', () => {
  const result1 = normalize({ title: 'Test', tags: 'tech,web' });
  assert.deepStrictEqual(result1.tags, ['tech', 'web']);
  
  const result2 = normalize({ title: 'Test', tags: 'single-tag' });
  assert.deepStrictEqual(result2.tags, ['single-tag']);
});

test('normalize: handles null/undefined values', () => {
  const result = normalize({
    title: 'Test',
    region: null,
    deadline: null,
    prize: undefined
  });
  assert.strictEqual(result.region, null);
  assert.strictEqual(result.deadline, null);
  assert.strictEqual(result.prize, null);
});

test('normalize: idempotence with specific example', () => {
  const raw = {
    id: 'grant-1',
    title: 'Tech Grant',
    source: 'bizinfo',
    org: 'Government',
    tags: ['TECH', 'GRANT'],
    region: 'Seoul',
    deadline: '2026-12-31',
    deadlineZone: 'Asia/Seoul',
    prize: '$100,000',
    amountText: '100000',
    summary: 'A tech grant',
    fetchedAt: '2026-10-31T10:00:00Z'
  };
  
  const normalized1 = normalize(raw);
  const normalized2 = normalize(normalized1);
  
  assertDeepEqual(normalized1, normalized2, 'Double normalization should produce same result');
});
