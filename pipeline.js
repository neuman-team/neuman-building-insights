import { parseCSV, toCSV } from './csv.js';
import { detectColumns, missingEssentials } from './columns.js';
import { normalizeRecords, addMonths, fmtDate, parseDate } from './normalize.js';
import { assignBuildings, allBuildingNames } from './buildings.js';
import { computeStats } from './stats.js';
import { buildCandidates, lintText, usd } from './insights.js';

/**
 * Full run: CSV text -> per-building insights.
 * options: { config, settings, mapping?, asOf?: 'YYYY-MM-DD'|'MM/DD/YYYY', excluded?: Set<string> }
 */
export function runPipeline(text, options) {
  const { config, settings } = options;
  const excluded = options.excluded || new Set();
  const { headers, records } = parseCSV(text);
  const mapping = { ...detectColumns(headers), ...(options.mapping || {}) };
  const missing = missingEssentials(mapping);
  const notes = [];

  let listings = normalizeRecords(records, mapping);
  if (settings.zip && mapping.zip) {
    const before = listings.length;
    listings = listings.filter((l) => String(l.zip).startsWith(settings.zip));
    if (before !== listings.length) notes.push(`Dropped ${before - listings.length} rows outside ZIP ${settings.zip}.`);
  }

  // Duplicate MLS numbers (same listing exported twice)
  const seen = new Set();
  listings = listings.filter((l) => {
    if (!l.mls) return true;
    const k = `${l.mls}|${l.cls}`;
    if (seen.has(k)) { notes.push(`Duplicate MLS # ${l.mls} ignored.`); return false; }
    seen.add(k);
    return true;
  });

  // As-of date: override, else the latest date in the file
  const dates = listings.flatMap((l) => [l.closeDate, l.listDate]).filter(Boolean);
  const asOf = options.asOf ? parseDate(options.asOf) : dates.length ? new Date(Math.max(...dates)) : new Date();
  const windowMonths = settings.windowMonths;
  const windowStart = addMonths(asOf, -windowMonths);

  const active = listings.filter((l) => l.cls === 'active');
  const closedAll = listings.filter((l) => l.cls === 'closed');
  const closed = closedAll.filter((l) => l.closeDate && l.closeDate >= windowStart && l.closeDate <= asOf);
  const outside = closedAll.length - closed.length;
  if (outside) notes.push(`${outside} closed rows fall outside the ${windowMonths}-month window (or have no sold date) and were ignored.`);
  const otherStatus = listings.filter((l) => l.cls === 'other').length;
  if (otherStatus) notes.push(`${otherStatus} rows with Pending / Contingent / other statuses were ignored.`);

  // Row-level data checks
  const th = settings.thresholds;
  for (const l of [...active, ...closed]) {
    if (l.cls === 'closed' && l.listPrice > 0 && l.closePrice > 0) {
      const r = l.closePrice / l.listPrice;
      if (r > th.priceMismatchHigh || r < th.priceMismatchLow) {
        l.flags.push(`Sold ${usd(l.closePrice)} vs list ${usd(l.listPrice)} (${(r * 100).toFixed(0)}% of list). Check for a typo in either price.`);
      }
    }
    if (l.cls === 'closed' && !(l.closePrice > 0)) l.flags.push('Missing sold price.');
    if (!(l.listPrice > 0)) l.flags.push('Missing list price.');
    if (!(l.sqft > 0)) l.flags.push('Missing square footage.');
  }

  assignBuildings([...active, ...closed], config);
  const included = (l) => !excluded.has(l.key);
  const names = allBuildingNames(config);

  const groupNames = new Set([...active, ...closed].map((l) => l.group));
  const bench = computeStats(active.filter(included), closed.filter(included), windowMonths);

  const buildings = [...groupNames].sort((a, b) => a.localeCompare(b)).map((name) => {
    const a = active.filter((l) => l.group === name);
    const c = closed.filter((l) => l.group === name);
    const stats = computeStats(a.filter(included), c.filter(included), windowMonths);
    const candidates = buildCandidates({ name, stats, bench, settings });
    const chosen = candidates[0] || null;
    const flags = [...a, ...c].filter((l) => l.flags.length && included(l) && l.flags.some((f) => /Sold .* vs list|Missing sold/.test(f)))
      .flatMap((l) => l.flags.filter((f) => /Sold .* vs list|Missing sold/.test(f)).map((f) => `Unit ${l.unit || l.floor || l.key}: ${f}`));
    if (stats.closedCount < th.minSales) flags.push(`Low sample: only ${stats.closedCount} sales in the window.`);
    if (![...a, ...c].every((l) => l.mapped)) flags.push('Not in config/buildings.json yet (grouped by the MLS name or street).');
    return { name, active: a, closed: c, stats, candidates, chosen, flags, mapped: [...a, ...c].every((l) => l.mapped), names };
  });

  // Configured buildings that had no rows at all this month
  const empty = (config.buildings || []).map((b) => b.name).filter((n) => !groupNames.has(n));

  const windowText = { start: fmtDate(windowStart), end: fmtDate(asOf) };
  return { headers, mapping, missing, notes, asOf, windowStart, windowText, buildings, empty, bench,
    counts: { rows: records.length, active: active.length, closed: closed.length } };
}

