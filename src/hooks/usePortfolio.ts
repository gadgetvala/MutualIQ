import { useLiveQuery } from "dexie-react-hooks";
import { useQueries } from "@tanstack/react-query";
import { db } from "@/services/storage/db";
import { getFundHoldings, getFundDetails } from "@/services/api/mfApi";
import type { CachedFund, PortfolioItem } from "@/types";

export function usePortfolio() {
  const portfolio = useLiveQuery(
    () => db.portfolio.orderBy("createdAt").toArray(),
    [],
    [] as PortfolioItem[],
  );
  return portfolio ?? [];
}

export function useFundsForPortfolio(portfolio: PortfolioItem[]) {
  const queries = useQueries({
    queries: portfolio.map((p) => ({
      queryKey: ["fund", p.amfiCode],
      queryFn: async (): Promise<CachedFund> => {
        const cached = await db.cachedFunds.get(p.amfiCode);
        const fresh = Date.now() - (cached?.updatedAt ?? 0) < 1000 * 60 * 60 * 6;
        if (cached && fresh) return cached;
        const details = await getFundDetails(p.amfiCode);
        const holdings = cached?.holdings ?? (await getFundHoldings(p.amfiCode, details.schemeCategory, (details as any).familyId));
        const next: CachedFund = { amfiCode: p.amfiCode, details, holdings, updatedAt: Date.now() };
        await db.cachedFunds.put(next);
        return next;
      },
      staleTime: 1000 * 60 * 30,
    })),
  });
  const map: Record<string, CachedFund | undefined> = {};
  queries.forEach((q, i) => {
    if (q.data) map[portfolio[i].amfiCode] = q.data;
  });
  const isLoading = queries.some((q) => q.isLoading);
  return { funds: map, isLoading };
}
