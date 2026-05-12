import { Link, useRouterState } from "@tanstack/react-router";
import { useState } from "react";
import {
  LayoutDashboard,
  Briefcase,
  BarChart3,
  GitCompare,
  Settings,
  TrendingUp,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  Heart
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { Button } from "@/components/ui/button";

const items = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard },
  { to: "/portfolio", label: "Portfolio", icon: Briefcase },
  { to: "/analytics", label: "Analytics", icon: BarChart3 },
  { to: "/compare", label: "Compare", icon: GitCompare },
  { to: "/chat", label: "AI Chat", icon: Sparkles },
  { to: "/settings", label: "Settings", icon: Settings },
] as const;

export function AppShell({ children }: { children: React.ReactNode }) {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const [isMini, setIsMini] = useState(false);

  return (
    <div className="min-h-screen w-full flex bg-background">
      {/* Desktop sidebar */}
      <aside 
        className={`hidden md:flex flex-col bg-sidebar border-r border-sidebar-border sticky top-0 h-screen transition-all duration-300 ease-in-out relative ${isMini ? 'w-20' : 'w-64'}`}
      >
        <Button
          variant="ghost"
          size="icon"
          onClick={() => setIsMini(!isMini)}
          className={`absolute h-7 w-7 rounded-full border border-border bg-background shadow-sm z-50 hover:bg-muted text-muted-foreground ${
            isMini ? "right-2 top-16" : "right-3 top-6"
          }`}
        >
          {isMini ? <ChevronRight className="h-3 w-3" /> : <ChevronLeft className="h-3 w-3" />}
        </Button>

        <Link to="/" className={`flex items-center py-6 transition-all overflow-hidden ${isMini ? 'justify-center px-0' : 'px-6 gap-2'}`}>
          <div className="h-9 w-9 rounded-lg bg-gradient-primary grid place-items-center shadow-glow shrink-0">
            <TrendingUp className="h-5 w-5 text-primary-foreground" />
          </div>
          <AnimatePresence>
            {!isMini && (
              <motion.div 
                initial={{ opacity: 0, width: 0 }}
                animate={{ opacity: 1, width: "auto" }}
                exit={{ opacity: 0, width: 0 }}
                className="font-display text-xl font-semibold tracking-tight whitespace-nowrap overflow-hidden"
              >
                Mutual<span className="text-primary">IQ</span>
              </motion.div>
            )}
          </AnimatePresence>
        </Link>
        <nav className="flex-1 px-3 space-y-1 overflow-hidden">
          {items.map((it) => {
            const active = it.to === "/" ? path === "/" : path.startsWith(it.to);
            return (
              <Link
                key={it.to}
                to={it.to}
                title={isMini ? it.label : undefined}
                className={`relative flex items-center gap-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                  active
                    ? "text-sidebar-primary-foreground"
                    : "text-sidebar-foreground/70 hover:text-sidebar-foreground hover:bg-sidebar-accent"
                } ${isMini ? 'justify-center px-0' : 'px-3'}`}
              >
                {active && (
                  <motion.div
                    layoutId="activeNav"
                    className="absolute inset-0 bg-gradient-primary rounded-lg shadow-glow"
                    transition={{ type: "spring", stiffness: 380, damping: 30 }}
                  />
                )}
                <it.icon className="h-4 w-4 relative z-10 shrink-0" />
                <AnimatePresence>
                  {!isMini && (
                    <motion.span
                      initial={{ opacity: 0, width: 0 }}
                      animate={{ opacity: 1, width: "auto" }}
                      exit={{ opacity: 0, width: 0 }}
                      className="relative z-10 whitespace-nowrap overflow-hidden"
                    >
                      {it.label}
                    </motion.span>
                  )}
                </AnimatePresence>
              </Link>
            );
          })}
        </nav>
        <div
          className={`px-6 py-4 text-xs text-muted-foreground border-t border-sidebar-border overflow-hidden transition-all duration-300 ${isMini ? 'opacity-0 h-0 p-0 border-transparent' : 'opacity-100'}`}
        >
          <div className="whitespace-nowrap">100% local · No signup</div>
          <div className="mt-1 flex items-center gap-1.5 whitespace-nowrap text-sidebar-foreground/70">
            <span>Made with</span>
            <Heart className="h-3.5 w-3.5 fill-current text-rose-500" />
            <span>gadgetvala</span>
          </div>
        </div>
      </aside>

      {/* Main */}
      <main className="flex-1 min-w-0 pb-20 md:pb-0 transition-all duration-300 relative z-0">
        <div className="md:hidden flex items-center gap-2 px-5 py-4 border-b border-border bg-sidebar sticky top-0 z-30">
          <div className="h-7 w-7 rounded-md bg-gradient-primary grid place-items-center">
            <TrendingUp className="h-4 w-4 text-primary-foreground" />
          </div>
          <div className="font-display text-lg font-semibold">
            Mutual<span className="text-primary">IQ</span>
          </div>
        </div>
        {children}
      </main>

      {/* Mobile bottom nav */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-sidebar/95 backdrop-blur border-t border-sidebar-border">
        <div className="grid grid-cols-6">
          {items.map((it) => {
            const active = it.to === "/" ? path === "/" : path.startsWith(it.to);
            return (
              <Link
                key={it.to}
                to={it.to}
                className={`flex flex-col items-center justify-center py-2.5 text-[10px] ${
                  active ? "text-primary" : "text-muted-foreground"
                }`}
              >
                <it.icon className="h-5 w-5 mb-0.5" />
                {it.label}
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
