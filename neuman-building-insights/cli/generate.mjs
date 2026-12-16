#!/usr/bin/env node
// Usage: node cli/generate.mjs data/92101-export.csv [--asof 2026-02-28] [--out out]
// Writes out/insights.csv, out/insights.json and out/<Building>.txt (insight + tables + disclaimer).
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runPipeline, summaryCSV, activeRows, soldRows, rowsToTSV, ACTIVE_COLS, SOLD_COLS, disclaimerFor, lintText } from '../src/pipeline.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--'));
const opt = (name) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : undefined; };
if (!file) { console.error('Usage: node cli/generate.mjs <export.csv> [--asof YYYY-MM-DD] [--out dir]'); process.exit(1); }

const config = JSON.parse(readFileSync(join(root, 'config/buildings.json'), 'utf8'));
const settings = JSON.parse(readFileSync(join(root, 'config/settings.json'), 'utf8'));
const out = opt('out') || join(root, 'out');
mkdirSync(out, { recursive: true });

const result = runPipeline(readFileSync(file, 'utf8'), { config, settings, asOf: opt('asof') });
if (result.missing.length) console.warn('Could not find columns for:', result.missing.join(', '));
result.notes.forEach((n) => console.warn('Note:', n));

writeFileSync(join(out, 'insights.csv'), summaryCSV(result));
writeFileSync(join(out, 'insights.json'), JSON.stringify(result.buildings.map((b) => ({
  building: b.name, insight: b.chosen && { headline: b.chosen.headline, body: b.chosen.body, angle: b.chosen.angle },
  alternatives: b.candidates.slice(1).map((c) => ({ angle: c.angle, headline: c.headline, body: c.body })),
  stats: b.stats, flags: b.flags,
})), null, 2));

for (const b of result.buildings) {
  const c = b.chosen;
  const warn = c ? lintText(`${c.headline} ${c.body}`, { ownName: b.name, allNames: b.names, stats: b.stats }) : [];
  const text = [
    c ? `${c.headline}\n${c.body}` : '(no insight)',
    '', 'ACTIVE', rowsToTSV(activeRows(b), ACTIVE_COLS),
    '', 'SOLD', rowsToTSV(soldRows(b), SOLD_COLS),
    '', disclaimerFor(settings, b.name, result.windowText),
    ...(b.flags.length || warn.length ? ['', 'REVIEW BEFORE SENDING:', ...b.flags, ...warn] : []),
  ].join('\n');
  writeFileSync(join(out, `${b.name.replace(/[^\w .-]/g, '')}.txt`), text);
  console.log(`${b.name}: ${c ? c.headline : '-'}${b.flags.length ? `  [${b.flags.length} flag(s)]` : ''}`);
}
console.log(`\nWindow ${result.windowText.start} - ${result.windowText.end}. Wrote ${out}`);
