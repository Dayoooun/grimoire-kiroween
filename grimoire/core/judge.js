/**
 * Fired rule metadata
 * @typedef {object} FiredRule
 * @property {string} id - Rule identifier
 * @property {string} effect - Rule effect
 * @property {number} weight - Rule weight (0 for non-boost rules)
 * @property {string} reason - Human-readable explanation
 */

/**
 * Judgment result
 * @typedef {object} Verdict
 * @property {string} verdict - One of: "recommend", "maybe", "excluded"
 * @property {number} score - Sum of boost rule weights
 * @property {FiredRule[]} fired - All rules whose conditions matched
 */

/** Valid operators for condition evaluation */
const VALID_OPERATORS = [
  'contains',
  'not_contains',
  'equals',
  'in',
  'before_days',
  'after_days',
  'missing'
];

/**
 * Judge an opportunity against rules and profile.
 * @param {import('./model.js').Opportunity_Model} opportunity - Normalized opportunity
 * @param {import('./rules.js').Rule[]} rules - Parsed rule list
 * @param {object} profile - User profile with field values
 * @param {string} today - ISO date string (YYYY-MM-DD) for relative date calculations
 * @returns {Verdict} Judgment result
 */
export function judge(opportunity, rules, profile = {}, today = new Date().toISOString().split('T')[0]) {
  // Handle null/undefined inputs gracefully
  if (!opportunity || !Array.isArray(rules)) {
    return {
      verdict: 'maybe',
      score: 0,
      fired: []
    };
  }
  
  // Extract values with safe defaults
  const safeProfile = profile || {};
  const safeToday = normalizeDate(today);
  
  const verdicts = {
    verdict: 'maybe',
    score: 0,
    fired: []
  };
  
  // Track if any exclude rule fired
  let hasExclude = false;
  
  // Evaluate each rule
  for (const rule of rules) {
    try {
      // Get the rule's condition value after placeholder substitution
      const conditionValue = substitutePlaceholders(rule.when.value, safeProfile);
      
      // Evaluate the condition
      const matches = evaluateCondition(
        opportunity,
        rule.when.field,
        rule.when.op,
        conditionValue,
        safeToday
      );
      
      if (matches) {
        // Add to fired rules
        verdicts.fired.push({
          id: rule.id,
          effect: rule.effect,
          weight: rule.effect === 'boost' ? (rule.weight || 0) : 0,
          reason: substitutePlaceholders(rule.reason, safeProfile)
        });
        
        // Update score for boost rules
        if (rule.effect === 'boost') {
          verdicts.score += rule.weight || 0;
        }
        
        // Track exclude rules
        if (rule.effect === 'exclude') {
          hasExclude = true;
        }
      }
    } catch {
      // Silently skip rules that cause errors
    }
  }
  
  // Determine verdict
  if (hasExclude) {
    verdicts.verdict = 'excluded';
  } else {
    // Get threshold from profile or use default
    const threshold = safeProfile.threshold ?? 2;
    
    if (verdicts.score >= threshold) {
      verdicts.verdict = 'recommend';
    } else {
      verdicts.verdict = 'maybe';
    }
  }
  
  return verdicts;
}

/**
 * Normalize date to YYYY-MM-DD format
 * @param {any} date
 * @returns {string|null}
 */
function normalizeDate(date) {
  if (date == null) return null;
  
  if (typeof date === 'string') {
    const match = date.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (match) {
      const year = parseInt(match[1], 10);
      const month = parseInt(match[2], 10);
      const day = parseInt(match[3], 10);
      
      if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
        return date;
      }
    }
  }
  
  try {
    const d = new Date(date);
    if (!isNaN(d.getTime())) {
      const year = d.getUTCFullYear();
      const month = String(d.getUTCMonth() + 1).padStart(2, '0');
      const day = String(d.getUTCDate()).padStart(2, '0');
      return `${year}-${month}-${day}`;
    }
  } catch {
    // Ignore errors
  }
  
  return null;
}

/**
 * Substitute ${profile.field} placeholders with profile values
 * @param {any} value
 * @param {object} profile
 * @returns {any}
 */
