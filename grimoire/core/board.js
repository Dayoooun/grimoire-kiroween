/**
 * Deadline board buckets
 * @typedef {object} Board
 * @property {import('./model.js').Opportunity_Model[]} overdue - Deadline before today
 * @property {import('./model.js').Opportunity_Model[]} today - Deadline equals today
 * @property {import('./model.js').Opportunity_Model[]} thisWeek - Deadline within 7 days
 * @property {import('./model.js').Opportunity_Model[]} thisMonth - Deadline within 30 days
 * @property {import('./model.js').Opportunity_Model[]} later - Deadline more than 30 days out
 * @property {import('./model.js').Opportunity_Model[]} noDeadline - Deadline is null
 */

/**
 * Bucket and sort opportunities by deadline.
 * @param {import('./model.js').Opportunity_Model[]} opportunities - List of opportunities
 * @param {string} today - ISO date string (YYYY-MM-DD) for calculating days remaining
 * @returns {Board} Opportunities organized by deadline bucket
 */
export function createBoard(opportunities, today = new Date().toISOString().split('T')[0]) {
  // Initialize all buckets
  const board = {
    overdue: [],
    today: [],
    thisWeek: [],
    thisMonth: [],
    later: [],
    noDeadline: []
  };
  
  // Parse today's date
  const todayDate = parseDate(today);
  if (!todayDate) {
    // If today is invalid, put everything in noDeadline
    board.noDeadline = opportunities || [];
    return board;
  }
  
  // Get opportunities array
  const opps = Array.isArray(opportunities) ? opportunities : [];
  
  // Bucket each opportunity
  for (const opp of opps) {
    if (!opp || !opp.deadline) {
      board.noDeadline.push(opp);
      continue;
    }
    
    const deadlineDate = parseDate(opp.deadline);
    if (!deadlineDate) {
      board.noDeadline.push(opp);
      continue;
    }
    
    // Calculate days remaining
    const msPerDay = 24 * 60 * 60 * 1000;
    const daysRemaining = Math.round((deadlineDate - todayDate) / msPerDay);
    
    // Place in appropriate bucket
    if (daysRemaining < 0) {
      board.overdue.push(opp);
    } else if (daysRemaining === 0) {
      board.today.push(opp);
    } else if (daysRemaining <= 7) {
      board.thisWeek.push(opp);
    } else if (daysRemaining <= 30) {
      board.thisMonth.push(opp);
    } else {
      board.later.push(opp);
    }
  }
  
  // Sort within buckets
  sortBucket(board.overdue);
  sortBucket(board.today);
  sortBucket(board.thisWeek);
  sortBucket(board.thisMonth);
  sortBucket(board.later);
  sortBucket(board.noDeadline);
  
  return board;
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

/**
 * Sort opportunities within a bucket
 * - For deadline buckets: sort by deadline ascending, then score descending
 * - For noDeadline bucket: sort by score descending
 * @param {import('./model.js').Opportunity_Model[]} opportunities
 */
function sortBucket(opportunities) {
  opportunities.sort((a, b) => {
    // Both have deadlines
    if (a.deadline && b.deadline) {
      // First by deadline ascending
      const deadlineDiff = a.deadline.localeCompare(b.deadline);
      if (deadlineDiff !== 0) {
        return deadlineDiff;
      }
      // Then by score descending (treat undefined as 0)
      const scoreA = a.score ?? 0;
      const scoreB = b.score ?? 0;
      return scoreB - scoreA;
    }
    
    // Only a has deadline
    if (a.deadline) {
      return -1;
    }
    
    // Only b has deadline
    if (b.deadline) {
      return 1;
    }
    
    // Both have no deadline - sort by score descending (treat undefined as 0)
    const scoreA = a.score ?? 0;
    const scoreB = b.score ?? 0;
    return scoreB - scoreA;
  });
}
