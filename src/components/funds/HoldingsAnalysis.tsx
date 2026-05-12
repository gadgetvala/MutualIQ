import { useMemo } from "react";
import { motion } from "framer-motion";
import { PieChart, List, AlertTriangle } from "lucide-react";
import type { PortfolioItem, CachedFund } from "@/types";
import { pct } from "@/utils/format";

interface HoldingsAnalysisProps {
  portfolio: PortfolioItem[];
  funds: Record<string, CachedFund | undefined>;
}

export function HoldingsAnalysis({ portfolio, funds }: HoldingsAnalysisProps) {
  const { overlap, fundHoldings } = useMemo(() => {
    const stockMap = new Map<string, { sector: string; inFunds: { fundName: string; weight: number }[] }>();
    const fHoldings: { fundName: string; holdings: { stock: string; weight: number; sector: string }[] }[] = [];

    for (const p of portfolio) {
      const fund = funds[p.amfiCode];
      if (!fund) continue;

      const sortedHoldings = [...fund.holdings].sort((a, b) => b.weight - a.weight);
      fHoldings.push({
        fundName: p.schemeName,
        holdings: sortedHoldings,
      });

      for (const h of fund.holdings) {
        const existing = stockMap.get(h.stock);
        if (existing) {
          existing.inFunds.push({ fundName: p.schemeName, weight: h.weight });
        } else {
          stockMap.set(h.stock, {
            sector: h.sector,
            inFunds: [{ fundName: p.schemeName, weight: h.weight }],
          });
        }
      }
    }

    const repeated = Array.from(stockMap.entries())
      .filter(([_, data]) => data.inFunds.length > 1)
      .map(([stock, data]) => ({ stock, ...data }))
      .sort((a, b) => b.inFunds.length - a.inFunds.length);

    return { overlap: repeated, fundHoldings: fHoldings };
  }, [portfolio, funds]);

  if (portfolio.length === 0) return null;

  return (
    <div className="mt-8 space-y-8">
      {overlap.length > 0 && (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-2xl border border-warning/50 bg-warning/5 overflow-hidden p-6"
        >
          <div className="flex items-center gap-2 mb-4 text-warning">
            <AlertTriangle className="h-5 w-5" />
            <h3 className="font-display text-lg font-semibold text-foreground">Overlapping Stocks</h3>
          </div>
          <p className="text-sm text-muted-foreground mb-4">
            These stocks are present in multiple mutual funds in your portfolio.
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {overlap.map((o) => (
              <div key={o.stock} className="bg-background rounded-xl p-4 border border-border shadow-sm">
                <div className="font-medium text-foreground mb-1">{o.stock}</div>
                <div className="text-xs text-muted-foreground mb-3">{o.sector}</div>
                <div className="space-y-1.5">
                  {o.inFunds.map((f, i) => (
                    <div key={i} className="flex items-center justify-between text-xs">
                      <span className="text-muted-foreground line-clamp-1 flex-1 pr-2">
                        {f.fundName}
                      </span>
                      <span className="font-medium">{pct(f.weight)}</span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </motion.div>
      )}

      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        className="rounded-2xl border border-border bg-card overflow-hidden shadow-elegant p-6"
      >
        <div className="flex items-center gap-2 mb-6">
          <List className="h-5 w-5 text-primary" />
          <h3 className="font-display text-lg font-semibold">Underlying Holdings by Fund</h3>
        </div>
        
        <div className="space-y-8">
          {fundHoldings.map((fh) => (
            <div key={fh.fundName} className="space-y-3">
              <h4 className="font-medium text-foreground border-b border-border pb-2">
                {fh.fundName}
              </h4>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-y-2 gap-x-6">
                {fh.holdings.map((h, i) => (
                  <div key={i} className="flex items-center justify-between text-sm py-1 border-b border-border/40 last:border-0">
                    <div className="flex flex-col">
                      <span className="text-foreground">{h.stock}</span>
                      <span className="text-[10px] text-muted-foreground">{h.sector}</span>
                    </div>
                    <span className="font-medium tabular-nums">{pct(h.weight)}</span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </motion.div>
    </div>
  );
}
