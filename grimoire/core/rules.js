/**
 * Rule condition
 * @typedef {object} Condition
 * @property {string} field - Opportunity field to test (e.g., "tags", "region")
 * @property {string} op - Operator: contains, not_contains, equals, in, before_days, after_days, missing
 * @property {any} value - Value to compare against (may include ${profile.field} placeholders)
 */

/**
 * Rule object
 * @typedef {object} Rule
 * @property {string} id - Unique rule identifier
 * @property {Condition} when - Condition to evaluate
 * @property {string} effect - One of: "exclude", "boost", "flag"
 * @property {number} weight - Integer score (used only for boost rules)
 * @property {string} reason - Human-readable explanation
 */

/** Valid operators for conditions */
const VALID_OPERATORS = [
  'contains',
  'not_contains',
  'equals',
  'in',
  'before_days',
  'after_days',
  'missing'
];

/** Valid rule effects */
const VALID_EFFECTS = ['exclude', 'boost', 'flag'];

/**
 * Parse a YAML rule file into rule objects.
 * @param {string} yamlText - YAML content
 * @returns {{rules: Rule[], errors: string[]}} Parsed rules and validation errors
 */
export function parseRules(yamlText) {
  const lines = yamlText.split('\n');
  const rules = [];
  const errors = [];
  
  let currentRule = null;
  let currentCondition = null;
  let currentKey = null;
  let currentIndent = 0;
  let ruleIndex = -1;
  
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lineNum = i + 1;
    const trimmed = line.trim();
    
    // Skip empty lines and comments
    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }
    
    // Calculate indent level
    const indent = line.search(/\S|$/);
    
    // List item (-) starts a new rule
    if (trimmed.startsWith('-')) {
      // Save previous rule if exists
      if (currentRule) {
        rules.push(currentRule);
      }
      
      // Start new rule
      currentRule = {
        when: {},
        weight: 0
      };
      ruleIndex = rules.length;
      currentCondition = null;
      currentKey = null;
      currentIndent = indent;
      continue;
    }
    
    // Key-value pair
    if (trimmed.includes(':')) {
      const colonIndex = trimmed.indexOf(':');
      const key = trimmed.substring(0, colonIndex).trim();
      const value = trimmed.substring(colonIndex + 1).trim();
      
      // Top-level keys (id, when, effect, weight, reason)
      if (indent === currentIndent) {
        // Save previous condition if exists
        if (currentRule && currentCondition && currentKey) {
          currentRule.when[currentKey] = currentCondition;
        }
        
        if (key === 'when') {
          // Next line will be a condition field
          currentCondition = {};
          currentKey = null;
        } else if (key === 'id' || key === 'effect' || key === 'weight' || key === 'reason') {
          currentRule[key] = parseScalar(value, lineNum, key);
        }
      } else if (indent > currentIndent && currentCondition !== null) {
        // Nested under 'when'
        if (value === '') {
          // Next line will have the value
          currentKey = key;
        } else {
          currentCondition[key] = parseScalar(value, lineNum, key);
        }
      }
    }
  }
  
  // Save last rule
  if (currentRule) {
    rules.push(currentRule);
  }
  
  // Validate rules
  for (let i = 0; i < rules.length; i++) {
    const ruleErrors = validateRule(rules[i], i);
    errors.push(...ruleErrors);
  }
  
  return { rules, errors };
}

/**
 * Parse a scalar YAML value
 * @param {string} value
 * @param {number} lineNum
 * @param {string} key
 * @returns {any}
 */
function parseScalar(value, lineNum, key) {
  if (value === '' || value === 'null' || value === '~') {
    return null;
  }
  
  // Remove quotes
  if ((value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))) {
    return value.slice(1, -1);
  }
  
  // Parse as number if looks like number
  if (/^-?\d+$/.test(value)) {
    return parseInt(value, 10);
  }
  
  if (/^-?\d+\.\d+$/.test(value)) {
    return parseFloat(value);
  }
  
  // Parse as boolean
  if (value === 'true' || value === 'yes') {
    return true;
  }
  if (value === 'false' || value === 'no') {
    return false;
  }
  
  // Parse as array [item1, item2] or {item1, item2}
  if (value.startsWith('[') && value.endsWith(']')) {
    const inner = value.slice(1, -1).trim();
    if (!inner) return [];
    return inner.split(',').map(v => parseScalar(v.trim(), lineNum, key));
  }
  
  if (value.startsWith('{') && value.endsWith('}')) {
    // Inline object - treat as string for simplicity
    return value;
  }
  
  return value;
}

/**
 * Validate a single rule object
 * @param {Rule} rule
 * @param {number} ruleIndex
 * @returns {string[]} Array of error messages
 */
