import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { motion, AnimatePresence } from "framer-motion";
import { Search, Loader2, X, ArrowLeft, CheckCircle2 } from "lucide-react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useUIStore } from "@/store/ui";
import { searchFunds, getFundDetails, getFundHoldings } from "@/services/api/mfApi";
import { db } from "@/services/storage/db";
import { toast } from "sonner";
import type { FundSearchResult } from "@/types";

export function AddFundModal() {
  const open = useUIStore((s) => s.addFundOpen);
  const close = useUIStore((s) => s.closeAddFund);
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [selected, setSelected] = useState<FundSearchResult | null>(null);
  const [units, setUnits] = useState("");
  const [buyNav, setBuyNav] = useState("");
  const [date, setDate] = useState("");
  const [mode, setMode] = useState<"SIP" | "Lump Sum">("Lump Sum");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(query), 300);
    return () => clearTimeout(t);
  }, [query]);

  useEffect(() => {
    if (!open) {
      setTimeout(() => {
        setQuery("");
        setSelected(null);
        setUnits("");
        setBuyNav("");
        setDate("");
        setMode("Lump Sum");
      }, 200);
    }
  }, [open]);

  const { data: results = [], isFetching } = useQuery({
    queryKey: ["search", debounced],
    queryFn: () => searchFunds(debounced),
    enabled: debounced.length >= 2,
    staleTime: 1000 * 60 * 5,
  });

  const save = async () => {
    if (!selected) return;
    const u = parseFloat(units);
    const n = parseFloat(buyNav);
    if (!u || !n) {
      toast.error("Enter valid units and buy NAV");
      return;
    }
    setSaving(true);
    try {
      const details = await getFundDetails(selected.schemeCode);
      const holdings = await getFundHoldings(selected.schemeCode, details.schemeCategory, (details as any).familyId);
      await db.cachedFunds.put({
        amfiCode: selected.schemeCode,
        details,
        holdings,
        updatedAt: Date.now(),
      });
      await db.portfolio.add({
        amfiCode: selected.schemeCode,
        schemeName: selected.schemeName,
        units: u,
        buyNav: n,
        investedAmount: u * n,
        investmentDate: date || undefined,
        mode,
        createdAt: Date.now(),
      });
      toast.success("Fund added to portfolio", {
        icon: <CheckCircle2 className="h-4 w-4 text-success" />,
      });
      close();
    } catch (e) {
      toast.error("Failed to add fund");
      console.error(e);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && close()}>
      <DialogContent className="max-w-2xl sm:max-w-2xl top-[10vh] sm:top-[10vh] translate-y-0 sm:translate-y-0 p-0 overflow-hidden bg-gradient-surface border-border shadow-glow">
        <div className="px-6 py-5 border-b border-border flex items-center gap-4 bg-background/50 backdrop-blur-sm pr-14">
          {selected && (
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setSelected(null)}
              className="h-10 w-10 shrink-0 rounded-full hover:bg-secondary/80"
            >
              <ArrowLeft className="h-5 w-5" />
            </Button>
          )}
          <div className="flex-1 min-w-0">
            <div className="font-display text-xl font-semibold text-foreground truncate">
              {selected ? "Investment Details" : "Search Mutual Fund"}
            </div>
            <div className="text-sm text-muted-foreground mt-1 truncate">
              {selected ? selected.schemeName : "Search Axis, HDFC, Parag Parikh…"}
            </div>
          </div>
        </div>

        <AnimatePresence mode="wait">
          {!selected ? (
            <motion.div
              key="search"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="p-6 pt-4"
            >
              <div className="relative group">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground group-focus-within:text-primary transition-colors" />
                <Input
                  autoFocus
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Type fund name or AMFI code…"
                  className="pl-12 h-14 text-base bg-background/50 border-border/60 hover:border-border focus:border-primary/50 shadow-sm transition-all rounded-xl"
                />
              </div>
              <div className="mt-4 max-h-80 overflow-y-auto space-y-1.5">
                {isFetching && (
                  <div className="flex items-center justify-center py-8 text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin mr-2" /> Searching…
                  </div>
                )}
                {!isFetching && debounced.length < 2 && (
                  <div className="text-center text-sm text-muted-foreground py-8">
                    Type at least 2 characters to search.
                  </div>
                )}
                {!isFetching && debounced.length >= 2 && results.length === 0 && (
                  <div className="text-center text-sm text-muted-foreground py-8">
                    No funds found.
                  </div>
                )}
                {results.map((r) => (
                  <button
                    key={r.schemeCode}
                    onClick={() => setSelected(r)}
                    className="w-full text-left px-5 py-4 rounded-xl hover:bg-secondary/40 border border-transparent hover:border-border/50 transition-all flex items-center justify-between group"
                  >
                    <div className="flex-1 min-w-0 pr-4">
                      <div className="text-[15px] font-medium text-foreground group-hover:text-primary transition-colors line-clamp-1">{r.schemeName}</div>
                      <div className="text-[13px] text-muted-foreground mt-1 flex items-center gap-2">
                        <span className="px-1.5 py-0.5 rounded bg-secondary/50 border border-border/50 text-[10px] uppercase font-semibold">AMFI {r.schemeCode}</span>
                        {r.amc && <span className="line-clamp-1 flex-1">{r.amc}</span>}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </motion.div>
          ) : (
            <motion.div
              key="form"
              initial={{ opacity: 0, x: 12 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0 }}
              className="p-6 pt-4 space-y-4"
            >
              <div className="grid grid-cols-2 gap-3">
                <Field label="Units" hint="e.g. 10.25">
                  <Input
                    type="number"
                    step="0.001"
                    value={units}
                    onChange={(e) => setUnits(e.target.value)}
                    placeholder="0.00"
                  />
                </Field>
                <Field label="Avg Buy NAV (₹)" hint="e.g. 65.50">
                  <Input
                    type="number"
                    step="0.01"
                    value={buyNav}
                    onChange={(e) => setBuyNav(e.target.value)}
                    placeholder="0.00"
                  />
                </Field>
                <Field label="Investment Date" hint="Optional">
                  <Input
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                  />
                </Field>
                <Field label="Mode" hint="Optional">
                  <div className="grid grid-cols-2 gap-2 h-9">
                    {(["Lump Sum", "SIP"] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setMode(m)}
                        className={`rounded-md text-sm font-medium border transition-colors ${
                          mode === m
                            ? "bg-primary text-primary-foreground border-primary"
                            : "bg-background border-border text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                </Field>
              </div>
              {units && buyNav && (
                <div className="rounded-lg bg-background border border-border px-4 py-3 text-sm">
                  <span className="text-muted-foreground">Invested Amount:</span>{" "}
                  <span className="font-display font-semibold text-base">
                    ₹{(parseFloat(units) * parseFloat(buyNav)).toLocaleString("en-IN")}
                  </span>
                </div>
              )}
              <Button
                variant="hero"
                size="lg"
                className="w-full"
                onClick={save}
                disabled={saving}
              >
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                Save to Portfolio
              </Button>
            </motion.div>
          )}
        </AnimatePresence>
      </DialogContent>
    </Dialog>
  );
}

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <div className="flex items-baseline justify-between mb-1.5">
        <label className="text-xs font-medium text-foreground">{label}</label>
        {hint && <span className="text-[10px] text-muted-foreground">{hint}</span>}
      </div>
      {children}
    </div>
  );
}
