// Grimoire UI shell. Shared by every app; an app's index.html calls mount(config).
// Loads data/opportunities.json + rules.yaml, then re-judges in the browser whenever
// the reader edits the profile, using the same core modules as the build.
import { parseRules } from '../core/rules.js';
import { judge } from '../core/judge.js';
import { createBoard } from '../core/board.js';

const BUCKETS = [
  ['today', 'Due today'],
  ['thisWeek', 'This week'],
  ['thisMonth', 'This month'],
  ['later', 'Later'],
  ['noDeadline', 'Rolling / no deadline'],
  ['overdue', 'Closed'],
];
const VERDICTS = ['recommend', 'maybe', 'excluded'];
const VERDICT_LABEL = { recommend: 'Summoned', maybe: 'Lurking', excluded: 'Banished' };

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const todayLocal = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const daysLeft = (deadline, today) =>
  deadline ? Math.round((Date.parse(deadline + 'T00:00:00Z') - Date.parse(today + 'T00:00:00Z')) / 864e5) : null;

/**
 * Mount the app into document.body.
 * @param {{name:string,title:string,tagline:string,lang?:string,theme?:Record<string,string>,
 *          profileFields:{key:string,label:string,type:'select'|'text'|'number',options?:string[],help?:string}[],
 *          defaultProfile:Record<string,any>, labels?:Record<string,string>}} config
 */
