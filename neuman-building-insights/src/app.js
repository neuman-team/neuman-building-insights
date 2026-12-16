import { runPipeline, summaryCSV, summaryRows, SUMMARY_COLS, activeRows, soldRows, rowsToTSV, ACTIVE_COLS, SOLD_COLS, disclaimerFor, lintText } from './pipeline.js';
import { FIELDS } from './columns.js';
import { usd } from './insights.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const state = {
  text: '', fileName: '', config: null, settings: null, result: null,
  mappingOverride: {}, excluded: new Set(), overrides: {}, filter: '', asOf: '',
};

async function boot() {
  [state.config, state.settings] = await Promise.all([
    fetch('config/buildings.json').then((r) => r.json()),
    fetch('config/settings.json').then((r) => r.json()),
  ]);
  try {
    const saved = JSON.parse(localStorage.getItem('nbi.config') || 'null');
    if (saved?.buildings) state.config = saved;
  } catch { /* storage may be unavailable */ }
  $('#cfg').value = JSON.stringify(state.config, null, 2);
  $('#months').value = state.settings.windowMonths;
  $('#zip').value = state.settings.zip;

  const drop = $('#drop');
  $('#pick').onclick = () => $('#file').click();
  $('#file').onchange = (e) => e.target.files[0] && load(e.target.files[0]);
  drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('over'); };
  drop.ondragleave = () => drop.classList.remove('over');
  drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove('over'); e.dataTransfer.files[0] && load(e.dataTransfer.files[0]); };
  $('#sample').onclick = async () => {
    state.text = await fetch('sample/grande-fixture.csv').then((r) => r.text());
    state.fileName = 'grande-fixture.csv';
    reset(); run();
  };
  $('#filter').oninput = (e) => { state.filter = e.target.value.toLowerCase(); renderCards(); };
  $('#asof').onchange = (e) => { state.asOf = e.target.value; run(); };
  $('#months').onchange = (e) => { state.settings.windowMonths = +e.target.value || 6; run(); };
  $('#zip').onchange = (e) => { state.settings.zip = e.target.value.trim(); run(); };
  $('#dl-csv').onclick = () => download('building-insights.csv', summaryCSV(state.result, state.overrides), 'text/csv');
  $('#dl-json').onclick = () => download('building-insights.json', JSON.stringify(summaryRows(state.result, state.overrides), null, 2), 'application/json');
  $('#copy-all').onclick = () => copy(state.result.buildings.map((b) => { const t = current(b); return `${b.name}\n${t.headline}\n${t.body}`; }).join('\n\n'), $('#copy-all'));
  $('#cfg-apply').onclick = () => {
    try {
      const c = JSON.parse($('#cfg').value);
      if (!Array.isArray(c.buildings)) throw new Error('Needs a "buildings" array.');
      state.config = c; $('#cfg-err').textContent = '';
      try { localStorage.setItem('nbi.config', JSON.stringify(c)); } catch { /* ignore */ }
      if (state.text) run();
    } catch (e) { $('#cfg-err').textContent = 'Invalid JSON: ' + e.message; }
  };
  $('#cfg-dl').onclick = () => download('buildings.json', $('#cfg').value, 'application/json');
  $('#cards').addEventListener('click', onCardClick);
  $('#cards').addEventListener('input', onCardInput);
  $('#cards').addEventListener('change', onCardChange);
}

function reset() { state.excluded = new Set(); state.overrides = {}; state.mappingOverride = {}; }
async function load(file) { state.text = await file.text(); state.fileName = file.name; reset(); run(); }

function run() {
  try {
    state.result = runPipeline(state.text, {
      config: state.config, settings: state.settings, mapping: state.mappingOverride,
      asOf: state.asOf || undefined, excluded: state.excluded,
    });
  } catch (e) {
    $('#results').hidden = false;
    $('#summary').innerHTML = `<div class="note warn">Could not read that file: ${esc(e.message)}</div>`;
    return;
  }
  $('#results').hidden = false;
  renderSummary(); renderMapping(); renderCards();
}

