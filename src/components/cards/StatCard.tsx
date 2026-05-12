import { motion } from "framer-motion";
import { TrendingUp, TrendingDown } from "lucide-react";
import type { ReactNode } from "react";

export function StatCard({
  label,
  value,
  delta,
  icon,
  index = 0,
}: {
  label: string;
  value: string;
  delta?: number;
  icon?: ReactNode;
  index?: number;
}) {
  const positive = (delta ?? 0) >= 0;
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: index * 0.06 }}
      className="relative overflow-hidden rounded-2xl border border-border bg-gradient-surface p-5 shadow-elegant"
    >
      <div className="absolute inset-0 bg-gradient-glow opacity-60 pointer-events-none" />
      <div className="relative flex flex-col gap-1">
        <div className="flex items-center justify-between w-full">
          <div className="text-xs uppercase tracking-wider text-muted-foreground font-medium">
            {label}
          </div>
          {icon && (
            <div className="text-primary/80">
              {icon}
            </div>
          )}
        </div>
        <div className="font-display text-2xl md:text-3xl font-semibold mt-1 truncate" title={value}>
          {value}
        </div>
        {typeof delta === "number" && (
          <div className="mt-1">
            <div
              className={`inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-md ${
                positive
                  ? "bg-success/15 text-success"
                  : "bg-destructive/15 text-destructive"
              }`}
            >
              {positive ? (
                <TrendingUp className="h-3 w-3" />
              ) : (
                <TrendingDown className="h-3 w-3" />
              )}
              {delta >= 0 ? "+" : ""}
              {delta.toFixed(2)}%
            </div>
          </div>
        )}
      </div>
    </motion.div>
  );
}
