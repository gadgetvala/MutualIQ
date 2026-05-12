import { motion, AnimatePresence } from "framer-motion";
import { Activity, Clock, Cpu, Server, Zap, X } from "lucide-react";
import { useApiMonitorStore } from "@/store/apiMonitor";
import { formatDistanceToNow } from "date-fns";

export function ApiMonitor() {
  const { calls, isOpen, toggleOpen } = useApiMonitorStore();

  if (calls.length === 0) return null;

  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col items-end pointer-events-none">
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.95 }}
            className="mb-4 w-96 rounded-xl border border-border bg-card/95 backdrop-blur-md shadow-elegant overflow-hidden pointer-events-auto flex flex-col max-h-[60vh]"
          >
            <div className="p-3 border-b border-border bg-secondary/50 flex items-center justify-between">
              <div className="flex items-center gap-2 text-foreground font-medium text-sm">
                <Activity className="h-4 w-4 text-primary" />
                API Health Monitor
              </div>
              <button
                onClick={toggleOpen}
                className="text-muted-foreground hover:text-foreground transition-colors p-1"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="overflow-y-auto p-0 flex-1">
              <table className="w-full text-left text-xs">
                <thead className="bg-secondary/30 text-muted-foreground sticky top-0 backdrop-blur-sm z-10">
                  <tr>
                    <th className="px-3 py-2 font-medium">Endpoint</th>
                    <th className="px-3 py-2 font-medium text-right">Time</th>
                    <th className="px-3 py-2 font-medium text-right">Usage</th>
                  </tr>
                </thead>
                <tbody>
                  {calls.map((call) => {
                    const isLlm = call.source === "llm";
                    const isMfdata = call.url.includes("mfdata.in");
                    const path = isLlm
                      ? `${call.provider ?? "llm"} / ${call.model ?? "unknown"}`
                      : (() => {
                          const url = new URL(call.url);
                          return url.pathname + url.search;
                        })();

                    return (
                      <tr
                        key={call.id}
                        className="border-b border-border/50 last:border-0 hover:bg-secondary/20"
                      >
                        <td className="px-3 py-2 max-w-[150px]">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`inline-block w-2 h-2 rounded-full ${call.status >= 200 && call.status < 300 ? "bg-success" : "bg-destructive"}`}
                            />
                            {isLlm ? (
                              <Cpu className="h-3 w-3 text-primary shrink-0" />
                            ) : null}
                            <div className="truncate font-mono text-[10px]" title={path}>
                              {path}
                            </div>
                          </div>
                          <div className="text-[9px] text-muted-foreground mt-0.5 ml-3.5">
                            {formatDistanceToNow(call.timestamp, { addSuffix: true })}
                          </div>
                        </td>
                        <td className="px-3 py-2 text-right">
                          <div
                            className={`inline-flex items-center gap-1 font-mono ${call.responseTimeMs > 500 ? "text-warning" : "text-foreground"}`}
                          >
                            <Clock className="h-3 w-3" />
                            {call.responseTimeMs}ms
                          </div>
                        </td>
                        <td className="px-3 py-2 text-right">
                          {isLlm ? (
                            <div className="inline-flex flex-col items-end text-[10px] leading-tight">
                              <span className="font-mono text-foreground">
                                {call.totalTokens != null ? `${call.totalTokens} total` : "No usage"}
                              </span>
                              <span className="text-muted-foreground">
                                {call.inputTokens != null || call.outputTokens != null
                                  ? `${call.inputTokens ?? 0} in / ${call.outputTokens ?? 0} out`
                                  : "tokens unavailable"}
                              </span>
                            </div>
                          ) : isMfdata && call.rateLimitRemaining ? (
                            <div className="inline-flex items-center gap-1 font-mono text-foreground">
                              <Zap className="h-3 w-3 text-primary" />
                              {call.rateLimitRemaining}/{call.rateLimitLimit}
                            </div>
                          ) : (
                            <span className="text-muted-foreground text-[10px]">N/A</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <button
        onClick={toggleOpen}
        className="pointer-events-auto flex items-center gap-2 bg-primary text-primary-foreground px-4 py-2 rounded-full shadow-glow font-medium text-sm hover:scale-105 transition-transform"
      >
        <Server className="h-4 w-4" />
        <span>API {isOpen ? "Open" : "Monitor"}</span>
        <div className="ml-1 flex items-center justify-center bg-primary-foreground/20 rounded-full px-2 py-0.5 text-xs">
          {calls.length}
        </div>
      </button>
    </div>
  );
}