function renderSummary() {
  const r = state.result;
  const flagged = r.buildings.filter((b) => b.flags.length).length;
  $('#summary').innerHTML = [
    ['Rows read', r.counts.rows], ['Closed in window', r.counts.closed], ['Active', r.counts.active],
    ['Buildings', r.buildings.length], ['Need review', flagged],
    ['Window', `${r.windowText.start} to ${r.windowText.end}`],
  ].map(([k, v]) => `<div class="stat"><b>${esc(v)}</b><span>${k}</span></div>`).join('');
  const notes = [];
  if (r.missing.length) notes.push(`<div class="note warn">Couldn't find a column for: ${esc(r.missing.join(', '))}. Set it under Settings and column mapping.</div>`);
  r.notes.forEach((n) => notes.push(`<div class="note">${esc(n)}</div>`));
  if (r.empty.length) notes.push(`<div class="note">No activity this window for: ${esc(r.empty.join(', '))}.</div>`);
  $('#notes').innerHTML = notes.join('');
}

function renderMapping() {
  const r = state.result;
  $('#mapping').innerHTML = Object.entries(FIELDS).map(([f, { label }]) => `
    <label>${label}<select data-map="${f}"><option value="">(none)</option>
      ${r.headers.map((h) => `<option ${r.mapping[f] === h ? 'selected' : ''}>${esc(h)}</option>`).join('')}
    </select></label>`).join('');
  $('#mapping').onchange = (e) => {
    const f = e.target.dataset.map; if (!f) return;
    state.mappingOverride[f] = e.target.value || undefined;
    if (!e.target.value) delete state.mappingOverride[f];
    run();
  };
}

// The text currently shown for a building: user edits win, otherwise the chosen candidate.
function current(b) {
  const o = state.overrides[b.name] || {};
  const cand = o.kind ? b.candidates.find((c) => c.kind === o.kind) : b.chosen;
  const base = cand || b.chosen || { headline: '', body: '' };
  return { headline: o.headline ?? base.headline, body: o.body ?? base.body, kind: cand?.kind };
}

