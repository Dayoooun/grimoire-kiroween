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
  // Only use fallback if key doesn't exist (not undefined and not null)
  const safeGet = (obj, key, fallback) => {
    if (obj == null || typeof obj !== 'object') return fallback;
    if (!(key in obj)) return fallback;
    const value = obj[key];
    if (value === undefined) return fallback;
    return value;
  };

  // Track if raw was originally null
  const wasNull = raw == null;
  
  // If raw is null/undefined, use empty object
  if (raw == null) {
    raw = {};
  }

  // Extract raw values with destructuring defaults to handle non-objects
  const {
    id = undefined,
    source = undefined,
    title = undefined,
    url = undefined,
    org = undefined,
    tags = undefined,
    region = undefined,
    deadline = undefined,
    deadlineZone = undefined,
    prize = undefined,
    amountText = undefined,
    summary = undefined,
    fetchedAt = undefined
  } = raw;

  // Default values
  const sourceDefault = defaults?.source ?? 'unknown';
  const titleDefault = defaults?.title ?? '(no title)';
  const orgDefault = defaults?.org ?? '';
  const summaryDefault = defaults?.summary ?? '';
  const deadlineZoneDefault = defaults?.deadlineZone ?? 'UTC';
  
  // Get title for tag generation
  const titleValue = safeGet(raw, 'title', titleDefault) ?? titleDefault;

  // Apply defaults and handle each field
  const normalized = {
    // id: use raw id, or generate one from URL
    id: id || generateIdFromUrl(url),
    
    // source: use raw source or default (if undefined)
    source: String(safeGet(raw, 'source', sourceDefault)),
    
    // title: use raw title or fallback (if undefined)
    title: String(titleValue),
    
    // url: use raw url or empty string
    url: String(safeGet(raw, 'url', '') || ''),
    
    // org: use raw org or empty string (if undefined)
    org: String(safeGet(raw, 'org', orgDefault)),
    
    // tags: ensure array of strings (only generate from title if no tags provided and raw was not null)
    tags: normalizeTags(raw.tags !== undefined ? tags : undefined, titleValue, !wasNull),
    
    // region: allow null, but ensure string if present (if undefined, apply default)
    region: normalizeNullableString(region) ?? (defaults?.region ?? null),
    
    // deadline: validate ISO date format YYYY-MM-DD
    deadline: normalizeDate(deadline),
    
    // deadlineZone: use raw or default (if undefined)
    deadlineZone: String(safeGet(raw, 'deadlineZone', deadlineZoneDefault)),
    
    // prize: allow null
    prize: normalizeNullableString(prize),
    
    // amountText: allow null
    amountText: normalizeNullableString(amountText),
    
    // summary: use raw or empty string (if undefined, apply default)
    summary: String(safeGet(raw, 'summary', summaryDefault)),
    
    // fetchedAt: use raw or current time
    fetchedAt: normalizeFetchedAt(fetchedAt)
  };

  // Apply defaults for undefined fields only (not null)
  if (normalized.region === undefined && defaults.region !== undefined) {
    normalized.region = defaults.region;
  }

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
 * @param {string} title - Opportunity title (used to generate tags if tags is missing)
 * @param {boolean} generateFromTitle - If true, generate tags from title when no tags provided
 * @returns {string[]}
 */
function normalizeTags(tags, title = '(no title)', generateFromTitle = true) {
  // If no tags provided
  if (!tags) {
    if (generateFromTitle) {
      // Generate tags from title by extracting words
      // Use a simple approach: split by non-alphanumeric chars, filter empty
      return title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim()
        .split(' ')
        .filter(word => word.length > 0 && word.length <= 20)
        .slice(0, 5); // Limit to 5 tags
    }
    return [];
  }
  
  // If already an array, process each item
  if (Array.isArray(tags)) {
    return tags
      .map(t => {
        if (t == null) return '';
        return String(t).trim();
      })
      .filter((t, i, all) => t.length > 0 && all.indexOf(t) === i);
  }
  
  // If string, split by comma or wrap in array
  if (typeof tags === 'string') {
    return tags
      .split(',')
      .map(t => t.trim())
      .filter((t, i, all) => t.length > 0 && all.indexOf(t) === i);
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
