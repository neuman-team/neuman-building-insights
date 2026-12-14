// Auto-detects which MLS export column holds which field. Every mapping can be overridden in the UI.
const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export const FIELDS = {
  mls: { label: 'MLS #', aliases: ['mls', 'mls number', 'mls no', 'listing id', 'listing number', 'ml number', 'matrix unique id'] },
  status: { label: 'Status', aliases: ['status', 'standard status', 'mls status', 'listing status', 'current status'] },
  project: { label: 'Building / project name', aliases: ['project name', 'building name', 'subdivision', 'subdivision name', 'complex', 'complex name', 'community', 'development name', 'condo name', 'project'] },
  address: { label: 'Address', aliases: ['address', 'full address', 'street address', 'property address', 'address full', 'full street address'] },
  streetNumber: { label: 'Street number', aliases: ['street number', 'street num', 'house number', 'street no'] },
  streetName: { label: 'Street name', aliases: ['street name'] },
  unit: { label: 'Unit #', aliases: ['unit', 'unit number', 'unit no', 'apt', 'apartment number', 'unit '] },
  floor: { label: 'Floor', aliases: ['floor', 'floor number', 'floor no', 'entry level', 'unit level', 'level', 'floor of unit'] },
  zip: { label: 'ZIP', aliases: ['zip', 'zip code', 'postal code', 'postalcode'] },
  beds: { label: 'Beds', aliases: ['beds', 'bedrooms', 'bedrooms total', 'bedroom', 'br', 'bd', 'total bedrooms'] },
  baths: { label: 'Baths', aliases: ['baths', 'bathrooms', 'bathrooms total', 'bathrooms total integer', 'total baths', 'baths total', 'ba', 'bathroom'] },
  sqft: { label: 'Sq. ft.', aliases: ['sq ft', 'sqft', 'living area', 'living area sqft', 'building area total', 'approx sq ft', 'square feet', 'total sqft', 'sq footage', 'approx living area'] },
  listPrice: { label: 'List price', aliases: ['list price', 'current price', 'lp', 'listing price', 'last list price'] },
  origListPrice: { label: 'Original list price', aliases: ['original list price', 'orig list price', 'olp'] },
  closePrice: { label: 'Sold price', aliases: ['close price', 'sold price', 'sale price', 'closing price', 'sp', 'sold'] },
  listDate: { label: 'List date', aliases: ['list date', 'listing date', 'listing contract date', 'on market date', 'list dt', 'ld'] },
  closeDate: { label: 'Sold date', aliases: ['close date', 'sold date', 'closing date', 'settlement date', 'closed date', 'sale date'] },
  dom: { label: 'Days on market', aliases: ['dom', 'days on market', 'cdom', 'cumulative days on market', 'cumulative dom'] },
  hoa: { label: 'HOA fee (monthly)', aliases: ['hoa fee', 'hoa dues', 'association fee', 'association fee amount', 'monthly hoa', 'hoa fees', 'assoc fee', 'hoa'] },
};

export function detectColumns(headers) {
  const normed = headers.map((h) => ({ h, n: norm(h) }));
  const used = new Set();
  const mapping = {};
  for (const [field, { aliases }] of Object.entries(FIELDS)) {
    let hit = null;
    for (const a of aliases) {
      hit = normed.find((x) => !used.has(x.h) && x.n === norm(a));
      if (hit) break;
    }
    if (!hit) {
      // looser pass: header starts with a long-ish alias ("List Price ($)")
      for (const a of aliases.filter((a) => a.length >= 6)) {
        hit = normed.find((x) => !used.has(x.h) && x.n.startsWith(norm(a) + ' '));
        if (hit) break;
      }
    }
    if (hit) { mapping[field] = hit.h; used.add(hit.h); }
  }
  return mapping;
}

export function missingEssentials(mapping) {
  const need = ['status', 'listPrice'];
  const missing = need.filter((f) => !mapping[f]).map((f) => FIELDS[f].label);
  if (!mapping.project && !mapping.address && !(mapping.streetNumber && mapping.streetName)) {
    missing.push('Building name or Address');
  }
  if (!mapping.closePrice) missing.push('Sold price');
  if (!mapping.closeDate) missing.push('Sold date');
  return missing;
}