function substitutePlaceholders(value, profile) {
  if (typeof value !== 'string') {
    return value;
  }
  
  // Replace ${profile.field} with profile[field]
  return value.replace(/\$\{profile\.([^}]+)\}/g, (match, field) => {
    const profileValue = profile[field];
    if (profileValue === undefined || profileValue === null) {
      // If profile field is missing, keep the placeholder as literal text
      return match;
    }
    return String(profileValue);
  });
}

/**
 * Evaluate a condition against an opportunity
 * @param {import('./model.js').Opportunity_Model} opportunity
 * @param {string} field - Opportunity field to test
 * @param {string} op - Operator
 * @param {any} value - Value to compare against
 * @param {string} today - Today's date as YYYY-MM-DD
 * @returns {boolean}
 */
function evaluateCondition(opportunity, field, op, value, today) {
  // Get the opportunity field value
  const opportunityValue = opportunity[field];
  
  // Handle 'missing' operator
  if (op === 'missing') {
    return opportunityValue === null || opportunityValue === undefined;
  }
  
  // If opportunity field is missing and not 'missing' operator, condition doesn't match
  if (opportunityValue === null || opportunityValue === undefined) {
    return false;
  }
  
  // Handle array values (tags, etc.)
  if (Array.isArray(opportunityValue)) {
    return evaluateArrayCondition(opportunityValue, op, value);
  }
  
  // Handle date-based operators
  if (op === 'before_days' || op === 'after_days') {
    return evaluateDateCondition(opportunityValue, op, value, today);
  }
  
  // Standard comparison operators
  switch (op) {
    case 'equals':
      return String(opportunityValue) === String(value);
    
    case 'contains':
      return lower(opportunityValue).includes(lower(value));
    
    case 'not_contains':
      return !lower(opportunityValue).includes(lower(value));
    
    case 'in':
      if (!Array.isArray(value)) {
        return false;
      }
      return value.some(v => String(opportunityValue) === String(v));
    
    default:
      // Unknown operator
      return false;
  }
}

/**
 * Evaluate condition for array-typed opportunity values
 * @param {any[]} array
 * @param {string} op
 * @param {any} value
 * @returns {boolean}
 */
function evaluateArrayCondition(array, op, value) {
  const valueStr = lower(value);
  
  switch (op) {
    case 'contains':
      return array.some(item => lower(item).includes(valueStr));
    
    case 'not_contains':
      return !array.some(item => lower(item).includes(valueStr));
    
    case 'equals':
      return array.some(item => String(item) === String(value));
    
    case 'in':
      if (!Array.isArray(value)) {
        return false;
      }
      return array.some(item => value.some(v => String(item) === String(v)));
    
    default:
      return false;
  }
}

/** Case-insensitive text for contains / not_contains. */
function lower(v) {
  return String(v).toLowerCase();
}

/**
 * Evaluate date-based conditions
 * @param {string} deadline - Opportunity deadline as YYYY-MM-DD
 * @param {string} op - 'before_days' or 'after_days'
 * @param {number} days - Number of days
 * @param {string} today - Today's date as YYYY-MM-DD
 * @returns {boolean}
 */
function evaluateDateCondition(deadline, op, days, today) {
  const deadlineDate = parseDate(deadline);
  const todayDate = parseDate(today);
  
  if (!deadlineDate || !todayDate) {
    return false;
  }
  
  // Calculate days difference
  const msPerDay = 24 * 60 * 60 * 1000;
  const daysDiff = Math.round((deadlineDate - todayDate) / msPerDay);
  
  if (op === 'before_days') {
    return daysDiff < days;
  } else if (op === 'after_days') {
    return daysDiff > days;
  }
  
  return false;
}

/**
 * Parse a YYYY-MM-DD date string to Date object
 * @param {string} dateStr
 * @returns {Date|null}
 */
function parseDate(dateStr) {
  if (!dateStr || typeof dateStr !== 'string') {
    return null;
  }
  
  const match = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) {
    return null;
  }
  
  const year = parseInt(match[1], 10);
  const month = parseInt(match[2], 10) - 1; // JavaScript months are 0-indexed
  const day = parseInt(match[3], 10);
  
  const date = new Date(Date.UTC(year, month, day));
  
  // Validate that the date components match (catches invalid dates like Feb 30)
  if (date.getUTCFullYear() !== year ||
      date.getUTCMonth() !== month ||
      date.getUTCDate() !== day) {
    return null;
  }
  
  return date;
}
