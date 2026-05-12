import { createFileRoute } from "@tanstack/react-router";
import { motion } from "framer-motion";
import { useState, useMemo } from "react";
import {
  PlusCircle,
  Trash2,
  ChevronDown,
  FileUp,
  Clock,
  Wallet,
  TrendingUp,
  PiggyBank,
  ArrowUpDown,
  ArrowDown,
  ArrowUp,
  TrendingDown,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/layout/PageHeader";
import { EmptyPortfolio } from "@/components/funds/EmptyPortfolio";
import { HoldingsAnalysis } from "@/components/funds/HoldingsAnalysis";
import { useFundsForPortfolio, usePortfolio } from "@/hooks/usePortfolio";
import { useUIStore } from "@/store/ui";
import { db } from "@/services/storage/db";
import { loadSampleData } from "@/services/sampleData";
import { inr, num, pct } from "@/utils/format";
import { toast } from "sonner";
import { ImportCasModal } from "@/components/funds/ImportCasModal";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export const Route = createFileRoute("/portfolio")({
  head: () => ({
    meta: [
      { title: "Portfolio · MutualIQ" },
      { name: "description", content: "All your mutual fund holdings in one place." },
    ],
  }),
  component: PortfolioPage,
});

type SortField = "name" | "units" | "avgNav" | "currentNav" | "invested" | "current" | "pnl";

function PortfolioPage() {
  const portfolio = usePortfolio();
  const { funds } = useFundsForPortfolio(portfolio);
  const { openAddFund, openImportCas } = useUIStore();

  const [sortField, setSortField] = useState<SortField>("current");
  const [sortDesc, setSortDesc] = useState(true);

  const totals = useMemo(() => {
    let invested = 0;
    let current = 0;
    portfolio.forEach((p) => {
      invested += p.investedAmount;
      const navNow = funds[p.amfiCode]?.details.latestNav ?? p.buyNav;
      current += p.units * navNow;
    });
    const pnl = current - invested;
    const pnlPct = invested > 0 ? (pnl / invested) * 100 : 0;
    return { invested, current, pnl, pnlPct };
  }, [portfolio, funds]);

  const sortedPortfolio = useMemo(() => {
    return [...portfolio].sort((a, b) => {
      const fundA = funds[a.amfiCode];
      const fundB = funds[b.amfiCode];
      const navA = fundA?.details.latestNav ?? a.buyNav;
      const navB = fundB?.details.latestNav ?? b.buyNav;
      const currentA = a.units * navA;
      const currentB = b.units * navB;
      const pnlA = currentA - a.investedAmount;
      const pnlB = currentB - b.investedAmount;

      let valA: any, valB: any;
      switch (sortField) {
        case "name":
          valA = a.schemeName.toLowerCase();
          valB = b.schemeName.toLowerCase();
          break;
        case "units":
          valA = a.units;
          valB = b.units;
          break;
        case "avgNav":
          valA = a.buyNav;
          valB = b.buyNav;
          break;
        case "currentNav":
          valA = navA;
          valB = navB;
          break;
        case "invested":
          valA = a.investedAmount;
          valB = b.investedAmount;
          break;
        case "current":
          valA = currentA;
          valB = currentB;
          break;
        case "pnl":
          valA = pnlA;
          valB = pnlB;
          break;
      }

      if (valA < valB) return sortDesc ? 1 : -1;
      if (valA > valB) return sortDesc ? -1 : 1;
      return 0;
    });
  }, [portfolio, funds, sortField, sortDesc]);

  if (portfolio.length === 0) {
    return (
      <div className="px-5 md:px-10 py-8 md:py-12">
        <PageHeader title="Portfolio" subtitle="Your holdings" />
        <EmptyPortfolio onAdd={openAddFund} />
        <ImportCasModal />
      </div>
    );
  }

  const remove = async (id?: number) => {
    if (id == null) return;
    await db.portfolio.delete(id);
    toast.success("Fund removed");
  };

  const handleLoadSampleData = () => {
    toast("Replace portfolio with sample data?", {
      action: {
        label: "Replace",
        onClick: () => loadSampleData(true),
      },
    });
  };

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDesc(!sortDesc);
    } else {
      setSortField(field);
      setSortDesc(true);
    }
  };

  const SortIcon = ({ field }: { field: SortField }) => {
    if (sortField !== field) return <ArrowUpDown className="inline ml-1 h-3 w-3 opacity-30" />;
    return sortDesc ? (
      <ArrowDown className="inline ml-1 h-3 w-3" />
    ) : (
      <ArrowUp className="inline ml-1 h-3 w-3" />
    );
  };

  const thClass =
    "px-5 py-3 font-medium cursor-pointer hover:bg-secondary/80 transition-colors select-none whitespace-nowrap";

  return (
    <div className="px-5 md:px-10 py-8 md:py-12 space-y-8">
      <PageHeader
        title="Portfolio"
        subtitle={`${portfolio.length} fund${portfolio.length > 1 ? "s" : ""}`}
        action={
          <div className="flex items-center gap-3">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" className="gap-2">
                  <FileUp className="h-4 w-4" /> Import
                  <ChevronDown className="h-3 w-3 opacity-50" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel>Import from</DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={openImportCas} className="gap-2">
                  <FileUp className="h-4 w-4 text-primary" />
                  <span>CAS PDF Report</span>
                </DropdownMenuItem>
                <DropdownMenuItem disabled className="gap-2">
                  <Clock className="h-4 w-4 text-muted-foreground" />
                  <span>Broker Sync (Coming Soon)</span>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={handleLoadSampleData} className="gap-2">
                  <Sparkles className="h-4 w-4 text-warning" />
                  <span>Load Sample Data</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            <Button variant="hero" onClick={openAddFund}>
              <PlusCircle className="h-4 w-4" /> Add Fund
            </Button>
          </div>
        }
      />

      <ImportCasModal />

      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.3 }}
        className="rounded-2xl border border-border bg-card overflow-hidden shadow-elegant"
      >
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-secondary/50 text-xs uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className={`text-left ${thClass}`} onClick={() => handleSort("name")}>
                  Fund <SortIcon field="name" />
                </th>
                <th className={`text-right ${thClass}`} onClick={() => handleSort("units")}>
                  Units <SortIcon field="units" />
                </th>
                <th className={`text-right ${thClass}`} onClick={() => handleSort("avgNav")}>
                  Avg NAV <SortIcon field="avgNav" />
                </th>
                <th className={`text-right ${thClass}`} onClick={() => handleSort("currentNav")}>
                  Current NAV <SortIcon field="currentNav" />
                </th>
                <th className={`text-right ${thClass}`} onClick={() => handleSort("invested")}>
                  Invested <SortIcon field="invested" />
                </th>
                <th className={`text-right ${thClass}`} onClick={() => handleSort("current")}>
                  Current <SortIcon field="current" />
                </th>
                <th className={`text-right ${thClass}`} onClick={() => handleSort("pnl")}>
                  P/L <SortIcon field="pnl" />
                </th>
                <th className="px-5 py-3"></th>
              </tr>
            </thead>
            <tbody>
              {sortedPortfolio.map((p) => {
                const fund = funds[p.amfiCode];
                const navNow = fund?.details.latestNav ?? p.buyNav;
                const current = p.units * navNow;
                const pnl = current - p.investedAmount;
                const pnlPct = p.investedAmount > 0 ? (pnl / p.investedAmount) * 100 : 0;
                const positive = pnl >= 0;
                return (
                  <tr
                    key={p.id}
                    className="border-t border-border hover:bg-secondary/30 transition-colors"
                  >
                    <td className="px-5 py-4 max-w-xs">
                      <div className="font-medium line-clamp-1" title={p.schemeName}>
                        {p.schemeName}
                      </div>
                      <div className="text-xs text-muted-foreground mt-0.5">
                        {fund?.details.fundHouse ?? "—"}
                      </div>
                    </td>
                    <td className="px-5 py-4 text-right tabular-nums">{num(p.units, 3)}</td>
                    <td className="px-5 py-4 text-right tabular-nums">₹{num(p.buyNav)}</td>
                    <td className="px-5 py-4 text-right tabular-nums">₹{num(navNow)}</td>
                    <td className="px-5 py-4 text-right tabular-nums">{inr(p.investedAmount)}</td>
                    <td className="px-5 py-4 text-right tabular-nums font-medium">
                      {inr(current)}
                    </td>
                    <td
                      className={`px-5 py-4 text-right tabular-nums font-medium ${
                        positive ? "text-success" : "text-destructive"
                      }`}
                    >
                      {inr(pnl)}
                      <div className="text-xs font-normal opacity-80">{pct(pnlPct)}</div>
                    </td>
                    <td className="px-5 py-4 text-right">
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => remove(p.id)}
                        className="h-8 w-8 text-muted-foreground hover:text-destructive"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </motion.div>

      <HoldingsAnalysis portfolio={portfolio} funds={funds} />
    </div>
  );
}
