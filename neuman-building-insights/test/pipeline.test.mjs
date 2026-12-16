import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseCSV } from '../src/csv.js';
import { detectColumns } from '../src/columns.js';
import { parseDate, floorFromUnit } from '../src/normalize.js';
import { numberWord, lintText } from '../src/insights.js';
import { runPipeline } from '../src/pipeline.js';

const config = JSON.parse(readFileSync(new URL('../config/buildings.json', import.meta.url)));
const settings = JSON.parse(readFileSync(new URL('../config/settings.json', import.meta.url)));
const fixture = readFileSync(new URL('../sample/grande-fixture.csv', import.meta.url), 'utf8');

test('csv handles quotes, commas, BOM', () => {
  const { headers, records } = parseCSV('﻿A,B\n"1,000","he said ""hi"""\n');
  assert.deepEqual(headers, ['A', 'B']);
  assert.equal(records[0].A, '1,000');
  assert.equal(records[0].B, 'he said "hi"');
});

test('dates and floors', () => {
  assert.equal(parseDate('02/24/26').toISOString().slice(0, 10), '2026-02-24');
  assert.equal(parseDate('2026-02-24').toISOString().slice(0, 10), '2026-02-24');
  assert.equal(floorFromUnit('1605'), 16);
  assert.equal(floorFromUnit('905'), 9);
  assert.equal(numberWord(7), 'seven');
});

test('column detection handles common MLS header variants', () => {
  const m = detectColumns(['Listing ID', 'Status', 'Subdivision Name', 'Bedrooms Total', 'Bathrooms Total Integer', 'Living Area', 'List Price', 'Original List Price', 'Close Price', 'Listing Contract Date', 'Close Date', 'Days On Market']);
  assert.equal(m.mls, 'Listing ID');
  assert.equal(m.project, 'Subdivision Name');
  assert.equal(m.listPrice, 'List Price');
  assert.equal(m.origListPrice, 'Original List Price');
  assert.equal(m.listDate, 'Listing Contract Date');
  assert.equal(m.dom, 'Days On Market');
});

test('Grande fixture reproduces the mailer table', () => {
  const r = runPipeline(fixture, { config, settings });
  assert.equal(r.counts.active, 4);
  assert.equal(r.counts.closed, 8);
  assert.equal(r.buildings.length, 1);
  const g = r.buildings[0];
  assert.equal(g.name, 'The Grande');
  assert.equal(g.stats.below, 6);
  assert.equal(g.stats.at, 1);
  assert.equal(g.stats.above, 1);
  assert.equal(g.chosen.headline, 'Buyers are negotiating.');
  assert.match(g.chosen.body, /^Six of the eight homes sold at The Grande/);
  assert.match(g.chosen.body, /four residences currently available/);
  // unit 3402: list $1,145,900 vs sold $1,385,000 gets flagged
  assert.ok(g.flags.some((f) => f.includes('3402')));
});

test('lint catches wrong building name and wrong counts (the mailer slip)', () => {
  const r = runPipeline(fixture, { config, settings });
  const g = r.buildings[0];
  const printed = 'Seven of the eight homes sold at Bayside over the past six months closed below asking price. With four residences currently available, thoughtful pricing remains an important consideration for owners contemplating a sale.';
  const w = lintText(printed, { ownName: g.name, allNames: g.names, stats: g.stats });
  assert.ok(w.some((x) => x.includes('Bayside')), 'wrong building');
  assert.ok(w.some((x) => /seven of eight/i.test(x) && /six of eight/i.test(x)), 'wrong count');
  const clean = lintText(g.chosen.body, { ownName: g.name, allNames: g.names, stats: g.stats });
  assert.deepEqual(clean, []);
});

test('excluding the flagged row recomputes the stats', () => {
  const r = runPipeline(fixture, { config, settings, excluded: new Set(['FX-S7']) });
  const g = r.buildings[0];
  assert.equal(g.stats.compared, 7);
  assert.match(g.chosen.body, /^Six of the seven/);
});

test('window drops old sales', () => {
  const r = runPipeline(fixture, { config, settings: { ...settings, windowMonths: 3 } });
  assert.ok(r.counts.closed < 8);
});
