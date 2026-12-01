// Tests for board.js - Deadline bucketing and sorting

import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import fc from 'fast-check';
import { createBoard } from '../grimoire/core/board.js';
import { arbOpportunity, minimalOpportunity, assertDeepEqual } from '../grimoire/core/test-utils.js';

// Property 21: Board bucketing is a partition
test('Property 21: Board bucketing is a partition', () => {
  fc.assert(
    fc.property(
      fc.array(arbOpportunity),
      fc.date().map(d => d.toISOString().split('T')[0]),
      (opportunities, today) => {
        const board = createBoard(opportunities, today);
        
        // Count total opportunities
        const total = board.overdue.length + 
                      board.today.length + 
                      board.thisWeek.length + 
                      board.thisMonth.length + 
                      board.later.length + 
                      board.noDeadline.length;
        
        // Should equal input size
        assert.strictEqual(total, opportunities.length, 
          `Bucket count (${total}) should equal input size (${opportunities.length})`);
        
        // Check for duplicates by verifying each opportunity appears exactly once
        const allOpportunities = [
          ...board.overdue,
          ...board.today,
          ...board.thisWeek,
          ...board.thisMonth,
          ...board.later,
          ...board.noDeadline
        ];
        
        // Each opportunity should appear exactly once
        for (const opp of opportunities) {
          let count = 0;
          for (const bucketOpp of allOpportunities) {
            if (bucketOpp.id === opp.id) count++;
          }
          assert.strictEqual(count, 1, `Opportunity ${opp.id} should appear exactly once`);
        }
      }
    ),
    { numRuns: 50 }
  );
});

// Property 22: Board overdue bucket correctness
test('Property 22: Board overdue bucket correctness', () => {
  const today = '2026-10-31';
  
  // Opportunity with past deadline
  const opportunity1 = minimalOpportunity({ 
    id: 'past',
    deadline: '2026-10-15',
    score: 5
  });
  
  const result = createBoard([opportunity1], today);
  assert.strictEqual(result.overdue.length, 1);
  assert.strictEqual(result.overdue[0].id, 'past');
  assert.strictEqual(result.today.length, 0);
  assert.strictEqual(result.thisWeek.length, 0);
  assert.strictEqual(result.thisMonth.length, 0);
  assert.strictEqual(result.later.length, 0);
  assert.strictEqual(result.noDeadline.length, 0);
});

// Property 23: Board today bucket correctness
test('Property 23: Board today bucket correctness', () => {
  const today = '2026-10-31';
  
  const opportunity = minimalOpportunity({ 
    id: 'today',
    deadline: '2026-10-31',
    score: 5
  });
  
  const result = createBoard([opportunity], today);
  assert.strictEqual(result.today.length, 1);
  assert.strictEqual(result.today[0].id, 'today');
  assert.strictEqual(result.overdue.length, 0);
  assert.strictEqual(result.thisWeek.length, 0);
});

// Property 24: Board this-week bucket correctness
test('Property 24: Board this-week bucket correctness', () => {
  const today = '2026-10-31';
  
  // 3 days from today (within 7 days)
  const opportunity1 = minimalOpportunity({ 
    id: 'week1',
    deadline: '2026-11-03',
    score: 5
  });
  
  // 7 days from today (within 7 days, inclusive)
  const opportunity2 = minimalOpportunity({ 
    id: 'week2',
    deadline: '2026-11-07',
    score: 5
  });
  
  // 8 days from today (outside 7 days, so this-month)
  const opportunity3 = minimalOpportunity({ 
    id: 'later1',
    deadline: '2026-11-08',
    score: 5
  });
  
  const result = createBoard([opportunity1, opportunity2, opportunity3], today);
  
  assert.strictEqual(result.thisWeek.length, 2);
  assert.strictEqual(result.thisMonth.length, 1);
  
  assert.strictEqual(result.thisWeek[0].id, 'week1');
  assert.strictEqual(result.thisWeek[1].id, 'week2');
  assert.strictEqual(result.thisMonth[0].id, 'later1');
});

// Property 25: Board this-month bucket correctness
test('Property 25: Board this-month bucket correctness', () => {
  const today = '2026-10-31';
  
  // 15 days from today (8-30 days)
  const opportunity1 = minimalOpportunity({ 
    id: 'month1',
    deadline: '2026-11-15',
    score: 5
  });
  
  // 30 days from today (at boundary)
  const opportunity2 = minimalOpportunity({ 
    id: 'month2',
    deadline: '2026-11-30',
    score: 5
  });
  
  // 31 days from today (beyond 30 days)
  const opportunity3 = minimalOpportunity({ 
    id: 'later1',
    deadline: '2026-12-01',
    score: 5
  });
  
  const result = createBoard([opportunity1, opportunity2, opportunity3], today);
  
  assert.strictEqual(result.thisMonth.length, 2);
  assert.strictEqual(result.later.length, 1);
  
  assert.strictEqual(result.thisMonth[0].id, 'month1');
  assert.strictEqual(result.thisMonth[1].id, 'month2');
  assert.strictEqual(result.later[0].id, 'later1');
});

