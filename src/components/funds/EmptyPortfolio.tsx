import { motion } from "framer-motion";
import { PlusCircle, Sparkles, Coins, TrendingUp, FileUp, Clock, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useUIStore } from "@/store/ui";
import { loadSampleData } from "@/services/sampleData";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export function EmptyPortfolio({ onAdd }: { onAdd: () => void }) {
  const { openImportCas } = useUIStore();
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5 }}
      className="relative overflow-hidden rounded-3xl border border-border bg-gradient-surface p-10 md:p-16 text-center shadow-elegant"
    >
      <div className="absolute inset-0 bg-gradient-glow pointer-events-none" />
      <div className="relative">
        <div className="mx-auto mb-6 relative h-32 w-32">
          <motion.div
            animate={{ y: [0, -6, 0] }}
            transition={{ duration: 4, repeat: Infinity, ease: "easeInOut" }}
            className="absolute inset-0 grid place-items-center"
          >
            <div className="h-24 w-24 rounded-full bg-gradient-primary shadow-glow grid place-items-center">
              <Coins className="h-10 w-10 text-primary-foreground" />
            </div>
          </motion.div>
          <motion.div
            animate={{ rotate: [0, 8, 0] }}
            transition={{ duration: 5, repeat: Infinity, ease: "easeInOut" }}
            className="absolute -top-2 -right-2 h-10 w-10 rounded-xl bg-card border border-border grid place-items-center"
          >
            <TrendingUp className="h-5 w-5 text-success" />
          </motion.div>
          <motion.div
            animate={{ scale: [1, 1.15, 1] }}
            transition={{ duration: 3, repeat: Infinity }}
            className="absolute -bottom-1 -left-2 h-9 w-9 rounded-xl bg-card border border-border grid place-items-center"
          >
            <Sparkles className="h-5 w-5 text-warning" />
          </motion.div>
        </div>
        <h2 className="font-display text-2xl md:text-3xl font-semibold">
          Your portfolio starts here.
        </h2>
        <p className="text-muted-foreground mt-2 max-w-md mx-auto">
          Track NAV, detect overlap across funds, and see your true diversification — all
          stored privately in your browser.
        </p>
        <div className="mt-8 flex items-center justify-center gap-3 flex-wrap">
          <Button variant="hero" size="lg" onClick={onAdd}>
            <PlusCircle className="h-4 w-4" />
            Add Your First Fund
          </Button>
          
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="lg" className="gap-2">
                Import Existing <ChevronDown className="h-4 w-4 opacity-50" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="center" className="w-56">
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
              <DropdownMenuItem onSelect={() => loadSampleData(false)} className="gap-2">
                <Sparkles className="h-4 w-4 text-warning" />
                <span>Load Sample Data</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </motion.div>
  );
}
