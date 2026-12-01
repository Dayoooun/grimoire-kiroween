// Tests for rules.js - YAML parser, printer, validator

import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import fc from 'fast-check';
import { parseRules, printRules, validateRules } from '../grimoire/core/rules.js';
import { arbRule, minimalRule, assertDeepEqual } from '../grimoire/core/test-utils.js';

// Property 5: Rule parser extracts fields correctly
test('Property 5: Rule parser extracts fields correctly', () => {
  fc.assert(
    fc.property(
      fc.array(arbRule),
      (rules) => {
        const yaml = printRules(rules);
        const { rules: parsedRules, errors } = parseRules(yaml);
        
        // Should parse without errors
        assert.strictEqual(errors.length, 0, `Should parse without errors, got: ${errors.join(', ')}`);
        
        // Should preserve rule count
        assert.strictEqual(parsedRules.length, rules.length, 'Should parse same number of rules');
        
        // Each parsed rule should match original (with safe defaults for missing fields)
        for (let i = 0; i < rules.length; i++) {
          assert(parsedRules[i].id !== undefined, `Rule ${i} should have id`);
          assert(parsedRules[i].when !== undefined, `Rule ${i} should have when`);
          assert(parsedRules[i].when.field !== undefined, `Rule ${i}.when should have field`);
          assert(parsedRules[i].when.op !== undefined, `Rule ${i}.when should have op`);
          assert(parsedRules[i].when.value !== undefined, `Rule ${i}.when should have value`);
          assert(parsedRules[i].effect !== undefined, `Rule ${i} should have effect`);
          assert(parsedRules[i].reason !== undefined, `Rule ${i} should have reason`);
        }
      }
    ),
    { numRuns: 50 }
  );
});

// Property 6: Rule validation reports missing fields
test('Property 6: Rule validation reports missing fields', () => {
  fc.assert(
    fc.property(
      fc.record({
        id: fc.option(fc.string()),
        when: fc.record({
          field: fc.option(fc.string()),
          op: fc.option(fc.string()),
          value: fc.option(fc.anything())
        }),
        effect: fc.option(fc.string()),
        weight: fc.option(fc.integer()),
        reason: fc.option(fc.string())
      }),
      (rule) => {
        // Remove any required fields
        const incomplete = {
          ...rule,
          when: {
            ...(rule.when || {}),
            field: rule.when?.field,
            op: rule.when?.op,
            value: rule.when?.value
          }
        };
        
        const errors = validateRules([incomplete]);
        
        // Should have at least one error
        assert(errors.length > 0, 'Should report at least one error for incomplete rule');
      }
    ),
    { numRuns: 50 }
  );
});

// Property 7: Rule validation reports invalid operators
test('Property 7: Rule validation reports invalid operators', () => {
  const invalidOperators = ['invalid_op', 'containsx', 'eq', 'in_contains', ''];
  
  for (const op of invalidOperators) {
    const errors = validateRules([{
      id: 'test',
      when: { field: 'tags', op: op, value: 'test' },
      effect: 'boost',
      weight: 1,
      reason: 'Test'
    }]);
    
    assert(errors.length > 0, `Should report error for invalid operator: ${op}`);
    assert(errors[0].includes('invalid operator'), 'Error should mention invalid operator');
  }
});

// Property 8: Rule validation reports invalid effects
test('Property 8: Rule validation reports invalid effects', () => {
  const invalidEffects = ['invalid', 'boosting', 'flagging', ''];
  
  for (const effect of invalidEffects) {
    const errors = validateRules([{
      id: 'test',
      when: { field: 'tags', op: 'contains', value: 'test' },
      effect: effect,
      reason: 'Test'
    }]);
    
    assert(errors.length > 0, `Should report error for invalid effect: ${effect}`);
    assert(errors[0].includes('invalid effect'), 'Error should mention invalid effect');
  }
});

// Property 9: Rule printer produces valid YAML
test('Property 9: Rule printer produces valid YAML', () => {
  fc.assert(
    fc.property(
      fc.array(arbRule),
      (rules) => {
        const yaml = printRules(rules);
        
        // YAML should not be empty (for non-empty rules)
        if (rules.length > 0) {
          assert(yaml.length > 0, 'YAML should not be empty for non-empty rules');
        }
        
        // YAML should contain rule markers
        if (rules.length > 0) {
          assert(yaml.includes('- id:'), 'YAML should contain rule markers');
        }
      }
    ),
    { numRuns: 50 }
  );
});

// Property 10: Rule printer/parser round-trip equivalence
test('Property 10: Rule printer/parser round-trip equivalence', () => {
  fc.assert(
    fc.property(
      fc.array(arbRule),
      (rules) => {
        // Only test rules that are valid (have all required fields)
        const validRules = rules.filter(r => 
          r.id !== undefined && 
          r.when && 
          r.when.field !== undefined && 
          r.when.op !== undefined && 
          r.when.value !== undefined &&
          r.effect !== undefined &&
          r.reason !== undefined
        );
        
        if (validRules.length === 0) {
          return;
        }
        
        const yaml = printRules(validRules);
        const { rules: parsedRules, errors } = parseRules(yaml);
        
        // Should parse without errors
        assert.strictEqual(errors.length, 0, `Should parse without errors, got: ${errors.join(', ')}`);
        
        // Check each parsed rule matches original
        for (let i = 0; i < validRules.length; i++) {
          const original = validRules[i];
          const parsed = parsedRules[i];
          
          // Key fields should match
          assert.strictEqual(parsed.id, original.id, `Rule ${i} id should match`);
          assert.strictEqual(parsed.when.field, original.when.field, `Rule ${i} when.field should match`);
          assert.strictEqual(parsed.when.op, original.when.op, `Rule ${i} when.op should match`);
          assert.strictEqual(parsed.effect, original.effect, `Rule ${i} effect should match`);
          assert.strictEqual(parsed.reason, original.reason, `Rule ${i} reason should match`);
        }
      }
    ),
    { numRuns: 50 }
  );
});

