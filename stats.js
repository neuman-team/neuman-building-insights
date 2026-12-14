export const median = (arr) => {
  const v = arr.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = v.length >> 1;
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
};

export function computeStats(active, closed, windowMonths) {
  const compared = closed.filter((l) => l.listPrice > 0 && l.closePrice > 0);
  const below = compared.filter((l) => l.closePrice < l.listPrice).length;
  const above = compared.filter((l) => l.closePrice > l.listPrice).length;
  const at = compared.length - below - above;
  const ppsfClosed = closed.filter((l) => l.sqft > 0 && l.closePrice > 0).map((l) => l.closePrice / l.sqft);
  const ppsfActive = active.filter((l) => l.sqft > 0 && l.listPrice > 0).map((l) => l.listPrice / l.sqft);
  const closePrices = closed.map((l) => l.closePrice).filter((x) => x > 0);
  const doms = closed.map((l) => l.dom).filter((x) => Number.isFinite(x) && x >= 0);
  return {
    activeCount: active.length,
    closedCount: closed.length,
    compared: compared.length,
    below, at, above,
    medianSaleToList: median(compared.map((l) => l.closePrice / l.listPrice)),
    medianDom: median(doms),
    domSample: doms.length,
    medianPpsf: median(ppsfClosed),
    ppsfSample: ppsfClosed.length,
    activeMedianPpsf: median(ppsfActive),
    medianClose: median(closePrices),
    minClose: closePrices.length ? Math.min(...closePrices) : null,
    maxClose: closePrices.length ? Math.max(...closePrices) : null,
    activeMedianList: median(active.map((l) => l.listPrice).filter((x) => x > 0)),
    medianHoa: median([...closed, ...active].map((l) => l.hoa)),
    monthsOfSupply: closed.length ? active.length / (closed.length / windowMonths) : null,
    windowMonths,
  };
}