function validateRule(rule, ruleIndex) {
  const errors = [];
  const prefix = `Rule ${ruleIndex + 1}`;
  
  // Check required fields
  if (rule.id === undefined || rule.id === null) {
    errors.push(`${prefix}: missing required field 'id'`);
  }
  
  if (!rule.when) {
    errors.push(`${prefix}: missing required field 'when'`);
  } else {
    const { field, op, value } = rule.when;
    
    if (field === undefined || field === null) {
      errors.push(`${prefix}: missing required field 'when.field'`);
    }
    
    if (op === undefined || op === null) {
      errors.push(`${prefix}: missing required field 'when.op'`);
    } else if (!VALID_OPERATORS.includes(op)) {
      errors.push(`${prefix}: invalid operator '${op}' in 'when.op'. Must be one of: ${VALID_OPERATORS.join(', ')}`);
    }
    
    if (value === undefined || value === null) {
      errors.push(`${prefix}: missing required field 'when.value'`);
    }
  }
  
  if (rule.effect === undefined || rule.effect === null) {
    errors.push(`${prefix}: missing required field 'effect'`);
  } else if (!VALID_EFFECTS.includes(rule.effect)) {
    errors.push(`${prefix}: invalid effect '${rule.effect}'. Must be one of: ${VALID_EFFECTS.join(', ')}`);
  }
  
  if (rule.reason === undefined || rule.reason === null) {
    errors.push(`${prefix}: missing required field 'reason'`);
  }
  
  // For boost rules, weight is required
  if (rule.effect === 'boost' && (rule.weight === undefined || rule.weight === null)) {
    errors.push(`${prefix}: boost rules require a 'weight' field`);
  }
  
  return errors;
}

/**
 * Print rule objects as YAML text.
 * @param {Rule[]} rules - Rule objects to serialize
 * @returns {string} YAML text
 */
export function printRules(rules) {
  if (!Array.isArray(rules) || rules.length === 0) {
    return '';
  }
  
  return rules.map(rule => printRule(rule)).join('\n');
}

/**
 * Print a single rule as YAML
 * @param {Rule} rule
 * @returns {string}
 */
function printRule(rule) {
  const lines = [];
  
  lines.push('- id: ' + formatScalar(rule.id));
  
  // Print when condition
  lines.push('  when:');
  lines.push('    field: ' + formatScalar(rule.when.field));
  lines.push('    op: ' + formatScalar(rule.when.op));
  lines.push('    value: ' + formatScalar(rule.when.value));
  
  lines.push('  effect: ' + formatScalar(rule.effect));
  
  if (rule.effect === 'boost' || rule.weight !== undefined) {
    lines.push('  weight: ' + rule.weight);
  }
  
  lines.push('  reason: ' + formatScalar(rule.reason));
  
  return lines.join('\n');
}

/**
 * Format a scalar value for YAML output
 * @param {any} value
 * @returns {string}
 */
function formatScalar(value) {
  if (value === null || value === undefined) {
    return 'null';
  }
  
  if (typeof value === 'string') {
    // Check if string needs quoting
    if (value === '' || value.includes(':') || value.includes('#') || 
        value.includes('\n') || value.includes('[') || value.includes(']') ||
        value.includes('{') || value.includes('}') || value.includes('\'') ||
        value.includes('"') || value === 'true' || value === 'false' ||
        value === 'null' || value === '~') {
      return "'" + value.replace(/'/g, "''") + "'";
    }
    return value;
  }
  
  if (typeof value === 'number') {
    return String(value);
  }
  
  if (typeof value === 'boolean') {
    return value ? 'true' : 'false';
  }
  
  if (Array.isArray(value)) {
    if (value.length === 0) return '[]';
    return '[' + value.map(v => formatScalar(v)).join(', ') + ']';
  }
  
  return String(value);
}

/**
 * Validate rule objects for structural correctness.
 * @param {Rule[]} rules - Rules to validate
 * @returns {string[]} Array of error messages (empty if valid)
 */
export function validateRules(rules) {
  const errors = [];
  
  if (!Array.isArray(rules)) {
    errors.push('Rules must be an array');
    return errors;
  }
  
  for (let i = 0; i < rules.length; i++) {
    const rule = rules[i];
    
    // Check if rule is an object
    if (!rule || typeof rule !== 'object' || Array.isArray(rule)) {
      errors.push(`Rule ${i + 1}: must be an object`);
      continue;
    }
    
    // Validate required fields
    if (rule.id === undefined || rule.id === null) {
      errors.push(`Rule ${i + 1}: missing required field 'id'`);
    }
    
    if (!rule.when) {
      errors.push(`Rule ${i + 1}: missing required field 'when'`);
    } else if (typeof rule.when !== 'object' || Array.isArray(rule.when)) {
      errors.push(`Rule ${i + 1}: 'when' must be an object`);
    } else {
      const { field, op, value } = rule.when;
      
      if (field === undefined || field === null) {
        errors.push(`Rule ${i + 1}: missing required field 'when.field'`);
      }
      
      if (op === undefined || op === null) {
        errors.push(`Rule ${i + 1}: missing required field 'when.op'`);
      } else if (!VALID_OPERATORS.includes(op)) {
        errors.push(`Rule ${i + 1}: invalid operator '${op}' in 'when.op'. Must be one of: ${VALID_OPERATORS.join(', ')}`);
      }
      
      if (value === undefined || value === null) {
        errors.push(`Rule ${i + 1}: missing required field 'when.value'`);
      }
    }
    
    if (rule.effect === undefined || rule.effect === null) {
      errors.push(`Rule ${i + 1}: missing required field 'effect'`);
    } else if (!VALID_EFFECTS.includes(rule.effect)) {
      errors.push(`Rule ${i + 1}: invalid effect '${rule.effect}'. Must be one of: ${VALID_EFFECTS.join(', ')}`);
    }
    
    if (rule.reason === undefined || rule.reason === null) {
      errors.push(`Rule ${i + 1}: missing required field 'reason'`);
    }
    
    // For boost rules, weight is required
    if (rule.effect === 'boost' && (rule.weight === undefined || rule.weight === null)) {
      errors.push(`Rule ${i + 1}: boost rules require a 'weight' field`);
    }
  }
  
  return errors;
}
