// Turns a building's stats into mailer-ready "Decoding the data" insights.
// Voice follows the approved example: short headline + 2 sentences, owner-facing, no solicitation.

const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
  'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];
export const numberWord = (n) => (Number.isInteger(n) && n >= 0 && n <= 20 ? WORDS[n] : String(n));
export const wordToNumber = (w) => {
  const i = WORDS.indexOf(String(w).toLowerCase());
  return i >= 0 ? i : /^\d+$/.test(w) ? +w : null;
};
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
export const usd = (n) => '$' + Math.round(n).toLocaleString('en-US');
const pl = (n, one, many) => (n === 1 ? one : many);

function availability(n) {
  if (n === 0) return 'no residences currently available';
  return `${numberWord(n)} ${pl(n, 'residence', 'residences')} currently available`;
}
const CLOSER = 'thoughtful pricing remains an important consideration for owners contemplating a sale.';

/**
 * @returns candidate insights sorted best-first:
 *   { kind, angle, headline, body, score, facts: string[] }
 */
export function buildCandidates({ name, stats: s, bench, settings }) {
  const th = settings.thresholds;
  const period = `${numberWord(s.windowMonths)} months`;
  const avail = availability(s.activeCount);
  const sample = (n) => Math.min(1, n / th.fullConfidenceSales);
  const out = [];

  // 1. Negotiation
  if (s.compared >= th.minSales) {
    const n = s.compared;
    const belowShare = s.below / n;
    const atAbove = s.at + s.above;
    const atAboveShare = atAbove / n;
    const homes = s.below === n ? `All ${numberWord(n)}` : `${cap(numberWord(s.below))} of the ${numberWord(n)}`;
    if (belowShare >= th.negotiatingShare) {
      out.push({
        kind: 'negotiation', angle: 'Buyers are negotiating',
        headline: 'Buyers are negotiating.',
        body: `${homes} homes sold at ${name} over the past ${period} closed below asking price. With ${avail}, ${CLOSER}`,
        score: (0.75 + (belowShare - th.negotiatingShare) * 0.5) * sample(n),
      });
    } else if (atAboveShare >= th.holdingFirmShare) {
      out.push({
        kind: 'negotiation', angle: 'Sellers are holding firm',
        headline: 'Sellers are holding firm.',
        body: `${cap(numberWord(atAbove))} of the ${numberWord(n)} homes sold at ${name} over the past ${period} closed at or above asking price. With ${avail}, accurate pricing from the start remains the key to a strong result.`,
        score: (0.7 + (atAboveShare - th.holdingFirmShare) * 0.5) * sample(n),
      });
    } else {
      const pct = (s.medianSaleToList * 100).toFixed(1);
      out.push({
        kind: 'negotiation', angle: 'Pricing is meeting the market',
        headline: 'Pricing is meeting the market.',
        body: `Homes sold at ${name} over the past ${period} closed at a median of ${pct}% of asking price, with ${numberWord(s.below)} of ${numberWord(n)} closing below list. With ${avail}, ${CLOSER}`,
        score: 0.3 * sample(n),
      });
    }
  }

  // 2. Speed
  if (s.domSample >= th.minSales && s.medianDom != null) {
    const d = Math.round(s.medianDom);
    const common = `Homes sold at ${name} over the past ${period} spent a median of ${d} ${pl(d, 'day', 'days')} on the market. With ${avail}, `;
    if (d <= th.fastDom) {
      out.push({ kind: 'speed', angle: 'Homes are moving quickly', headline: 'Homes are moving quickly.',
        body: `${common}pricing and presentation from day one matter.`,
        score: Math.min(0.95, 0.6 + (th.fastDom - d) / 75) * sample(s.domSample) });
    } else if (d >= th.slowDom) {
      out.push({ kind: 'speed', angle: 'Patience is part of the process', headline: 'Patience is part of the process.',
        body: `${common}${CLOSER}`,
        score: Math.min(0.85, 0.55 + (d - th.slowDom) / 300) * sample(s.domSample) });
    } else {
      out.push({ kind: 'speed', angle: 'A steady pace', headline: 'A steady pace.',
        body: `${common}${CLOSER}`, score: 0.25 * sample(s.domSample) });
    }
  }

  // 3. Price per square foot vs downtown
  if (s.ppsfSample >= th.minSales && s.medianPpsf && bench?.medianPpsf) {
    const diff = s.medianPpsf / bench.medianPpsf - 1;
    const pct = Math.round(Math.abs(diff) * 100);
    let headline, rel;
    if (diff > th.ppsfBand) { headline = 'Above the downtown median.'; rel = `about ${pct}% above`; }
    else if (diff < -th.ppsfBand) { headline = 'Below the downtown median.'; rel = `about ${pct}% below`; }
    else { headline = 'In line with downtown.'; rel = 'in line with'; }
    out.push({
      kind: 'ppsf', angle: 'Price per square foot vs. downtown', headline,
      body: `Homes sold at ${name} over the past ${period} closed at a median of ${usd(s.medianPpsf)} per square foot, ${rel} the ${usd(bench.medianPpsf)} median across downtown 92101. With ${avail}, ${CLOSER}`,
      score: (Math.min(1, Math.abs(diff) / 0.25) * 0.75 + 0.1) * sample(s.ppsfSample),
    });
  }

  // 4. Supply
  if (s.closedCount >= 1 && s.monthsOfSupply != null) {
    const m = s.monthsOfSupply;
    const mTxt = m < 10 ? m.toFixed(1) : String(Math.round(m));
    let headline, score;
    if (m < th.tightSupplyMonths) { headline = 'Supply is tight.'; score = 0.5 + (th.tightSupplyMonths - m) / 10; }
    else if (m > th.looseSupplyMonths) { headline = 'Choices are plentiful.'; score = 0.5 + Math.min(0.2, (m - th.looseSupplyMonths) / 20); }
    else { headline = 'Supply is balanced.'; score = 0.3; }
    out.push({
      kind: 'supply', angle: 'Months of supply', headline,
      body: `${cap(avail)} at ${name}, against ${numberWord(s.closedCount)} ${pl(s.closedCount, 'sale', 'sales')} over the past ${period}. At the recent pace, that is roughly ${mTxt} months of supply.`,
      score: Math.min(0.7, score) * sample(s.closedCount),
    });
  }

  // 5. Range of values
  if (s.closedCount >= th.minSales && s.minClose && s.maxClose && s.minClose !== s.maxClose) {
    out.push({
      kind: 'range', angle: 'Range of recent sales', headline: 'The range of values.',
      body: `Recent sales at ${name} ranged from ${usd(s.minClose)} to ${usd(s.maxClose)}, with a median of ${usd(s.medianClose)}. With ${avail}, ${CLOSER}`,
      score: 0.3 * sample(s.closedCount),
    });
  }

  // 6. Quiet (too few sales to say anything statistical)
  if (s.closedCount < th.minSales) {
    const body = s.closedCount === 0
      ? `No homes sold at ${name} over the past ${period}. With ${avail}, ${CLOSER}`
      : `Only ${numberWord(s.closedCount)} ${pl(s.closedCount, 'home', 'homes')} sold at ${name} over the past ${period}. With ${avail}, ${CLOSER}`;
    out.push({ kind: 'quiet', angle: 'A quiet stretch', headline: 'A quiet stretch.', body, score: 0.9,
      lowSample: true });
  }

  return out.sort((a, b) => b.score - a.score);
}

