// Tests for judge.js - Rule engine

import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import fc from 'fast-check';
import { judge } from '../grimoire/core/judge.js';
import { arbOpportunity, arbRule, minimalOpportunity, minimalRule, assertDeepEqual } from '../grimoire/core/test-utils.js';

// Property 11: Judge output structure
test('Property 11: Judge output has correct structure', () => {
  fc.assert(
    fc.property(
      arbOpportunity,
      fc.array(arbRule),
      fc.anything(),
      fc.date().map(d => d.toISOString().split('T')[0]),
      (opportunity, rules, profile, today) => {
        const result = judge(opportunity, rules, profile, today);
        
        // Should have verdict field
        assert(result.verdict !== undefined, 'Should have verdict field');
        assert(['recommend', 'maybe', 'excluded'].includes(result.verdict), 'Verdict should be valid');
        
        // Should have score field
        assert(result.score !== undefined, 'Should have score field');
        assert(typeof result.score === 'number', 'Score should be a number');
        assert(result.score >= 0, 'Score should be non-negative');
        
        // Should have fired array
        assert(Array.isArray(result.fired), 'Should have fired array');
        assert(result.fired !== undefined, 'Fired should be defined');
        
        // Each fired rule should have correct structure
        for (const fired of result.fired) {
          assert(fired.id !== undefined, 'Fired rule should have id');
          assert(fired.effect !== undefined, 'Fired rule should have effect');
          assert(fired.weight !== undefined, 'Fired rule should have weight');
          assert(fired.reason !== undefined, 'Fired rule should have reason');
        }
      }
    ),
    { numRuns: 100 }
  );
});

// Property 12: Judge placeholder substitution
test('Property 12: Judge substitutes ${profile.field} placeholders', () => {
  const opportunity = {
    ...minimalOpportunity(),
    tags: ['tech', 'startup', 'korea'],
    region: 'Seoul'
  };
  
  const rules = [
    minimalRule({
      id: 'region-match',
      when: {
        field: 'region',
        op: 'equals',
        value: '${profile.region}'
      },
      effect: 'boost',
      weight: 2,
      reason: 'Matches user region'
    }),
    minimalRule({
      id: 'tags-match',
      when: {
        field: 'tags',
        op: 'contains',
        value: '${profile.tag}'
      },
      effect: 'boost',
      weight: 1,
      reason: 'Matches user interest'
    })
  ];
  
  const profile1 = { region: 'Seoul', tag: 'startup' };
  const result1 = judge(opportunity, rules, profile1, '2026-10-31');
  assert.strictEqual(result1.score, 3); // Both rules should fire
  
  const profile2 = { region: 'Busan', tag: 'ai' };
  const result2 = judge(opportunity, rules, profile2, '2026-10-31');
  assert.strictEqual(result2.score, 0); // No rules should fire
});

// Property 13: Exclude rule forces excluded verdict
test('Property 13: Exclude rule forces excluded verdict', () => {
  fc.assert(
    fc.property(
      arbOpportunity,
      fc.array(arbRule),
      fc.anything(),
      fc.date().map(d => d.toISOString().split('T')[0]),
      (opportunity, rules, profile, today) => {
        // Add an exclude rule that will fire
        const excludeRule = {
          id: 'exclude',
          when: { field: 'id', op: 'equals', value: opportunity.id },
          effect: 'exclude',
          weight: 0,
          reason: 'Excluded'
        };
        
        const result = judge(opportunity, [...rules, excludeRule], profile, today);
        assert.strictEqual(result.verdict, 'excluded', 'Excluded verdict should take precedence');
      }
    ),
    { numRuns: 50 }
  );
});

// Property 14: Verdict is recommend when score meets threshold
test('Property 14: Verdict is recommend when score >= threshold', () => {
  const opportunity = minimalOpportunity({ tags: ['tech'] });
  
  const rules = [
    minimalRule({
      id: 'boost-tech',
      when: { field: 'tags', op: 'contains', value: 'tech' },
      effect: 'boost',
      weight: 3,
      reason: 'Tech boost'
    })
  ];
  
  // With default threshold of 2, score 3 should be recommend
  const result1 = judge(opportunity, rules, {}, '2026-10-31');
  assert.strictEqual(result1.verdict, 'recommend');
  assert.strictEqual(result1.score, 3);
  
  // With threshold 2, score 3 should be recommend
  const result2 = judge(opportunity, rules, { threshold: 2 }, '2026-10-31');
  assert.strictEqual(result2.verdict, 'recommend');
  
  // With threshold 3, score 3 should be recommend (equal is OK)
  const result3 = judge(opportunity, rules, { threshold: 3 }, '2026-10-31');
  assert.strictEqual(result3.verdict, 'recommend');
});

