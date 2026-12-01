// Devpost public hackathon list (the JSON behind devpost.com/hackathons).
// No login, no cookies. Fixtures in ./fixtures are real responses saved 2026-12-01.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

export const name = 'devpost';
export const defaults = { source: 'devpost', deadlineZone: 'America/Los_Angeles', org: 'Devpost' };

const UA = 'grimoire-kiroween/0.1 (+https://github.com/Dayoooun/grimoire-kiroween)';
const URL = 'https://devpost.com/api/hackathons?status[]=open&status[]=upcoming&per_page=40&page=';
const MONTHS = { Jan: 1, Feb: 2, Mar: 3, Apr: 4, May: 5, Jun: 6, Jul: 7, Aug: 8, Sep: 9, Oct: 10, Nov: 11, Dec: 12 };
const pad = (n) => String(n).padStart(2, '0');

/**
 * "Oct 30 - Dec 04, 2026" | "Nov 18, 2026 - Feb 01, 2027" | "Dec 05, 2026" -> {start, end}
 * Devpost shows the submission window; the end date is the deadline.
 * @param {string} s
 */
export function parsePeriod(s) {
  const parts = String(s ?? '').split(' - ').map((p) => p.trim());
  const parse = (p, fallbackYear) => {
    const m = p.match(/^([A-Z][a-z]{2}) (\d{1,2})(?:, (\d{4}))?$/);
    if (!m || !MONTHS[m[1]]) return null;
    return { y: m[3] ? Number(m[3]) : fallbackYear, mo: MONTHS[m[1]], d: Number(m[2]) };
  };
  const endRaw = parse(parts[parts.length - 1], null);
  if (!endRaw?.y) return { start: null, end: null };
  const startRaw = parts.length > 1 ? parse(parts[0], endRaw.y) : endRaw;
  if (startRaw && !/\d{4}/.test(parts[0]) && startRaw.mo > endRaw.mo) startRaw.y = endRaw.y - 1;
  const iso = (x) => (x ? `${x.y}-${pad(x.mo)}-${pad(x.d)}` : null);
  return { start: iso(startRaw), end: iso(endRaw) };
}

const strip = (html) => String(html ?? '').replace(/<[^>]+>/g, '').trim();

/** Map one Devpost API record to a raw Grimoire item. */
export function toRaw(h) {
  const { end } = parsePeriod(h.submission_period_dates);
  const location = h.displayed_location?.location ?? null;
  const online = location === 'Online';
  const prize = strip(h.prize_amount);
  const usd = Number(prize.replace(/[^0-9]/g, '')) || 0;
  const tier = usd >= 50000 ? 'Prize $50k+' : usd >= 10000 ? 'Prize $10k+' : usd > 0 ? 'Prize < $10k' : 'No cash prize';
  return {
    id: `devpost:${h.id}`,
    title: h.title,
    url: h.url,
    org: h.organization_name || 'Devpost',
    tags: [...(h.themes ?? []).map((t) => t.name), online ? 'Online' : 'In-person', online ? 'Remote-friendly' : 'Needs travel', h.open_state === 'open' ? 'Open now' : 'Upcoming', tier,
      ...(h.invite_only ? ['Invite only'] : [])],
    region: online ? 'Online' : location,
    deadline: end,
    prize: prize && prize !== '$0' ? `${prize} in prizes` : null,
    summary: [
      `Submission window: ${h.submission_period_dates}.`,
      `${h.registrations_count ?? 0} registered.`,
      h.invite_only ? `Invite only: ${strip(h.eligibility_requirement_invite_only_description)}` : '',
    ].filter(Boolean).join(' '),
  };
}

/** @param {{fixtures?: boolean, dir: string}} opts */
export async function fetch({ fixtures, dir }) {
  const pages = [];
  for (let page = 1; page <= 10; page++) {
    let json;
    if (fixtures) {
      try { json = JSON.parse(await readFile(join(dir, 'fixtures', `devpost-p${page}.json`), 'utf8')); } catch { break; }
    } else {
      if (page > 1) await new Promise((r) => setTimeout(r, 800));
      const res = await globalThis.fetch(URL + page, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
      if (!res.ok) throw new Error(`devpost page ${page}: HTTP ${res.status}`);
      json = await res.json();
    }
    const list = json.hackathons ?? [];
    pages.push(...list);
    if (!list.length || pages.length >= (json.meta?.total_count ?? Infinity)) break;
  }
  return pages.map(toRaw);
}
