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
  let whenIndent = null;
  let ruleIndex = -1;
  
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lineNum = i + 1;
    const trimmed = line.trim();
    
    // Calculate indent level
    const indent = line.search(/\S|$/);
    
    // Skip empty lines and comments
    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }
    
    // List item (-) starts a new rule
    if (trimmed.startsWith('-')) {
      // Save previous rule if exists
      if (currentRule) {
        rules.push(currentRule);
      }
      
      // Extract id from "- id: value" format
      let id = undefined;
      const idMatch = trimmed.match(/^-\s*([^:]+):\s*(.*)$/);
      if (idMatch) {
        const field = idMatch[1].trim();
        const value = idMatch[2].trim();
        if (field === 'id') {
          id = parseScalar(value, lineNum, 'id');
        }
      }
      
      // Start new rule
      currentRule = {
        id: id,
        when: {},
        weight: 0
      };
      ruleIndex = rules.length;
      currentCondition = null;
      currentKey = null;
      currentIndent = indent;
      whenIndent = null; // Reset whenIndent for new rule
      continue;
    }
    
    // Key-value pair
    if (trimmed.includes(':')) {
      const colonIndex = trimmed.indexOf(':');
      const key = trimmed.substring(0, colonIndex).trim();
      const value = trimmed.substring(colonIndex + 1).trim();
      
      // Check if this is a `when:` with an inline object (at any indentation)
      if (key === 'when' && value.startsWith('{') && value.endsWith('}')) {
        // This is an inline `when` object - parse it and set as current condition
        const inlineContent = value.slice(1, -1).trim();
        currentCondition = {};
        if (inlineContent) {
          // Split by comma and parse each key: value pair
          inlineContent.split(',').forEach(pair => {
            const colonIdx = pair.indexOf(':');
            if (colonIdx > 0) {
              const field = pair.substring(0, colonIdx).trim();
              const fieldValue = parseScalar(pair.substring(colonIdx + 1).trim(), lineNum, field);
              currentCondition[field] = fieldValue;
            }
          });
        }
        // Assign to currentRule.when since we created a new object
        currentRule.when = currentCondition;
        currentCondition = null; // Clear to prevent subsequent lines from being added as nested
        currentKey = null;
        // Save the indent level for subsequent top-level keys
        whenIndent = indent;
        // Continue to next line, which may have top-level keys at the whenIndent level
        continue;
      }
      
      // Handle `when:` for multi-line format
      if (key === 'when' && value === '') {
        // Next line will be a condition field
        currentCondition = {};
        currentKey = null;
        // Track the indent level for 'when' (for multi-line, it's the indent of the when: line)
        whenIndent = indent;
        continue;
      }
      
      // Top-level keys (id, when, effect, weight, reason) - check against currentIndent OR whenIndent
      if (indent === currentIndent || (whenIndent !== null && indent === whenIndent)) {
        // Save previous nested condition if exists
        if (currentRule && currentCondition && currentKey) {
          currentRule.when[currentKey] = currentCondition;
          currentCondition = null;
        } else if (currentRule && currentCondition && !currentKey) {
          // Empty nested condition (when: was followed immediately by top-level key)
          currentRule.when = currentCondition;
          currentCondition = null;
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
        console.log('DEBUG: nested, key:', key, 'value:', value, 'currentKey:', currentKey, 'currentCondition:', currentCondition);
        if (value === '') {
          // Next line will have the value
          currentKey = key;
          console.log('DEBUG: set currentKey to', key);
        } else {
          // If currentCondition is an object (for nested fields), set the key
          if (typeof currentCondition === 'object' && !currentKey) {
            currentCondition[key] = parseScalar(value, lineNum, key);
            console.log('DEBUG: set condition directly', key, '=', currentCondition[key]);
          } else if (currentKey) {
            // We're collecting nested field data, set the value
            currentCondition[currentKey] = parseScalar(value, lineNum, key);
            console.log('DEBUG: set condition via currentKey', currentKey, '=', currentCondition[currentKey]);
            currentKey = null;
          }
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
  if (value === 'null' || value === '~') {
    return null;
  }
  
  // Keep empty string as empty string (not null)
  if (value === '') {
    return '';
  }
  
  // Remove quotes (single-quoted YAML escapes ' as '')
  if (value.length >= 2 && value.startsWith("'") && value.endsWith("'")) {
    return value.slice(1, -1).replace(/''/g, "'");
  }
  if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) {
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
  
  // Parse as array [item1, item2]
  if (value.startsWith('[') && value.endsWith(']')) {
    const inner = value.slice(1, -1).trim();
    if (!inner) return [];
    return inner.split(',').map(v => parseScalar(v.trim(), lineNum, key));
  }
  
  // Parse inline object {key: value} as string
  if (value.startsWith('{') && value.endsWith('}')) {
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
  
  // Check required fields (empty strings are allowed but will be caught by other checks)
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
    if (value === '' || value !== value.trim() || /[:#\n[\]{}"',]/.test(value) ||
        /^['"]/.test(value) || /^-?\d+(\.\d+)?$/.test(value) ||
        ['true', 'false', 'yes', 'no', 'null', '~'].includes(value)) {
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