// Property 15: Verdict is maybe when score below threshold
test('Property 15: Verdict is maybe when score < threshold', () => {
  const opportunity = minimalOpportunity({ tags: ['tech'] });
  
  const rules = [
    minimalRule({
      id: 'boost-tech',
      when: { field: 'tags', op: 'contains', value: 'tech' },
      effect: 'boost',
      weight: 1,
      reason: 'Tech boost'
    })
  ];
  
  // With default threshold of 2, score 1 should be maybe
  const result1 = judge(opportunity, rules, {}, '2026-10-31');
  assert.strictEqual(result1.verdict, 'maybe');
  assert.strictEqual(result1.score, 1);
  
  // With threshold 2, score 1 should be maybe
  const result2 = judge(opportunity, rules, { threshold: 2 }, '2026-10-31');
  assert.strictEqual(result2.verdict, 'maybe');
});

// Property 16: Score is sum of fired boost weights
test('Property 16: Score is sum of fired boost weights', () => {
  const opportunity = minimalOpportunity({ tags: ['tech', 'startup', 'korea'] });
  
  const rules = [
    minimalRule({
      id: 'boost-tech',
      when: { field: 'tags', op: 'contains', value: 'tech' },
      effect: 'boost',
      weight: 3,
      reason: 'Tech boost'
    }),
    minimalRule({
      id: 'boost-startup',
      when: { field: 'tags', op: 'contains', value: 'startup' },
      effect: 'boost',
      weight: 2,
      reason: 'Startup boost'
    }),
    minimalRule({
      id: 'boost-korea',
      when: { field: 'tags', op: 'contains', value: 'korea' },
      effect: 'boost',
      weight: 1,
      reason: 'Korea boost'
    }),
    minimalRule({
      id: 'exclude-foreign',
      when: { field: 'tags', op: 'contains', value: 'foreign' },
      effect: 'exclude',
      weight: 0,
      reason: 'Foreign exclude'
    })
  ];
  
  const result = judge(opportunity, rules, {}, '2026-10-31');
  
  // Should have score of 3 + 2 + 1 = 6
  assert.strictEqual(result.score, 6);
  assert.strictEqual(result.fired.length, 3); // Only boost rules should be in fired
});

// Property 17: Fired array contains all matching rules
test('Property 17: Fired array contains all matching rules', () => {
  const opportunity = minimalOpportunity({ tags: ['tech', 'grant'], region: 'Seoul' });
  
  const rules = [
    minimalRule({
      id: 'boost-tech',
      when: { field: 'tags', op: 'contains', value: 'tech' },
      effect: 'boost',
      weight: 2,
      reason: 'Tech boost'
    }),
    minimalRule({
      id: 'boost-grant',
      when: { field: 'tags', op: 'contains', value: 'grant' },
      effect: 'boost',
      weight: 1,
      reason: 'Grant boost'
    }),
    minimalRule({
      id: 'boost-seoul',
      when: { field: 'region', op: 'equals', value: 'Seoul' },
      effect: 'boost',
      weight: 1,
      reason: 'Seoul boost'
    }),
    minimalRule({
      id: 'exclude-other',
      when: { field: 'region', op: 'equals', value: 'Busan' },
      effect: 'exclude',
      weight: 0,
      reason: 'Exclude Busan'
    })
  ];
  
  const result = judge(opportunity, rules, {}, '2026-10-31');
  
  // Should fire 3 rules (tech, grant, Seoul)
  assert.strictEqual(result.fired.length, 3);
  assert.deepStrictEqual(
    result.fired.map(f => f.id).sort(),
    ['boost-tech', 'boost-grant', 'boost-seoul'].sort()
  );
});

// Property 18: Judge never throws
test('Property 18: Judge never throws', () => {
  fc.assert(
    fc.property(
      fc.anything(), // Random opportunity
      fc.anything(), // Random rules
      fc.anything(), // Random profile
      fc.anything(), // Random today
      (opportunity, rules, profile, today) => {
        // Should never throw
        const result = judge(opportunity, rules, profile, today);
        
        // Should return valid verdict structure
        assert(result !== null, 'Result should not be null');
        assert(result.verdict !== undefined, 'Should have verdict');
        assert(result.score !== undefined, 'Should have score');
        assert(Array.isArray(result.fired), 'Should have fired array');
      }
    ),
    { numRuns: 100 }
  );
});

