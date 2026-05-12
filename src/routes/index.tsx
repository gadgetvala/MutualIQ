import { createFileRoute } from "@tanstack/react-router";
import { motion } from "framer-motion";
import {
  PlusCircle,
  Wallet,
  TrendingUp,
  PieChart as PieIcon,
  Shield,
  FileUp,
  ChevronDown,
  Clock,
  Sparkles,
} from "lucide-react";
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";

import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/layout/PageHeader";
import { StatCard } from "@/components/cards/StatCard";
import { EmptyPortfolio } from "@/components/funds/EmptyPortfolio";
import { ImportCasModal } from "@/components/funds/ImportCasModal";
import { useUIStore } from "@/store/ui";
import { loadSampleData } from "@/services/sampleData";
import { toast } from "sonner";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useFundsForPortfolio, usePortfolio } from "@/hooks/usePortfolio";
import { summarize, portfolioGrowth } from "@/services/analytics/portfolioEngine";
import { sectorAllocation } from "@/services/analytics/sectorEngine";
import { computeRisk } from "@/services/analytics/riskEngine";
import { inr, inrCompact } from "@/utils/format";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Dashboard · MutualIQ" },
      { name: "description", content: "Your portfolio at a glance." },
    ],
  }),
  component: Dashboard,
});

const CHART_COLORS = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
];

function Dashboard() {
  const openAddFund = useUIStore((s) => s.openAddFund);
  const openImportCas = useUIStore((s) => s.openImportCas);
  const portfolio = usePortfolio();
  const { funds } = useFundsForPortfolio(portfolio);

  const handleLoadSampleData = async () => {
    if (portfolio.length > 0) {
      toast("Replace portfolio with sample data?", {
        action: {
          label: "Replace",
          onClick: () => loadSampleData(true),
        },
      });
    } else {
      await loadSampleData(false);
    }
  };

  const ImportButton = (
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
  );

  if (portfolio.length === 0) {
    return (
      <div className="px-5 md:px-10 py-8 md:py-12">
        <PageHeader
          title="Welcome to MutualIQ"
          subtitle="Mutual fund portfolio intelligence — fully private, fully local."
        />
        <EmptyPortfolio onAdd={openAddFund} />
        <ImportCasModal />
      </div>
    );
  }

  const summary = summarize(portfolio, funds);
  const sectors = sectorAllocation(portfolio, funds);
  const risk = computeRisk(sectors, portfolio.length);
  const growth = portfolioGrowth(portfolio, funds, 365);
  const sectorPie = sectors.slice(0, 6);

  return (
    <div className="px-5 md:px-10 py-8 md:py-12">
      <PageHeader
        title="Dashboard"
        subtitle={`${portfolio.length} fund${portfolio.length > 1 ? "s" : ""} tracked`}
        action={
          <div className="flex items-center gap-3">
            {ImportButton}
            <Button variant="hero" onClick={openAddFund}>
              <PlusCircle className="h-4 w-4" /> Add Fund
            </Button>
          </div>
        }
      />
      <ImportCasModal />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <StatCard
          label="Total Invested"
          value={inr(summary.invested)}
          icon={<Wallet className="h-5 w-5" />}
          index={0}
        />
        <StatCard
          label="Current Value"
          value={inr(summary.currentValue)}
          icon={<TrendingUp className="h-5 w-5" />}
          index={1}
        />
        <StatCard
          label="Profit / Loss"
          value={inr(summary.pnl)}
          delta={summary.pnlPercent}
          icon={<PieIcon className="h-5 w-5" />}
          index={2}
        />
        <StatCard
          label="Diversification"
          value={`${risk.diversificationScore}/100`}
          icon={<Shield className="h-5 w-5" />}
          index={3}
        />
      </div>

      <div className="grid lg:grid-cols-3 gap-4">
        <ChartCard title="Portfolio growth" subtitle="NAV-based valuation" className="lg:col-span-2">
          {growth.length > 1 ? (
            <ResponsiveContainer width="100%" height={280}>
              <AreaChart data={growth}>
                <defs>
                  <linearGradient id="areaFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.5} />
                    <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="date"
                  tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                  tickFormatter={(d: string) => d.slice(3)}
                  minTickGap={40}
                />
                <YAxis
                  tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                  tickFormatter={(v) => inrCompact(v)}
                  width={70}
                />
                <Tooltip
                  contentStyle={{
                    background: "var(--popover)",
                    border: "1px solid var(--border)",
                    borderRadius: 8,
                    color: "var(--popover-foreground)",
                  }}
                  formatter={(v: number) => inr(v)}
                />
                <Area
                  type="monotone"
                  dataKey="value"
                  stroke="var(--chart-1)"
                  strokeWidth={2}
                  fill="url(#areaFill)"
                />
              </AreaChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-[280px] grid place-items-center text-sm text-muted-foreground">
              Fetching NAV history…
            </div>
          )}
        </ChartCard>

        <ChartCard title="Sector allocation" subtitle="Top sectors by weight">
          {sectorPie.length > 0 ? (
            <ResponsiveContainer width="100%" height={280}>
              <PieChart>
                <Pie
                  data={sectorPie}
                  dataKey="weight"
                  nameKey="sector"
                  innerRadius={55}
                  outerRadius={90}
                  paddingAngle={2}
                >
                  {sectorPie.map((_, i) => (
                    <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    background: "var(--popover)",
                    border: "1px solid var(--border)",
                    borderRadius: 8,
                  }}
                  formatter={(v: number) => `${v.toFixed(1)}%`}
                />
              </PieChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-[280px] grid place-items-center text-sm text-muted-foreground">
              Loading…
            </div>
          )}
          <div className="mt-2 space-y-1.5">
            {sectorPie.slice(0, 4).map((s, i) => (
              <div key={s.sector} className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ background: CHART_COLORS[i % CHART_COLORS.length] }}
                  />
                  <span>{s.sector}</span>
                </div>
                <span className="text-muted-foreground">{s.weight.toFixed(1)}%</span>
              </div>
            ))}
          </div>
        </ChartCard>
      </div>

      {risk.insights.length > 0 && (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
          className="mt-4 rounded-2xl border border-border bg-card p-5"
        >
          <div className="text-sm font-medium mb-3">Insights</div>
          <ul className="space-y-2 text-sm text-muted-foreground">
            {risk.insights.map((i) => (
              <li key={i} className="flex gap-2">
                <span className="text-primary">›</span>
                {i}
              </li>
            ))}
          </ul>
        </motion.div>
      )}
    </div>
  );
}

export function ChartCard({
  title,
  subtitle,
  className = "",
  children,
}: {
  title: string;
  subtitle?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4 }}
      className={`rounded-2xl border border-border bg-card p-5 shadow-elegant ${className}`}
    >
      <div className="mb-4">
        <div className="font-display text-base font-semibold">{title}</div>
        {subtitle && <div className="text-xs text-muted-foreground mt-0.5">{subtitle}</div>}
      </div>
      {children}
    </motion.div>
  );
}