// Property 26: Board later bucket correctness
test('Property 26: Board later bucket correctness', () => {
  const today = '2026-10-31';
  
  // 45 days from today
  const opportunity = minimalOpportunity({ 
    id: 'later',
    deadline: '2026-12-15',
    score: 5
  });
  
  const result = createBoard([opportunity], today);
  assert.strictEqual(result.later.length, 1);
  assert.strictEqual(result.later[0].id, 'later');
  assert.strictEqual(result.thisMonth.length, 0);
});

// Property 27: Board no-deadline bucket correctness
test('Property 27: Board no-deadline bucket correctness', () => {
  const today = '2026-10-31';
  
  const opportunity = minimalOpportunity({ 
    id: 'no-deadline',
    deadline: null,
    score: 5
  });
  
  const result = createBoard([opportunity], today);
  assert.strictEqual(result.noDeadline.length, 1);
  assert.strictEqual(result.noDeadline[0].id, 'no-deadline');
  
  // Should not appear in any other bucket
  assert.strictEqual(result.overdue.length, 0);
  assert.strictEqual(result.today.length, 0);
  assert.strictEqual(result.thisWeek.length, 0);
});

// Property 28: Board sorting within deadline buckets
test('Property 28: Board sorting within deadline buckets', () => {
  const today = '2026-10-31';
  
  const opportunities = [
    minimalOpportunity({ id: 'third', deadline: '2026-11-05', score: 3 }),
    minimalOpportunity({ id: 'first', deadline: '2026-11-05', score: 10 }),
    minimalOpportunity({ id: 'second', deadline: '2026-11-05', score: 7 }),
    minimalOpportunity({ id: 'earlier', deadline: '2026-11-02', score: 1 })
  ];
  
  const result = createBoard(opportunities, today);
  
  // Should be sorted by deadline ascending, then score descending
  // First: earlier (Nov 2)
  // Then: first, second, third (Nov 5, sorted by score desc: 10, 7, 3)
  assert.strictEqual(result.thisWeek.length, 4);
  assert.strictEqual(result.thisWeek[0].id, 'earlier');
  assert.strictEqual(result.thisWeek[1].id, 'first');
  assert.strictEqual(result.thisWeek[2].id, 'second');
  assert.strictEqual(result.thisWeek[3].id, 'third');
});

// Property 29: Board sorting within no-deadline bucket
test('Property 29: Board sorting within no-deadline bucket', () => {
  const today = '2026-10-31';
  
  const opportunities = [
    minimalOpportunity({ id: 'low', deadline: null, score: 1 }),
    minimalOpportunity({ id: 'high', deadline: null, score: 10 }),
    minimalOpportunity({ id: 'medium', deadline: null, score: 5 })
  ];
  
  const result = createBoard(opportunities, today);
  
  // Should be sorted by score descending
  assert.strictEqual(result.noDeadline.length, 3);
  assert.strictEqual(result.noDeadline[0].id, 'high');
  assert.strictEqual(result.noDeadline[1].id, 'medium');
  assert.strictEqual(result.noDeadline[2].id, 'low');
});

// Unit tests for specific scenarios
test('createBoard: handles empty array', () => {
  const result = createBoard([], '2026-10-31');
  assert.strictEqual(result.overdue.length, 0);
  assert.strictEqual(result.today.length, 0);
  assert.strictEqual(result.thisWeek.length, 0);
  assert.strictEqual(result.thisMonth.length, 0);
  assert.strictEqual(result.later.length, 0);
  assert.strictEqual(result.noDeadline.length, 0);
});

test('createBoard: handles null input', () => {
  const result = createBoard(null, '2026-10-31');
  assert.strictEqual(result.overdue.length, 0);
  assert.strictEqual(result.today.length, 0);
  assert.strictEqual(result.thisWeek.length, 0);
  assert.strictEqual(result.thisMonth.length, 0);
  assert.strictEqual(result.later.length, 0);
  assert.strictEqual(result.noDeadline.length, 0);
});

test('createBoard: handles deadline before today', () => {
  const today = '2026-10-31';
  const opportunities = [
    minimalOpportunity({ id: 'day1', deadline: '2026-10-30', score: 5 }),
    minimalOpportunity({ id: 'week1', deadline: '2026-10-24', score: 3 })
  ];
  
  const result = createBoard(opportunities, today);
  assert.strictEqual(result.overdue.length, 2);
  // Should be sorted by deadline ascending
  assert.strictEqual(result.overdue[0].id, 'week1');
  assert.strictEqual(result.overdue[1].id, 'day1');
});