// Property 19: Judge is deterministic
test('Property 19: Judge is deterministic', () => {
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
        assertDeepEqual(result1, result2, 'Multiple calls should produce identical results');
      }
    ),
    { numRuns: 100 }
  );
});

// Property 20: Judge score monotonicity with boost rules
test('Property 20: Score monotonicity with boost rules', () => {
  fc.assert(
    fc.property(
      arbOpportunity,
      fc.array(arbRule),
      fc.record({ threshold: fc.integer({min: 0, max: 10}) }),
      fc.date().map(d => d.toISOString().split('T')[0]),
      (opportunity, rules, profile, today) => {
        const result1 = judge(opportunity, rules, profile, today);
        
        // Add a boost rule that will fire
        const extraRule = {
          id: 'extra-boost',
          when: { field: 'id', op: 'equals', value: opportunity.id },
          effect: 'boost',
          weight: 5,
          reason: 'Extra boost'
        };
        
        const result2 = judge(opportunity, [...rules, extraRule], profile, today);
        
        // Score should be >= original score
        assert(result2.score >= result1.score, 'Adding boost should not decrease score');
      }
    ),
    { numRuns: 50 }
  );
});

// Unit tests for specific scenarios
test('judge: handles null/undefined inputs', () => {
  const result1 = judge(null, [], {}, '2026-10-31');
  assert.strictEqual(result1.verdict, 'maybe');
  assert.strictEqual(result1.score, 0);
  
  const result2 = judge(minimalOpportunity(), null, {}, '2026-10-31');
  assert.strictEqual(result2.verdict, 'maybe');
  assert.strictEqual(result2.score, 0);
});

test('judge: empty rule list returns maybe', () => {
  const result = judge(minimalOpportunity(), {}, {}, '2026-10-31');
  assert.strictEqual(result.verdict, 'maybe');
  assert.strictEqual(result.score, 0);
  assert.deepStrictEqual(result.fired, []);
});

test('judge: exclude rule takes precedence', () => {
  const opportunity = minimalOpportunity({ tags: ['tech'], id: 'grant-1' });
  
  const rules = [
    {
      id: 'boost-always',
      when: { field: 'id', op: 'equals', value: 'grant-1' },
      effect: 'boost',
      weight: 100,
      reason: 'Always boost'
    },
    {
      id: 'exclude-specified',
      when: { field: 'id', op: 'equals', value: 'grant-1' },
      effect: 'exclude',
      weight: 0,
      reason: 'Exclude this one'
    }
  ];
  
  const result = judge(opportunity, rules, {}, '2026-10-31');
  
  // Even though boost rule fires with high weight, exclude wins
  assert.strictEqual(result.verdict, 'excluded');
  assert.strictEqual(result.score, 100); // Score still computed
});

test('judge: threshold defaults to 2', () => {
  const opportunity = minimalOpportunity({ tags: ['tech'] });
  
  const rules = [
    minimalRule({
      id: 'boost-tech',
      when: { field: 'tags', op: 'contains', value: 'tech' },
      effect: 'boost',
      weight: 2,
      reason: 'Tech boost'
    })
  ];
  
  // With default threshold 2 and score 2, should be recommend
  const result = judge(opportunity, rules, {}, '2026-10-31');
  assert.strictEqual(result.verdict, 'recommend');
});

test('judge: operators work correctly', () => {
  const opportunity = minimalOpportunity({ 
    tags: ['tech', 'web'], 
    region: 'Seoul',
    title: 'Tech Grant 2026'
  });
  
  // contains operator
  const result1 = judge(opportunity, [{
    id: 'contains-test',
    when: { field: 'tags', op: 'contains', value: 'tech' },
    effect: 'boost',
    weight: 1,
    reason: 'Contains'
  }], {}, '2026-10-31');
  assert.strictEqual(result1.score, 1);
  
  // not_contains operator
  const result2 = judge(opportunity, [{
    id: 'not-contains-test',
    when: { field: 'tags', op: 'not_contains', value: 'ai' },
    effect: 'boost',
    weight: 1,
    reason: 'Not contains'
  }], {}, '2026-10-31');
  assert.strictEqual(result2.score, 1);
  
  // equals operator
  const result3 = judge(opportunity, [{
    id: 'equals-test',
    when: { field: 'region', op: 'equals', value: 'Seoul' },
    effect: 'boost',
    weight: 1,
    reason: 'Equals'
  }], {}, '2026-10-31');
  assert.strictEqual(result3.score, 1);
  
  // missing operator
  const result4 = judge(opportunity, [{
    id: 'missing-test',
    when: { field: 'prize', op: 'missing', value: null },
    effect: 'boost',
    weight: 1,
    reason: 'Missing'
  }], {}, '2026-10-31');
  assert.strictEqual(result4.score, 1);
});

