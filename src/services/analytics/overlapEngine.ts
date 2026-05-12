import type { CachedFund } from "@/types";

export interface OverlapResult {
  overlapPercent: number;
  commonStocks: Array<{ stock: string; weightA: number; weightB: number }>;
}

export function pairwiseOverlap(a: CachedFund, b: CachedFund): OverlapResult {
  const mapB = new Map(b.holdings.map((h) => [h.stock, h.weight]));
  const common: OverlapResult["commonStocks"] = [];
  let overlap = 0;
  for (const h of a.holdings) {
    const wb = mapB.get(h.stock);
    if (wb !== undefined) {
      overlap += Math.min(h.weight, wb);
      common.push({ stock: h.stock, weightA: h.weight, weightB: wb });
    }
  }
  return {
    overlapPercent: +overlap.toFixed(2),
    commonStocks: common.sort((x, y) => y.weightA + y.weightB - (x.weightA + x.weightB)),
  };
}

export interface OverlapMatrixCell {
  a: string;
  b: string;
  aName: string;
  bName: string;
  overlap: number;
}

export function overlapMatrix(funds: CachedFund[]): OverlapMatrixCell[] {
  const cells: OverlapMatrixCell[] = [];
  for (let i = 0; i < funds.length; i++) {
    for (let j = i + 1; j < funds.length; j++) {
      const r = pairwiseOverlap(funds[i], funds[j]);
      cells.push({
        a: funds[i].amfiCode,
        b: funds[j].amfiCode,
        aName: funds[i].details.schemeName,
        bName: funds[j].details.schemeName,
        overlap: r.overlapPercent,
      });
    }
  }
  return cells.sort((x, y) => y.overlap - x.overlap);
}
