// Turns raw MLS rows into clean listing objects.
export const money = (s) => {
  if (s == null || s === '') return null;
  const n = parseFloat(String(s).replace(/[$,\s]/g, ''));
  return Number.isFinite(n) ? n : null;
};
export const num = (s) => {
  if (s == null || s === '') return null;
  const n = parseFloat(String(s).replace(/[,\s]/g, ''));
  return Number.isFinite(n) ? n : null;
};

// Returns a UTC-midnight Date, or null.
export function parseDate(s) {
  if (!s) return null;
  s = String(s).trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
  if (m) {
    let y = +m[3];
    if (y < 100) y += 2000;
    return new Date(Date.UTC(y, +m[1] - 1, +m[2]));
  }
  return null;
}
export const fmtDate = (d) => {
  if (!d) return '';
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getUTCMonth() + 1)}/${p(d.getUTCDate())}/${String(d.getUTCFullYear()).slice(2)}`;
};
export function addMonths(d, n) {
  const r = new Date(d.getTime());
  r.setUTCMonth(r.getUTCMonth() + n);
  return r;
}
export const daysBetween = (a, b) => Math.round((b - a) / 86400000);

export function statusClass(raw) {
  const s = String(raw || '').toLowerCase();
  if (/closed|sold/.test(s)) return 'closed';
  if (/under contract|pending|contingent|hold|backup|kick|withdrawn|cancel|expired|delete/.test(s)) return 'other';
  if (/active|new|back on market|coming soon/.test(s)) return 'active';
  return 'other';
}

export function floorFromUnit(unit) {
  const m = String(unit || '').match(/^(?:[A-Za-z]{0,2})?0*(\d{3,4})$/);
  if (!m) return null;
  return Math.floor(parseInt(m[1], 10) / 100);
}

export function streetOf(address) {
  return String(address || '')
    .split(',')[0]
    .replace(/\s*(#|unit|apt|ste|suite)\s*[\w-]+.*$/i, '')
    .trim();
}

export function normalizeRecords(records, mapping) {
  const g = (rec, f) => (mapping[f] ? rec[mapping[f]] : '');
  return records.map((rec) => {
    const address = g(rec, 'address') || [g(rec, 'streetNumber'), g(rec, 'streetName')].filter(Boolean).join(' ');
    const unitFromAddr = (String(g(rec, 'address')).match(/(?:#|unit|apt|ste)\s*([A-Za-z0-9-]+)/i) || [])[1];
    const unit = g(rec, 'unit') || unitFromAddr || '';
    const floorCol = num(g(rec, 'floor'));
    const listDate = parseDate(g(rec, 'listDate'));
    const closeDate = parseDate(g(rec, 'closeDate'));
    const l = {
      key: g(rec, 'mls') || `row${rec.__row}`,
      row: rec.__row,
      mls: g(rec, 'mls'),
      rawStatus: g(rec, 'status'),
      cls: statusClass(g(rec, 'status')),
      project: g(rec, 'project'),
      address,
      street: streetOf(address),
      unit,
      floor: floorCol ?? floorFromUnit(unit),
      zip: g(rec, 'zip'),
      beds: num(g(rec, 'beds')),
      baths: num(g(rec, 'baths')),
      sqft: num(g(rec, 'sqft')),
      listPrice: money(g(rec, 'listPrice')),
      origListPrice: money(g(rec, 'origListPrice')),
      closePrice: money(g(rec, 'closePrice')),
      listDate,
      closeDate,
      dom: num(g(rec, 'dom')),
      hoa: money(g(rec, 'hoa')),
      flags: [],
    };
    if (l.dom == null && listDate && closeDate) l.dom = daysBetween(listDate, closeDate);
    return l;
  });
}
