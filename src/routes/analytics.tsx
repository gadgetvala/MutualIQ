import { createFileRoute } from "@tanstack/react-router";
import { motion } from "framer-motion";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";
import { AlertTriangle, Activity, Layers } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { EmptyPortfolio } from "@/components/funds/EmptyPortfolio";
import { useFundsForPortfolio, usePortfolio } from "@/hooks/usePortfolio";
import { useUIStore } from "@/store/ui";
import { sectorAllocation } from "@/services/analytics/sectorEngine";
import { computeRisk } from "@/services/analytics/riskEngine";
import { overlapMatrix } from "@/services/analytics/overlapEngine";
import { StatCard } from "@/components/cards/StatCard";

export const Route = createFileRoute("/analytics")({
  head: () => ({
    meta: [
      { title: "Analytics · MutualIQ" },
      { name: "description", content: "Overlap, sector, and risk analysis of your portfolio." },
    ],
  }),
  component: Analytics,
});

function Analytics() {
  const portfolio = usePortfolio();
  const { funds } = useFundsForPortfolio(portfolio);
  const openAddFund = useUIStore((s) => s.openAddFund);

  if (portfolio.length === 0) {
    return (
      <div className="px-5 md:px-10 py-8 md:py-12">
        <PageHeader title="Analytics" subtitle="Insights into your portfolio" />
        <EmptyPortfolio onAdd={openAddFund} />
      </div>
    );
  }

  const sectors = sectorAllocation(portfolio, funds);
  const risk = computeRisk(sectors, portfolio.length);
  const fundList = portfolio
    .map((p) => funds[p.amfiCode])
    .filter((f): f is NonNullable<typeof f> => Boolean(f));
  const matrix = overlapMatrix(fundList);

  const overlapColor = (v: number) => {
    if (v < 15) return "bg-success/15 text-success border-success/30";
    if (v < 35) return "bg-warning/15 text-warning border-warning/30";
    return "bg-destructive/15 text-destructive border-destructive/30";
  };

  return (
    <div className="px-5 md:px-10 py-8 md:py-12">
      <PageHeader title="Analytics" subtitle="Where your money truly lives" />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <StatCard
          label="Diversification"
          value={`${risk.diversificationScore}/100`}
          icon={<Activity className="h-5 w-5" />}
        />
        <StatCard
          label="Concentration"
          value={`${risk.concentrationScore}`}
          icon={<AlertTriangle className="h-5 w-5" />}
          index={1}
        />
        <StatCard
          label="Sectors"
          value={String(sectors.length)}
          icon={<Layers className="h-5 w-5" />}
          index={2}
        />
        <StatCard
          label="Funds"
          value={String(portfolio.length)}
          icon={<Layers className="h-5 w-5" />}
          index={3}
        />
      </div>

      <div className="grid lg:grid-cols-2 gap-4 mb-4">
        <Card title="Sector breakdown" subtitle="Effective sector exposure across funds">
          {sectors.length > 0 ? (
            <ResponsiveContainer width="100%" height={320}>
              <BarChart data={sectors} layout="vertical" margin={{ left: 12 }}>
                <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" horizontal={false} />
                <XAxis
                  type="number"
                  tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                  tickFormatter={(v) => `${v}%`}
                />
                <YAxis
                  type="category"
                  dataKey="sector"
                  tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                  width={100}
                />
                <Tooltip
                  cursor={{ fill: "var(--muted)" }}
                  contentStyle={{
                    background: "var(--popover)",
                    border: "1px solid var(--border)",
                    borderRadius: 8,
                  }}
                  formatter={(v: number) => `${v.toFixed(2)}%`}
                />
                <Bar dataKey="weight" fill="var(--chart-1)" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <Loading />
          )}
        </Card>

        <Card title="Insights" subtitle="What your data is telling us">
          <ul className="space-y-3">
            {risk.insights.length === 0 && (
              <li className="text-sm text-muted-foreground">
                Add a few funds to start seeing tailored insights.
              </li>
            )}
            {risk.insights.map((i, idx) => (
              <motion.li
                key={i}
                initial={{ opacity: 0, x: -6 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: idx * 0.05 }}
                className="flex gap-3 rounded-lg border border-border bg-secondary/40 p-3 text-sm"
              >
                <div className="h-7 w-7 rounded-md bg-primary/15 text-primary grid place-items-center shrink-0">
                  <AlertTriangle className="h-4 w-4" />
                </div>
                <span>{i}</span>
              </motion.li>
            ))}
          </ul>
        </Card>
      </div>

      <Card title="Overlap matrix" subtitle="How much your funds duplicate each other">
        {matrix.length === 0 ? (
          <div className="text-sm text-muted-foreground py-8 text-center">
            Add at least 2 funds to see overlap.
          </div>
        ) : (
          <div className="space-y-2">
            {matrix.map((m) => (
              <motion.div
                key={`${m.a}-${m.b}`}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                className="flex items-center gap-3 rounded-lg border border-border bg-secondary/30 px-4 py-3"
              >
                <div className="flex-1 min-w-0">
                  <div className="text-sm line-clamp-1">{m.aName}</div>
                  <div className="text-xs text-muted-foreground line-clamp-1">vs {m.bName}</div>
                </div>
                <div
                  className={`px-3 py-1 rounded-md border text-sm font-medium tabular-nums ${overlapColor(
                    m.overlap,
                  )}`}
                >
                  {m.overlap.toFixed(1)}%
                </div>
              </motion.div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

function Card({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-border bg-card p-5 shadow-elegant">
      <div className="mb-4">
        <div className="font-display text-base font-semibold">{title}</div>
        {subtitle && <div className="text-xs text-muted-foreground mt-0.5">{subtitle}</div>}
      </div>
      {children}
    </div>
  );
}

function Loading() {
  return (
    <div className="h-[320px] grid place-items-center text-sm text-muted-foreground">
      Loading…
    </div>
  );
}
