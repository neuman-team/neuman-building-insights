// Maps MLS rows to the buildings the monthly mailers are built for.
const norm = (s) => ` ${String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `;

// config.buildings: [{ name, match:[...], members?:[{label, match:[...]}], association? }]
export function assignBuildings(listings, config) {
  const rules = [];
  for (const b of config.buildings || []) {
    if (b.members?.length) {
      for (const m of b.members) for (const p of m.match || [m.label]) rules.push({ group: b.name, label: m.label, p: norm(p) });
    } else {
      for (const p of b.match || [b.name]) rules.push({ group: b.name, label: b.name, p: norm(p) });
    }
  }
  rules.sort((a, b) => b.p.length - a.p.length); // longest pattern wins ("grande north" beats "grande")

  for (const l of listings) {
    const hay = norm(`${l.project} ${l.address}`);
    const rule = rules.find((r) => hay.includes(r.p));
    if (rule) { l.group = rule.group; l.label = rule.label; l.mapped = true; }
    else {
      const raw = l.project || l.street || 'Unknown building';
      l.group = raw; l.label = raw; l.mapped = false;
    }
  }
  return listings;
}

export function allBuildingNames(config) {
  const out = new Set();
  for (const b of config.buildings || []) {
    out.add(b.name);
    for (const m of b.members || []) out.add(m.label);
    for (const p of b.match || []) if (p.length > 3) out.add(p);
  }
  return [...out];
}

export const configuredGroup = (config, name) => (config.buildings || []).find((b) => b.name === name);