// ---- Safety checks on the final text (generated OR hand-edited) ----

/** Catches the kind of slip where another building's name ends up in this building's mailer. */
export function lintText(text, { ownName, allNames, stats }) {
  const warnings = [];
  const t = String(text || '');
  const own = ownName.toLowerCase();
  for (const other of allNames) {
    const o = other.toLowerCase();
    if (o === own || own.includes(o) || o.includes(own)) continue;
    const re = new RegExp(`\\b${o.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
    if (re.test(t)) warnings.push(`Mentions "${other}" but this mailer is for ${ownName}.`);
  }
  if (/undefined|NaN|null|\{\w+\}/.test(t)) warnings.push('Contains a blank or placeholder value.');

  // "Seven of the eight homes ... below asking" must match the data
  const m = t.match(/\b(all|\w+) (?:of the )?(\w+) homes? (?:sold|that sold)[^.]*?closed (below|at or above) asking/i);
  if (m && stats) {
    const claimedTotal = wordToNumber(m[2]);
    const claimedCount = m[1].toLowerCase() === 'all' ? claimedTotal : wordToNumber(m[1]);
    const actual = m[3].toLowerCase() === 'below' ? stats.below : stats.at + stats.above;
    if (claimedTotal != null && claimedCount != null &&
        (claimedCount !== actual || claimedTotal !== stats.compared)) {
      warnings.push(`Text says ${numberWord(claimedCount)} of ${numberWord(claimedTotal)} closed ${m[3].toLowerCase()} asking, but the data shows ${numberWord(actual)} of ${numberWord(stats.compared)}.`);
    }
  }
  const act = t.match(/with (no|\w+) residences? currently available/i);
  if (act && stats) {
    const claimed = act[1].toLowerCase() === 'no' ? 0 : wordToNumber(act[1]);
    if (claimed != null && claimed !== stats.activeCount) {
      warnings.push(`Text says ${numberWord(claimed)} residences available, but the upload has ${numberWord(stats.activeCount)} active.`);
    }
  }
  return warnings;
}
