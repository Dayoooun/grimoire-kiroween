/**
 * Opportunity data model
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

/**
 * Normalize a raw opportunity object into the standard model.
 * @param {object} raw - Raw opportunity data from a source
 * @param {object} defaults - Source-specific default values
 * @returns {Opportunity_Model} Normalized opportunity
 */
export function normalize(raw, defaults = {}) {
  // Safely extract values with fallbacks
  const safeGet = (obj, key, fallback) => {
    if (obj == null) return fallback;
    const value = obj[key];
    if (value === undefined || value === null) return fallback;
    return value;
  };

  // Extract raw values
  const {
    id,
    source,
    title,
    url,
    org,
    tags,
    region,
    deadline,
    deadlineZone,
    prize,
    amountText,
    summary,
    fetchedAt
  } = raw || {};

  // Apply defaults and handle each field
  const normalized = {
    // id: use raw id, or generate one from URL
    id: id || generateIdFromUrl(url),
    
    // source: use raw source or default
    source: String(safeGet(raw, 'source', defaults.source) || 'unknown'),
    
    // title: use raw title or fallback
    title: String(safeGet(raw, 'title', defaults.title) || '(no title)'),
    
    // url: use raw url or empty string
    url: String(safeGet(raw, 'url', '') || ''),
    
    // org: use raw org or empty string
    org: String(safeGet(raw, 'org', defaults.org) || ''),
    
    // tags: ensure array of strings
    tags: normalizeTags(tags),
    
    // region: allow null, but ensure string if present
    region: normalizeNullableString(region),
    
    // deadline: validate ISO date format YYYY-MM-DD
    deadline: normalizeDate(deadline),
    
    // deadlineZone: use raw or default, always a string
    deadlineZone: String(safeGet(raw, 'deadlineZone', defaults.deadlineZone) || 'UTC'),
    
    // prize: allow null
    prize: normalizeNullableString(prize),
    
    // amountText: allow null
    amountText: normalizeNullableString(amountText),
    
    // summary: use raw or empty string
    summary: String(safeGet(raw, 'summary', defaults.summary) || ''),
    
    // fetchedAt: use raw or current time
    fetchedAt: normalizeFetchedAt(fetchedAt)
  };

  return normalized;
}

/**
 * Generate an ID from URL if no ID is provided
 * @param {string|null|undefined} url
 * @returns {string}
 */
function generateIdFromUrl(url) {
  if (!url || typeof url !== 'string') {
    return `opp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  }
  // Try to extract a reasonable ID from URL
  try {
    const urlObj = new URL(url);
    const lastSegment = urlObj.pathname.split('/').filter(Boolean).pop();
    if (lastSegment) {
      return lastSegment.replace(/[^a-zA-Z0-9-]/g, '-');
    }
    return urlObj.hostname.replace(/[^a-zA-Z0-9-]/g, '-');
  } catch {
    return `opp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  }
}

/**
 * Normalize tags to array of lowercase strings
 * @param {any} tags
 * @returns {string[]}
 */
function normalizeTags(tags) {
  if (!tags) return [];
  
  // If already an array, process each item
  if (Array.isArray(tags)) {
    return tags
      .map(t => {
        if (t == null) return '';
        return String(t).toLowerCase().trim();
      })
      .filter(t => t.length > 0);
  }
  
  // If string, split by comma or wrap in array
  if (typeof tags === 'string') {
    return tags
      .toLowerCase()
      .split(',')
      .map(t => t.trim())
      .filter(t => t.length > 0);
  }
  
  return [];
}

/**
 * Normalize nullable string fields (region, prize, amountText)
 * @param {any} value
 * @returns {string|null}
 */
function normalizeNullableString(value) {
  if (value == null) return null;
  return String(value);
}

/**
 * Normalize date field to YYYY-MM-DD format
 * @param {any} date
 * @returns {string|null}
 */
function normalizeDate(date) {
  if (date == null) return null;
  
  // If already in YYYY-MM-DD format, validate and return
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
  
  // Try to parse as Date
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
 * Normalize fetchedAt timestamp
 * @param {any} fetchedAt
 * @returns {string}
 */
function normalizeFetchedAt(fetchedAt) {
  if (fetchedAt) {
    try {
      const d = new Date(fetchedAt);
      if (!isNaN(d.getTime())) {
        return d.toISOString();
      }
    } catch {
      // Ignore errors
    }
  }
  
  return new Date().toISOString();
}
