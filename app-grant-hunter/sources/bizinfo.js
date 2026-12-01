// 기업마당 (bizinfo.go.kr) — the Korean government's public portal of support programs
// for small businesses. We read the public list page only (no login, no API key).
// Fixtures in ./fixtures are real list pages saved 2026-12-01.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

export const name = 'bizinfo';
export const defaults = { source: 'bizinfo', deadlineZone: 'Asia/Seoul' };

const UA = 'grimoire-kiroween/0.1 (+https://github.com/Dayoooun/grimoire-kiroween)';
const LIST = 'https://www.bizinfo.go.kr/sii/siia/selectSIIA200View.do?schEndAt=N&cpage=';
const DETAIL = 'https://www.bizinfo.go.kr/sii/siia/selectSIIA200Detail.do?pblancId=';
const REGIONS = ['서울', '부산', '대구', '인천', '광주', '대전', '울산', '세종', '경기', '강원', '충북', '충남', '전북', '전남', '경북', '경남', '제주'];
const REGION_EN = { 서울: 'Seoul', 부산: 'Busan', 대구: 'Daegu', 인천: 'Incheon', 광주: 'Gwangju', 대전: 'Daejeon', 울산: 'Ulsan', 세종: 'Sejong', 경기: 'Gyeonggi', 강원: 'Gangwon', 충북: 'Chungbuk', 충남: 'Chungnam', 전북: 'Jeonbuk', 전남: 'Jeonnam', 경북: 'Gyeongbuk', 경남: 'Gyeongnam', 제주: 'Jeju' };

const text = (html) => String(html ?? '')
  .replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
  .replace(/\s+/g, ' ').trim();

/** Ministry names of provincial governments (the 소관 column) -> region keys. */
const MINISTRY_REGION = [
  [/전남광주/, ['전남', '광주']],
  [/^서울/, ['서울']], [/^부산/, ['부산']], [/^대구/, ['대구']], [/^인천/, ['인천']], [/^광주/, ['광주']],
  [/^대전/, ['대전']], [/^울산/, ['울산']], [/^세종/, ['세종']], [/^경기/, ['경기']], [/^강원/, ['강원']],
  [/^충청북/, ['충북']], [/^충청남/, ['충남']], [/^전북|^전라북/, ['전북']], [/^전라남|^전남/, ['전남']],
  [/^경상북/, ['경북']], [/^경상남/, ['경남']], [/^제주/, ['제주']],
];

/**
 * Region of a notice: the "[부산]" title prefix wins, else the provincial ministry column.
 * Central ministries (중소벤처기업부 …) mean nationwide -> null.
 * @returns {string[]|null}
 */
export function regionOf(title, ministry) {
  const fromTitle = REGIONS.find((r) => title.startsWith(`[${r}`));
  if (fromTitle) return [fromTitle];
  const hit = MINISTRY_REGION.find(([re]) => re.test(ministry ?? ''));
  return hit ? hit[1] : null;
}

/** Words in the title that tell a founder what kind of help it is. */
const KINDS = [
  ['R&D', /R&D|기술개발|연구개발/],
  ['Funding', /사업화|지원금|자금|바우처|보조/],
  ['Export', /수출|해외|글로벌|전시회|박람회|MWC|CES/],
  ['Startup', /창업|스타트업|예비창업|초기/],
  ['Loan', /융자|대출|보증|정책자금/],
  ['Training', /교육|아카데미|멘토링|컨설팅|세미나/],
  ['Small shop', /소상공인|전통시장|골목|점포/],
  ['AI / Digital', /AI|인공지능|디지털|데이터|스마트|SW|소프트웨어/],
  ['Event', /행사|대회|공모전|경진|데모데이|IR/],
];

/**
 * Parse one bizinfo list page into raw Grimoire items.
 * Columns: no · category · title · period · ministry · agency · posted · views
 * @param {string} html
 */
export function parseList(html) {
  const body = html.slice(html.indexOf('<tbody>'), html.indexOf('</tbody>'));
  const out = [];
  for (const row of body.match(/<tr[\s\S]*?<\/tr>/g) ?? []) {
    const tds = [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => m[1]);
    const id = row.match(/pblancId=(PBLN_\d+)/)?.[1];
    if (tds.length < 7 || !id) continue;
    const title = text(tds[2]);
    const period = text(tds[3]);
    const dates = period.match(/(\d{4}-\d{2}-\d{2})\s*~\s*(\d{4}-\d{2}-\d{2})/);
    const ministry = text(tds[4]);
    const region = regionOf(title, ministry);
    const category = text(tds[1]);
    const kinds = KINDS.filter(([, re]) => re.test(title)).map(([k]) => k);
    out.push({
      id: `bizinfo:${id}`,
      title,
      url: DETAIL + id,
      org: [ministry, text(tds[5])].filter(Boolean).join(' · '),
      tags: [...new Set([category, ...kinds, region ? 'Regional' : 'Nationwide'].filter(Boolean))],
      // null for nationwide items: a region rule must never exclude them
      region: region ? region.map((r) => `${r} (${REGION_EN[r]})`).join(' / ') : null,
      deadline: dates ? dates[2] : null,
      summary: `${category} · 신청기간 ${period || '상시/미정'} · 소관 ${text(tds[4])} · 수행 ${text(tds[5])} · 등록 ${text(tds[6])}`,
    });
  }
  return out;
}

/** @param {{fixtures?: boolean, dir: string}} opts */
export async function fetch({ fixtures, dir }) {
  const items = [];
  for (let page = 1; page <= 10; page++) {
    let html;
    if (fixtures) {
      try { html = await readFile(join(dir, 'fixtures', `bizinfo-p${page}.html`), 'utf8'); } catch { break; }
    } else {
      if (page > 1) await new Promise((r) => setTimeout(r, 800));
      const res = await globalThis.fetch(LIST + page, { headers: { 'User-Agent': UA, 'Accept-Language': 'ko-KR,ko' } });
      if (!res.ok) throw new Error(`bizinfo page ${page}: HTTP ${res.status}`);
      html = await res.text();
    }
    const list = parseList(html);
    if (!list.length) break;
    items.push(...list);
  }
  return items;
}
