import type { CachedFund, PortfolioItem } from "@/types";

export interface SectorBreakdown {
  sector: string;
  weight: number; // % of portfolio value
  value: number;
}

export function sectorAllocation(
  portfolio: PortfolioItem[],
  funds: Record<string, CachedFund | undefined>,
): SectorBreakdown[] {
  const sectorValue = new Map<string, number>();
  let total = 0;
  for (const p of portfolio) {
    const fund = funds[p.amfiCode];
    if (!fund) continue;
    const value = p.units * fund.details.latestNav;
    total += value;
    for (const h of fund.holdings) {
      const v = (h.weight / 100) * value;
      sectorValue.set(h.sector, (sectorValue.get(h.sector) ?? 0) + v);
    }
  }
  if (total === 0) return [];
  return Array.from(sectorValue.entries())
    .map(([sector, value]) => ({
      sector,
      value: +value.toFixed(2),
      weight: +((value / total) * 100).toFixed(2),
    }))
    .sort((a, b) => b.weight - a.weight);
}

export function amcAllocation(
  portfolio: PortfolioItem[],
  funds: Record<string, CachedFund | undefined>,
): Array<{ name: string; value: number }> {
  const map = new Map<string, number>();
  for (const p of portfolio) {
    const fund = funds[p.amfiCode];
    const amc = fund?.details.fundHouse ?? "Unknown";
    const v = p.units * (fund?.details.latestNav ?? p.buyNav);
    map.set(amc, (map.get(amc) ?? 0) + v);
  }
  return Array.from(map.entries()).map(([name, value]) => ({
    name,
    value: +value.toFixed(2),
  }));
}
