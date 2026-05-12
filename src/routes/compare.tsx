import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { motion } from "framer-motion";
import {
  ResponsiveContainer,
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  Radar,
  Tooltip,
} from "recharts";
import { PageHeader } from "@/components/layout/PageHeader";
import { EmptyPortfolio } from "@/components/funds/EmptyPortfolio";
import { useFundsForPortfolio, usePortfolio } from "@/hooks/usePortfolio";
import { useUIStore } from "@/store/ui";

export const Route = createFileRoute("/compare")({
  head: () => ({
    meta: [
      { title: "Compare Funds · MutualIQ" },
      { name: "description", content: "Compare 2–4 mutual funds side by side." },
    ],
  }),
  component: ComparePage,
});

function ComparePage() {
  const portfolio = usePortfolio();
  const { funds } = useFundsForPortfolio(portfolio);
  const openAddFund = useUIStore((s) => s.openAddFund);
  const [selected, setSelected] = useState<string[]>([]);

  if (portfolio.length === 0) {
    return (
      <div className="px-5 md:px-10 py-8 md:py-12">
        <PageHeader title="Compare Funds" subtitle="Side-by-side comparison" />
        <EmptyPortfolio onAdd={openAddFund} />
      </div>
    );
  }

  const toggle = (code: string) => {
    setSelected((prev) =>
      prev.includes(code)
        ? prev.filter((c) => c !== code)
        : prev.length < 4
          ? [...prev, code]
          : prev,
    );
  };

  // Build radar data from holdings: top 6 sectors
  const sectorSet = new Set<string>();
  selected.forEach((c) => funds[c]?.holdings.forEach((h) => sectorSet.add(h.sector)));
  const sectors = Array.from(sectorSet).slice(0, 8);
  const radarData = sectors.map((s) => {
    const point: Record<string, string | number> = { sector: s };
    selected.forEach((c) => {
      const f = funds[c];
      const wt = f?.holdings.filter((h) => h.sector === s).reduce((a, b) => a + b.weight, 0) ?? 0;
      point[f?.details.schemeName.slice(0, 18) ?? c] = +wt.toFixed(1);
    });
    return point;
  });

  const colors = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)"];

  return (
    <div className="px-5 md:px-10 py-8 md:py-12">
      <PageHeader
        title="Compare Funds"
        subtitle={`Pick up to 4 — selected ${selected.length}/4`}
      />

      <div className="grid md:grid-cols-2 gap-4 mb-6">
        {portfolio.map((p) => {
          const isSel = selected.includes(p.amfiCode);
          const f = funds[p.amfiCode];
          return (
            <button
              key={p.id}
              onClick={() => toggle(p.amfiCode)}
              className={`text-left rounded-xl border p-4 transition-all ${
                isSel
                  ? "border-primary bg-primary/10 shadow-glow"
                  : "border-border bg-card hover:border-primary/40"
              }`}
            >
              <div className="text-sm font-medium line-clamp-1">{p.schemeName}</div>
              <div className="text-xs text-muted-foreground mt-1 flex items-center gap-2">
                <span>{f?.details.fundHouse ?? "—"}</span>
                <span>·</span>
                <span>{f?.details.schemeCategory ?? "—"}</span>
              </div>
            </button>
          );
        })}
      </div>

      {selected.length >= 2 ? (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-2xl border border-border bg-card p-5 shadow-elegant"
        >
          <div className="font-display text-base font-semibold mb-4">
            Sector exposure radar
          </div>
          <ResponsiveContainer width="100%" height={400}>
            <RadarChart data={radarData}>
              <PolarGrid stroke="var(--border)" />
              <PolarAngleAxis
                dataKey="sector"
                tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
              />
              {selected.map((c, i) => {
                const name = funds[c]?.details.schemeName.slice(0, 18) ?? c;
                return (
                  <Radar
                    key={c}
                    name={name}
                    dataKey={name}
                    stroke={colors[i]}
                    fill={colors[i]}
                    fillOpacity={0.25}
                  />
                );
              })}
              <Tooltip
                contentStyle={{
                  background: "var(--popover)",
                  border: "1px solid var(--border)",
                  borderRadius: 8,
                }}
              />
            </RadarChart>
          </ResponsiveContainer>
        </motion.div>
      ) : (
        <div className="rounded-2xl border border-dashed border-border bg-card/50 p-10 text-center text-sm text-muted-foreground">
          Select at least 2 funds to compare.
        </div>
      )}
    </div>
  );
}