export async function mount(config) {
  document.documentElement.lang = config.lang ?? 'en';
  for (const [k, v] of Object.entries(config.theme ?? {})) document.documentElement.style.setProperty(`--${k}`, v);
  document.title = config.title;

  const [data, rulesText] = await Promise.all([
    fetch('data/opportunities.json').then((r) => r.json()),
    fetch('rules.yaml').then((r) => r.text()),
  ]);
  const { rules } = parseRules(rulesText);
  const today = todayLocal();
  const storeKey = `grimoire:${config.name}:profile`;
  const state = {
    profile: { ...config.defaultProfile, ...JSON.parse(localStorage.getItem(storeKey) ?? '{}') },
    verdicts: new Set(['recommend', 'maybe']),
    query: '',
    tag: '',
    open: null,
  };
  const tags = [...new Set(data.opportunities.flatMap((o) => o.tags ?? []))].sort();

  document.body.innerHTML = `
    <header class="top">
      <div class="brand"><span class="ghost" aria-hidden="true"></span>
        <div><h1>${esc(config.title)}</h1><p>${esc(config.tagline)}</p></div></div>
      <div class="meta" id="meta"></div>
    </header>
    <main class="layout">
      <aside class="panel" aria-label="Your profile">
        <h2>Your profile</h2>
        <p class="hint">Every verdict is re-cast in your browser as you change these.</p>
        <form id="profile"></form>
        <h2>Filter</h2>
        <div class="chips" id="verdicts" role="group" aria-label="Verdict"></div>
        <label class="field"><span>Search</span><input id="q" type="search" placeholder="title, organizer, summary"></label>
        <label class="field"><span>Tag</span><select id="tag"><option value="">All tags</option>
          ${tags.map((t) => `<option>${esc(t)}</option>`).join('')}</select></label>
      </aside>
      <section id="board" class="board" aria-live="polite"></section>
    </main>
    <div id="drawer" class="drawer" hidden></div>
    <footer class="foot">Built with the Grimoire template · data generated ${esc(data.generatedAt.slice(0, 16).replace('T', ' '))} UTC · <a href="${esc(config.repo ?? '#')}">source</a></footer>`;

  const form = document.getElementById('profile');
  form.innerHTML = config.profileFields.map((f) => {
    const v = state.profile[f.key] ?? '';
    const input = f.type === 'select'
      ? `<select name="${f.key}">${f.options.map((o) => `<option ${String(o) === String(v) ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`
      : `<input name="${f.key}" type="${f.type}" value="${esc(v)}">`;
    return `<label class="field"><span>${esc(f.label)}</span>${input}${f.help ? `<small>${esc(f.help)}</small>` : ''}</label>`;
  }).join('');
  form.addEventListener('input', (e) => {
    const f = config.profileFields.find((x) => x.key === e.target.name);
    state.profile[e.target.name] = f?.type === 'number' ? Number(e.target.value) : e.target.value;
    localStorage.setItem(storeKey, JSON.stringify(state.profile));
    render();
  });

  const chips = document.getElementById('verdicts');
  chips.innerHTML = VERDICTS.map((v) => `<button type="button" class="chip v-${v}" data-v="${v}">${VERDICT_LABEL[v]}</button>`).join('');
  chips.addEventListener('click', (e) => {
    const v = e.target.dataset?.v;
    if (!v) return;
    state.verdicts.has(v) ? state.verdicts.delete(v) : state.verdicts.add(v);
    render();
  });
  document.getElementById('q').addEventListener('input', (e) => { state.query = e.target.value.toLowerCase(); render(); });
  document.getElementById('tag').addEventListener('change', (e) => { state.tag = e.target.value; render(); });

  const drawer = document.getElementById('drawer');
  const closeDrawer = () => { drawer.hidden = true; state.open = null; };
  drawer.addEventListener('click', (e) => { if (e.target === drawer || e.target.dataset.close) closeDrawer(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeDrawer(); });

  const board = document.getElementById('board');
  board.addEventListener('click', (e) => {
    const card = e.target.closest('[data-id]');
    if (card) openDrawer(card.dataset.id);
  });
  board.addEventListener('keydown', (e) => {
    const card = e.target.closest('[data-id]');
    if (card && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openDrawer(card.dataset.id); }
  });

  let judged = [];
  function render() {
    judged = data.opportunities.map((o) => ({ ...o, ...judge(o, rules, state.profile, today) }));
    const counts = Object.fromEntries(VERDICTS.map((v) => [v, judged.filter((o) => o.verdict === v).length]));
    document.getElementById('meta').innerHTML = VERDICTS
      .map((v) => `<span class="stat v-${v}"><b>${counts[v]}</b> ${VERDICT_LABEL[v]}</span>`).join('');
    for (const b of chips.children) b.setAttribute('aria-pressed', state.verdicts.has(b.dataset.v));

    const visible = judged.filter((o) =>
      state.verdicts.has(o.verdict) &&
      (!state.tag || (o.tags ?? []).includes(state.tag)) &&
      (!state.query || `${o.title} ${o.org} ${o.summary}`.toLowerCase().includes(state.query)));
    const buckets = createBoard(visible, today);

    board.innerHTML = visible.length ? BUCKETS.filter(([k]) => buckets[k].length).map(([k, label]) => `
      <details class="bucket b-${k}" ${k === 'overdue' ? '' : 'open'}>
        <summary><h2>${label}</h2><span class="count">${buckets[k].length}</span></summary>
        <ul class="cards">${buckets[k].map(card).join('')}</ul>
      </details>`).join('') : `<p class="empty">Nothing rises from the grave with these filters.</p>`;
  }

  function card(o) {
    const d = daysLeft(o.deadline, today);
    const due = d === null ? 'rolling' : d < 0 ? 'closed' : d === 0 ? 'today' : `D-${d}`;
    return `<li class="card v-${o.verdict}" data-id="${esc(o.id)}" tabindex="0" role="button" aria-label="${esc(o.title)}">
      <div class="row"><span class="badge v-${o.verdict}">${VERDICT_LABEL[o.verdict]}</span><span class="due ${d !== null && d <= 3 && d >= 0 ? 'hot' : ''}">${due}</span></div>
      <h3>${esc(o.title)}</h3>
      <p class="org">${esc(o.org)}${o.region ? ` · ${esc(o.region)}` : ''}</p>
      ${o.prize || o.amountText ? `<p class="prize">${esc(o.prize ?? o.amountText)}</p>` : ''}
      <p class="why">${o.fired.length ? esc(headline(o).reason) + (o.fired.length > 1 ? ` <span class="more">+${o.fired.length - 1}</span>` : '') : 'No rule matched'}</p>
    </li>`;
  }

  /** The one reason worth a card: the exclusion, else the heaviest boost, else the first flag. */
  function headline(o) {
    return o.fired.find((f) => f.effect === 'exclude')
      ?? [...o.fired].filter((f) => f.effect === 'boost').sort((a, b) => b.weight - a.weight)[0]
      ?? o.fired[0];
  }

  function openDrawer(id) {
    const o = judged.find((x) => x.id === id);
    if (!o) return;
    const d = daysLeft(o.deadline, today);
    drawer.innerHTML = `<article class="sheet" role="dialog" aria-modal="true" aria-label="${esc(o.title)}">
      <button class="x" data-close="1" aria-label="Close">×</button>
      <span class="badge v-${o.verdict}">${VERDICT_LABEL[o.verdict]} · score ${o.score}</span>
      <h2>${esc(o.title)}</h2>
      <dl>
        <dt>Organizer</dt><dd>${esc(o.org) || '—'}</dd>
        <dt>Deadline</dt><dd>${o.deadline ? `${esc(o.deadline)} (${esc(o.deadlineZone)})${d !== null ? ` · ${d < 0 ? 'closed' : d === 0 ? 'today' : d + ' days left'}` : ''}` : 'rolling'}</dd>
        ${o.region ? `<dt>Region</dt><dd>${esc(o.region)}</dd>` : ''}
        ${o.prize ? `<dt>Prize</dt><dd>${esc(o.prize)}</dd>` : ''}
        ${o.amountText ? `<dt>Support</dt><dd>${esc(o.amountText)}</dd>` : ''}
        ${o.tags?.length ? `<dt>Tags</dt><dd>${o.tags.map(esc).join(', ')}</dd>` : ''}
      </dl>
      ${o.summary ? `<p class="summary">${esc(o.summary)}</p>` : ''}
      <h3>Why this verdict</h3>
      <ol class="fired">${o.fired.length ? o.fired.map((f) => `<li class="e-${f.effect}"><code>${esc(f.id)}</code> <b>${f.effect}${f.effect === 'boost' ? ' +' + f.weight : ''}</b><br>${esc(f.reason)}</li>`).join('') : '<li>No rule matched this item.</li>'}</ol>
      <a class="go" href="${esc(o.url)}" target="_blank" rel="noopener">Open the original notice ↗</a>
    </article>`;
    drawer.hidden = false;
    drawer.querySelector('.x').focus();
  }

  render();
}