test('createBoard: sorts within overdue bucket', () => {
  const today = '2026-10-31';
  const opportunities = [
    minimalOpportunity({ id: 'late-past', deadline: '2026-10-15', score: 10 }),
    minimalOpportunity({ id: 'early-past', deadline: '2026-10-01', score: 5 })
  ];
  
  const result = createBoard(opportunities, today);
  assert.strictEqual(result.overdue.length, 2);
  // Should be sorted by deadline ascending
  assert.strictEqual(result.overdue[0].id, 'early-past');
  assert.strictEqual(result.overdue[1].id, 'late-past');
});

test('createBoard: handles deadline exactly 7 days out', () => {
  const today = '2026-10-31';
  const opportunities = [
    minimalOpportunity({ id: 'exactly-7', deadline: '2026-11-07', score: 5 })
  ];
  
  const result = createBoard(opportunities, today);
  assert.strictEqual(result.thisWeek.length, 1);
});

test('createBoard: handles deadline exactly 8 days out', () => {
  const today = '2026-10-31';
  const opportunities = [
    minimalOpportunity({ id: 'exactly-8', deadline: '2026-11-08', score: 5 })
  ];
  
  const result = createBoard(opportunities, today);
  assert.strictEqual(result.thisMonth.length, 1);
});

test('createBoard: handles deadline exactly 30 days out', () => {
  const today = '2026-10-31';
  const opportunities = [
    minimalOpportunity({ id: 'exactly-30', deadline: '2026-11-30', score: 5 })
  ];
  
  const result = createBoard(opportunities, today);
  assert.strictEqual(result.thisMonth.length, 1);
});

test('createBoard: handles deadline exactly 31 days out', () => {
  const today = '2026-10-31';
  const opportunities = [
    minimalOpportunity({ id: 'exactly-31', deadline: '2026-12-01', score: 5 })
  ];
  
  const result = createBoard(opportunities, today);
  assert.strictEqual(result.later.length, 1);
});

test('createBoard: handles invalid dates', () => {
  const today = '2026-10-31';
  const opportunities = [
    minimalOpportunity({ id: 'invalid', deadline: 'not-a-date', score: 5 }),
    minimalOpportunity({ id: 'null', deadline: null, score: 3 })
  ];
  
  const result = createBoard(opportunities, today);
  assert.strictEqual(result.noDeadline.length, 2);
});

test('createBoard: handles missing score field', () => {
  const today = '2026-10-31';
  const opportunities = [
    minimalOpportunity({ id: 'no-score', deadline: '2026-11-05', score: undefined }),
    minimalOpportunity({ id: 'with-score', deadline: '2026-11-05', score: 5 })
  ];
  
  const result = createBoard(opportunities, today);
  assert.strictEqual(result.thisWeek.length, 2);
  // Same deadline: score descending, undefined score counts as 0
  assert.strictEqual(result.thisWeek[0].id, 'with-score');
  assert.strictEqual(result.thisWeek[1].id, 'no-score');
});

test('createBoard: complex scenario with mixed opportunities', () => {
  const today = '2026-10-31';
  const opportunities = [
    // Overdue
    minimalOpportunity({ id: 'overdue-1', deadline: '2026-10-15', score: 5 }),
    minimalOpportunity({ id: 'overdue-2', deadline: '2026-10-01', score: 10 }),
    
    // Today
    minimalOpportunity({ id: 'today-1', deadline: '2026-10-31', score: 7 }),
    
    // This week
    minimalOpportunity({ id: 'week-1', deadline: '2026-11-03', score: 3 }),
    minimalOpportunity({ id: 'week-2', deadline: '2026-11-05', score: 8 }),
    
    // This month
    minimalOpportunity({ id: 'month-1', deadline: '2026-11-15', score: 12 }),
    minimalOpportunity({ id: 'month-2', deadline: '2026-11-30', score: 2 }),
    
    // Later
    minimalOpportunity({ id: 'later-1', deadline: '2027-01-15', score: 15 }),
    
    // No deadline
    minimalOpportunity({ id: 'no-deadline-1', deadline: null, score: 20 }),
    minimalOpportunity({ id: 'no-deadline-2', deadline: null, score: 1 })
  ];
  
  const result = createBoard(opportunities, today);
  
  // Check counts
  assert.strictEqual(result.overdue.length, 2);
  assert.strictEqual(result.today.length, 1);
  assert.strictEqual(result.thisWeek.length, 2);
  assert.strictEqual(result.thisMonth.length, 2);
  assert.strictEqual(result.later.length, 1);
  assert.strictEqual(result.noDeadline.length, 2);
  
  // Verify sorting within buckets
  assert.strictEqual(result.overdue[0].id, 'overdue-2'); // Oct 1 before Oct 15
  assert.strictEqual(result.overdue[1].id, 'overdue-1');
  
  assert.strictEqual(result.thisWeek[0].id, 'week-1'); // Nov 3 before Nov 5
  assert.strictEqual(result.thisWeek[1].id, 'week-2');
  
  assert.strictEqual(result.noDeadline[0].id, 'no-deadline-1'); // Score 20 before 1
  assert.strictEqual(result.noDeadline[1].id, 'no-deadline-2');
});