// Unit tests for specific YAML examples
test('parseRules: parses simple rule', () => {
  const yaml = `
- id: exclude-past
  when:
    field: deadline
    op: before_days
    value: 0
  effect: exclude
  reason: Deadline has passed
`;
  
  const { rules, errors } = parseRules(yaml);
  assert.strictEqual(errors.length, 0, `Should parse without errors: ${errors.join(', ')}`);
  assert.strictEqual(rules.length, 1);
  assert.strictEqual(rules[0].id, 'exclude-past');
  assert.strictEqual(rules[0].when.field, 'deadline');
  assert.strictEqual(rules[0].when.op, 'before_days');
  assert.strictEqual(rules[0].when.value, 0);
  assert.strictEqual(rules[0].effect, 'exclude');
  assert.strictEqual(rules[0].reason, 'Deadline has passed');
});

test('parseRules: parses boost rule with weight', () => {
  const yaml = `
- id: boost-tech
  when:
    field: tags
    op: contains
    value: technology
  effect: boost
  weight: 3
  reason: Technology-focused program
`;
  
  const { rules, errors } = parseRules(yaml);
  assert.strictEqual(errors.length, 0);
  assert.strictEqual(rules.length, 1);
  assert.strictEqual(rules[0].weight, 3);
});

test('parseRules: handles multiple rules', () => {
  const yaml = `
- id: rule1
  when:
    field: tags
    op: contains
    value: tech
  effect: boost
  weight: 2
  reason: Tech rule

- id: rule2
  when:
    field: region
    op: equals
    value: Seoul
  effect: boost
  weight: 1
  reason: Seoul rule
`;
  
  const { rules, errors } = parseRules(yaml);
  assert.strictEqual(errors.length, 0);
  assert.strictEqual(rules.length, 2);
  assert.strictEqual(rules[0].id, 'rule1');
  assert.strictEqual(rules[1].id, 'rule2');
});

test('parseRules: handles empty input', () => {
  const { rules, errors } = parseRules('');
  assert.strictEqual(errors.length, 0);
  assert.strictEqual(rules.length, 0);
});

test('parseRules: reports invalid operator', () => {
  const yaml = `
- id: test
  when:
    field: tags
    op: invalid_op
    value: tech
  effect: boost
  weight: 1
  reason: Test
`;
  
  const { rules, errors } = parseRules(yaml);
  assert.strictEqual(rules.length, 1);
  assert(errors.length > 0);
  assert(errors[0].includes('invalid operator'));
});

test('parseRules: reports missing required fields', () => {
  const yaml = `
- when:
    field: tags
    op: contains
    value: tech
  effect: boost
  weight: 1
  reason: Test
`;
  
  const { rules, errors } = parseRules(yaml);
  assert.strictEqual(rules.length, 1);
  assert(errors.length > 0);
  assert(errors[0].includes('missing required field'));
});

test('parseRules: handles inline objects for when', () => {
  const yaml = `
- id: test
  when: { field: tags, op: contains, value: tech }
  effect: boost
  weight: 2
  reason: Test
`;
  
  const { rules, errors } = parseRules(yaml);
  assert.strictEqual(errors.length, 0, `Should parse inline format: ${errors.join(', ')}`);
  assert.strictEqual(rules.length, 1);
  assert.strictEqual(rules[0].id, 'test');
});

test('printRules: generates valid YAML', () => {
  const rules = [minimalRule()];
  const yaml = printRules(rules);
  
  assert(yaml.includes('- id:'), 'YAML should start with rule marker');
  assert(yaml.includes('when:'), 'YAML should contain when section');
  assert(yaml.includes('effect:'), 'YAML should contain effect');
  assert(yaml.includes('reason:'), 'YAML should contain reason');
});

test('validateRules: validates empty array', () => {
  const errors = validateRules([]);
  assert.strictEqual(errors.length, 0);
});

test('validateRules: validates array with null', () => {
  const errors = validateRules(null);
  assert(errors.length > 0);
  assert(errors[0].includes('must be an array'));
});

test('validateRules: reports missing id', () => {
  const errors = validateRules([{
    when: { field: 'tags', op: 'contains', value: 'tech' },
    effect: 'boost',
    weight: 1,
    reason: 'Test'
  }]);
  
  assert(errors.length > 0);
  assert(errors[0].includes('missing required field'));
});

test('validateRules: reports boost without weight', () => {
  const errors = validateRules([{
    id: 'test',
    when: { field: 'tags', op: 'contains', value: 'tech' },
    effect: 'boost',
    reason: 'Test'
  }]);
  
  assert(errors.length > 0);
  assert(errors[0].includes('boost rules require a'));
});

test('printRules: handles special characters in values', () => {
  const rule = minimalRule({
    reason: "Test with 'quotes' and : colons"
  });
  
  const yaml = printRules([rule]);
  // Should not throw, and should preserve the value
  const { rules } = parseRules(yaml);
  assert.strictEqual(rules[0].reason, "Test with 'quotes' and : colons");
});

test('printRules: round-trip with specific example', () => {
  const original = {
    id: 'boost-tech-startups',
    when: {
      field: 'tags',
      op: 'contains',
      value: 'technology'
    },
    effect: 'boost',
    weight: 3,
    reason: 'Technology-focused startup programs'
  };
  
  const yaml = printRules([original]);
  const { rules: parsed } = parseRules(yaml);
  
  assertDeepEqual(parsed[0], original, 'Round-trip should preserve rule');
});