test('judge: date operators work correctly', () => {
  const opportunity1 = minimalOpportunity({ deadline: '2026-12-25' });
  const opportunity2 = minimalOpportunity({ deadline: '2026-01-01' });
  const today = '2026-10-31';
  
  // before_days: 0 means past
  const result1 = judge(opportunity1, [{
    id: 'past',
    when: { field: 'deadline', op: 'before_days', value: 0 },
    effect: 'exclude',
    weight: 0,
    reason: 'Past deadline'
  }], {}, today);
  assert.strictEqual(result1.verdict, 'maybe'); // Not in past yet
  
  const result2 = judge(opportunity2, [{
    id: 'past',
    when: { field: 'deadline', op: 'before_days', value: 0 },
    effect: 'exclude',
    weight: 0,
    reason: 'Past deadline'
  }], {}, today);
  assert.strictEqual(result2.verdict, 'excluded'); // Already past
  
  // after_days: 30 means more than 30 days away
  const result3 = judge(opportunity1, [{
    id: 'far',
    when: { field: 'deadline', op: 'after_days', value: 30 },
    effect: 'boost',
    weight: 1,
    reason: 'Far future'
  }], {}, today);
  assert.strictEqual(result3.score, 1); // More than 30 days away
});

test('judge: in operator works', () => {
  const opportunity = minimalOpportunity({ tags: ['ai', 'ml'] });
  
  const result = judge(opportunity, [{
    id: 'in-test',
    when: { field: 'tags', op: 'in', value: ['ai', 'ml', 'data'] },
    effect: 'boost',
    weight: 1,
    reason: 'In list'
  }], {}, '2026-10-31');
  
  assert.strictEqual(result.score, 1);
});

test('judge: fires rule when score equals threshold', () => {
  const opportunity = minimalOpportunity({ tags: ['tech'] });
  
  const rules = [
    minimalRule({
      id: 'boost-tech',
      when: { field: 'tags', op: 'contains', value: 'tech' },
      effect: 'boost',
      weight: 2,
      reason: 'Tech boost'
    })
  ];
  
  // Score = 2, threshold = 2 → recommend
  const result = judge(opportunity, rules, { threshold: 2 }, '2026-10-31');
  assert.strictEqual(result.verdict, 'recommend');
  assert.strictEqual(result.score, 2);
});

test('judge: multiple rules with same condition', () => {
  const opportunity = minimalOpportunity({ tags: ['tech'] });
  
  const rules = [
    minimalRule({
      id: 'boost-tech-1',
      when: { field: 'tags', op: 'contains', value: 'tech' },
      effect: 'boost',
      weight: 1,
      reason: 'Tech boost 1'
    }),
    minimalRule({
      id: 'boost-tech-2',
      when: { field: 'tags', op: 'contains', value: 'tech' },
      effect: 'boost',
      weight: 2,
      reason: 'Tech boost 2'
    })
  ];
  
  const result = judge(opportunity, rules, {}, '2026-10-31');
  
  // Both rules should fire
  assert.strictEqual(result.score, 3);
  assert.strictEqual(result.fired.length, 2);
  assert.deepStrictEqual(
    result.fired.map(f => f.id).sort(),
    ['boost-tech-1', 'boost-tech-2'].sort()
  );
});

test('judge: fired array includes exclude rules', () => {
  const opportunity = minimalOpportunity({ tags: ['tech'] });
  
  const rules = [
    minimalRule({
      id: 'exclude-tech',
      when: { field: 'tags', op: 'contains', value: 'tech' },
      effect: 'exclude',
      weight: 0,
      reason: 'Exclude tech'
    })
  ];
  
  const result = judge(opportunity, rules, {}, '2026-10-31');
  
  assert.strictEqual(result.verdict, 'excluded');
  assert.strictEqual(result.fired.length, 1);
  assert.strictEqual(result.fired[0].id, 'exclude-tech');
  assert.strictEqual(result.fired[0].effect, 'exclude');
});

test('judge: substitutes profile placeholders in fired reasons', () => {
  const rules = [minimalRule({ id: 'r', when: { field: 'region', op: 'contains', value: '${profile.region}' }, effect: 'boost', weight: 1, reason: 'Local to ${profile.region}.' })];
  const out = judge(minimalOpportunity({ region: '부산 (Busan)' }), rules, { region: '부산' }, '2026-12-01');
  assert.strictEqual(out.fired[0].reason, 'Local to 부산.');
});