export function disclaimerFor(settings, building, windowText, firstSale) {
  return settings.disclaimer
    .replaceAll('{building}', building)
    .replaceAll('{mls}', settings.mlsName)
    .replaceAll('{year}', String(new Date().getFullYear()))
    .replaceAll('{start}', firstSale || windowText.start)
    .replaceAll('{end}', windowText.end);
}

// ---- Mailer table helpers (match the layout of the approved mailer) ----
const f1 = (n) => (n == null ? '' : Number(n).toFixed(1));
const int = (n) => (n == null ? '' : Math.round(n).toLocaleString('en-US'));

export const ACTIVE_COLS = ['Building', 'Floor', 'Beds', 'Baths', 'Est. Sq. Feet', 'List Price', 'List Date'];
export const SOLD_COLS = ['Building', 'Floor', 'Beds', 'Baths', 'Est. Sq. Feet', 'List Price', 'Sold Price', 'Sold Date'];

export function activeRows(b, excluded = new Set()) {
  return b.active.filter((l) => !excluded.has(l.key))
    .sort((x, y) => (y.listDate || 0) - (x.listDate || 0))
    .map((l) => ({ key: l.key, Building: l.label, Floor: l.floor ?? '', Beds: l.beds ?? '', Baths: f1(l.baths), 'Est. Sq. Feet': int(l.sqft),
      'List Price': l.listPrice ? usd(l.listPrice) : '', 'List Date': fmtDate(l.listDate), flags: l.flags }));
}
export function soldRows(b) {
  return [...b.closed]
    .sort((x, y) => x.label.localeCompare(y.label) || x.closeDate - y.closeDate)
    .map((l) => ({ key: l.key, Building: l.label, Floor: l.floor ?? '', Beds: l.beds ?? '', Baths: f1(l.baths), 'Est. Sq. Feet': int(l.sqft),
      'List Price': l.listPrice ? usd(l.listPrice) : '', 'Sold Price': l.closePrice ? usd(l.closePrice) : '', 'Sold Date': fmtDate(l.closeDate), flags: l.flags }));
}
export const rowsToTSV = (rows, cols) => [cols.join('\t'), ...rows.map((r) => cols.map((c) => r[c]).join('\t'))].join('\n');

export const SUMMARY_COLS = ['Building', 'Headline', 'Body', 'Angle', 'Sales (window)', 'Active', 'Closed below ask', 'Median DOM', 'Median $/SF', 'Window', 'Flags'];
export function summaryRows(result, overrides = {}) {
  return result.buildings.map((b) => {
    const o = overrides[b.name] || {};
    const c = (o.kind && b.candidates.find((x) => x.kind === o.kind)) || b.chosen;
    return {
      Building: b.name,
      Headline: o.headline ?? c?.headline ?? '',
      Body: o.body ?? c?.body ?? '',
      Angle: c?.angle ?? '',
      'Sales (window)': b.stats.closedCount,
      Active: b.stats.activeCount,
      'Closed below ask': b.stats.compared ? `${b.stats.below}/${b.stats.compared}` : '',
      'Median DOM': b.stats.medianDom != null ? Math.round(b.stats.medianDom) : '',
      'Median $/SF': b.stats.medianPpsf ? Math.round(b.stats.medianPpsf) : '',
      Window: `${result.windowText.start} - ${result.windowText.end}`,
      Flags: b.flags.join(' | '),
    };
  });
}
export const summaryCSV = (result, overrides) => toCSV(summaryRows(result, overrides), SUMMARY_COLS);
export { lintText };
