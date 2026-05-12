import type { CachedFund, PortfolioItem } from "@/types";

export interface PortfolioSummary {
  invested: number;
  currentValue: number;
  pnl: number;
  pnlPercent: number;
}

export function summarize(
  portfolio: PortfolioItem[],
  funds: Record<string, CachedFund | undefined>,
): PortfolioSummary {
  let invested = 0;
  let currentValue = 0;
  for (const p of portfolio) {
    invested += p.investedAmount;
    const nav = funds[p.amfiCode]?.details.latestNav ?? p.buyNav;
    currentValue += p.units * nav;
  }
  const pnl = currentValue - invested;
  const pnlPercent = invested > 0 ? (pnl / invested) * 100 : 0;
  return { invested, currentValue, pnl, pnlPercent };
}

export function portfolioGrowth(
  portfolio: PortfolioItem[],
  funds: Record<string, CachedFund | undefined>,
  days = 365,
): Array<{ date: string; value: number }> {
  // Build map date -> total value across funds (using available nav history)
  const dateMap = new Map<string, number>();
  for (const p of portfolio) {
    const hist = funds[p.amfiCode]?.details.navHistory ?? [];
    const slice = hist.slice(-days);
    for (const point of slice) {
      const v = (dateMap.get(point.date) ?? 0) + point.nav * p.units;
      dateMap.set(point.date, v);
    }
  }
  // Convert dd-mm-yyyy to sortable
  const entries = Array.from(dateMap.entries()).map(([d, v]) => {
    const [dd, mm, yyyy] = d.split("-");
    return { sort: `${yyyy}-${mm}-${dd}`, date: d, value: +v.toFixed(2) };
  });
  entries.sort((a, b) => a.sort.localeCompare(b.sort));
  return entries.map((e) => ({ date: e.date, value: e.value }));
}