function renderCards() {
  const r = state.result; if (!r) return;
  const html = r.buildings.filter((b) => !state.filter || b.name.toLowerCase().includes(state.filter)).map((b) => {
    const t = current(b);
    const s = b.stats;
    const disc = disclaimerFor(state.settings, b.name, r.windowText);
    const arows = activeRows(b, state.excluded);
    const srows = soldRows(b);
    const tbl = (rows, cols) => `<table><thead><tr><th></th>${cols.map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>
      ${rows.map((x) => `<tr class="${state.excluded.has(x.key) ? 'off' : ''} ${x.flags.some((f) => /vs list/.test(f)) ? 'flagged' : ''}" title="${esc(x.flags.join(' '))}">
        <td><input type="checkbox" data-excl="${esc(x.key)}" ${state.excluded.has(x.key) ? '' : 'checked'} title="Include in stats"></td>
        ${cols.map((c) => `<td>${esc(x[c])}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
    return `<article class="card" data-b="${esc(b.name)}">
      <header><h3>${esc(b.name)}</h3><div class="chips">
        <span class="chip">${s.closedCount} sold</span><span class="chip">${s.activeCount} active</span>
        ${s.compared ? `<span class="chip">${s.below}/${s.compared} below ask</span>` : ''}
        ${b.flags.length ? `<span class="chip warn">${b.flags.length} to review</span>` : ''}
      </div></header>
      <div class="insight">
        <div class="row"><label>Angle</label>
          <select data-angle>${b.candidates.map((c) => `<option value="${c.kind}" ${c.kind === t.kind ? 'selected' : ''}>${esc(c.angle)}</option>`).join('')}</select></div>
        <input class="headline" data-headline value="${esc(t.headline)}" aria-label="Headline">
        <textarea class="body" data-body rows="3" aria-label="Insight text">${esc(t.body)}</textarea>
        <div class="lint" data-lint>${lintHtml(b, t)}</div>
        <div class="btns">
          <button class="btn" data-act="copy-insight">Copy insight</button>
          <button class="btn ghost" data-act="copy-tables">Copy tables</button>
          <button class="btn ghost" data-act="copy-all">Copy full block</button>
        </div>
      </div>
      <details><summary>Supporting numbers</summary><div class="facts">
        ${fact('Median sold price', s.medianClose && usd(s.medianClose))}
        ${fact('Median % of list', s.medianSaleToList && (s.medianSaleToList * 100).toFixed(1) + '%')}
        ${fact('Median days on market', s.medianDom != null && Math.round(s.medianDom))}
        ${fact('Median $/SF (sold)', s.medianPpsf && usd(s.medianPpsf))}
        ${fact('Downtown median $/SF', r.bench.medianPpsf && usd(r.bench.medianPpsf))}
        ${fact('Months of supply', s.monthsOfSupply != null && s.monthsOfSupply.toFixed(1))}
        ${fact('Sold below / at / above', s.compared ? `${s.below} / ${s.at} / ${s.above}` : '')}
      </div></details>
      <details open><summary>Active (${arows.length}) and sold (${srows.length}). Untick a row to leave it out of the stats.</summary>
        <h4>Active</h4>${tbl(arows, ACTIVE_COLS)}<h4>Sold</h4>${tbl(srows, SOLD_COLS)}
        <p class="disclaimer">${esc(disc)}</p></details>
    </article>`;
  });
  $('#cards').innerHTML = html.join('') || '<p class="muted">No buildings match.</p>';
}
const fact = (k, v) => (v ? `<div><b>${esc(v)}</b>${k}</div>` : '');

function lintHtml(b, t) {
  const items = [...b.flags, ...lintText(`${t.headline} ${t.body}`, { ownName: b.name, allNames: b.names, stats: b.stats })];
  return items.map((w) => `<div class="warn-item">${esc(w)}</div>`).join('');
}

const bOf = (el) => state.result.buildings.find((x) => x.name === el.closest('.card').dataset.b);

function onCardInput(e) {
  const card = e.target.closest('.card'); if (!card) return;
  const b = bOf(e.target);
  const o = (state.overrides[b.name] ||= {});
  if (e.target.matches('[data-headline]')) o.headline = e.target.value;
  if (e.target.matches('[data-body]')) o.body = e.target.value;
  const t = { headline: card.querySelector('[data-headline]').value, body: card.querySelector('[data-body]').value };
  card.querySelector('[data-lint]').innerHTML = lintHtml(b, t);
}
function onCardChange(e) {
  if (e.target.matches('[data-angle]')) {
    const b = bOf(e.target);
    state.overrides[b.name] = { kind: e.target.value }; // new angle discards hand edits
    renderCards();
  }
  if (e.target.matches('[data-excl]')) {
    const k = e.target.dataset.excl;
    e.target.checked ? state.excluded.delete(k) : state.excluded.add(k);
    run();
  }
}
function onCardClick(e) {
  const btn = e.target.closest('[data-act]'); if (!btn) return;
  const b = bOf(btn); const t = current(b); const r = state.result;
  const tables = `ACTIVE\n${rowsToTSV(activeRows(b, state.excluded), ACTIVE_COLS)}\n\nSOLD\n${rowsToTSV(soldRows(b), SOLD_COLS)}`;
  const act = btn.dataset.act;
  if (act === 'copy-insight') copy(`${t.headline}\n${t.body}`, btn);
  if (act === 'copy-tables') copy(tables, btn);
  if (act === 'copy-all') copy(`${t.headline}\n${t.body}\n\n${tables}\n\n${disclaimerFor(state.settings, b.name, r.windowText)}`, btn);
}

async function copy(text, btn) {
  try { await navigator.clipboard.writeText(text); }
  catch { const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); }
  const old = btn.textContent; btn.textContent = 'Copied'; setTimeout(() => (btn.textContent = old), 1200);
}
function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

boot();
