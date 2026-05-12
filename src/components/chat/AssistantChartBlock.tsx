import {
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { AssistantChartBlock as AssistantChartBlockData } from "@/services/llm/chartBlocks";
import { inrCompact, num } from "@/utils/format";

const COLORS = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
  "#0f766e",
  "#ca8a04",
];

function formatValue(format: AssistantChartBlockData["format"], value: unknown) {
  const numeric = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numeric)) return String(value ?? "");
  if (format === "currency") return inrCompact(numeric);
  if (format === "percent") return `${num(numeric)}%`;
  return num(numeric);
}

export function AssistantChartBlock({ chart }: { chart: AssistantChartBlockData }) {
  return (
    <div className="rounded-xl border border-border/70 bg-background/70 p-3 shadow-sm">
      {(chart.title || chart.description) && (
        <div className="mb-3">
          {chart.title && <div className="text-sm font-semibold text-foreground">{chart.title}</div>}
          {chart.description && (
            <div className="mt-1 text-xs text-muted-foreground">{chart.description}</div>
          )}
        </div>
      )}

      <div className="h-56 w-full">
        {chart.type === "pie" ? (
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={chart.data}
                dataKey={chart.valueKey}
                nameKey={chart.nameKey}
                innerRadius={48}
                outerRadius={78}
                paddingAngle={2}
              >
                {chart.data.map((entry, index) => (
                  <Cell
                    key={`${entry[chart.nameKey] ?? index}`}
                    fill={COLORS[index % COLORS.length]}
                  />
                ))}
              </Pie>
              <Tooltip
                formatter={(value) => formatValue(chart.format, value)}
                contentStyle={{
                  background: "var(--popover)",
                  border: "1px solid var(--border)",
                  borderRadius: 10,
                }}
              />
            </PieChart>
          </ResponsiveContainer>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chart.data}>
              <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey={chart.xKey}
                tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                minTickGap={28}
              />
              <YAxis
                tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                tickFormatter={(value) => formatValue(chart.format, value)}
                width={72}
              />
              <Tooltip
                formatter={(value) => formatValue(chart.format, value)}
                contentStyle={{
                  background: "var(--popover)",
                  border: "1px solid var(--border)",
                  borderRadius: 10,
                }}
              />
              <Line
                type="monotone"
                dataKey={chart.yKey}
                stroke="var(--chart-1)"
                strokeWidth={2.5}
                dot={false}
                activeDot={{ r: 4 }}
              />
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>

      {chart.type === "pie" && (
        <div className="mt-3 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
          {chart.data.slice(0, 6).map((entry, index) => (
            <div
              key={`${entry[chart.nameKey] ?? index}`}
              className="flex items-center justify-between gap-2 text-[11px]"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ background: COLORS[index % COLORS.length] }}
                />
                <span className="truncate text-foreground">{String(entry[chart.nameKey] ?? "")}</span>
              </div>
              <span className="shrink-0 text-muted-foreground">
                {formatValue(chart.format, entry[chart.valueKey])}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
