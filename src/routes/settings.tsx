import { createFileRoute } from "@tanstack/react-router";
import { Trash2, Database, Lock, Sun, Moon, Monitor, Palette } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { db } from "@/services/storage/db";
import { toast } from "sonner";
import { useUIStore } from "@/store/ui";
import { LLMProviders } from "@/components/settings/LLMProviders";

export const Route = createFileRoute("/settings")({
  head: () => ({
    meta: [
      { title: "Settings · MutualIQ" },
      { name: "description", content: "Manage your local data." },
    ],
  }),
  component: Settings,
});

function Settings() {
  const reset = async () => {
    if (!confirm("Delete all portfolio, cached fund, and AI chat data from this browser?")) return;
    await db.transaction("rw", db.portfolio, db.cachedFunds, db.chats, db.messages, async () => {
      await db.portfolio.clear();
      await db.cachedFunds.clear();
      await db.chats.clear();
      await db.messages.clear();
    });
    toast.success("All local data cleared");
  };

  const exportData = async () => {
    const portfolio = await db.portfolio.toArray();
    const blob = new Blob([JSON.stringify(portfolio, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `mutualiq-portfolio-${Date.now()}.json`;
    a.click();
  };

  const { theme, setTheme } = useUIStore();

  return (
    <div className="px-5 md:px-10 py-8 md:py-12 space-y-6">
      <PageHeader title="Settings" subtitle="Your data lives only in this browser" />

      <div className="grid md:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-border bg-card p-5">
          <div className="h-10 w-10 rounded-xl bg-primary/15 text-primary grid place-items-center mb-3">
            <Lock className="h-5 w-5" />
          </div>
          <div className="font-display font-semibold">Privacy first</div>
          <p className="text-sm text-muted-foreground mt-1">
            No sign-up. No backend. All portfolio data is stored in IndexedDB on your device.
          </p>
        </div>
        <div className="rounded-2xl border border-border bg-card p-5">
          <div className="h-10 w-10 rounded-xl bg-primary/15 text-primary grid place-items-center mb-3">
            <Database className="h-5 w-5" />
          </div>
          <div className="font-display font-semibold">Export your data</div>
          <p className="text-sm text-muted-foreground mt-1 mb-3">
            Download a JSON snapshot of your portfolio.
          </p>
          <Button variant="outline" size="sm" onClick={exportData}>
            Export JSON
          </Button>
        </div>
      </div>

      <div className="rounded-2xl border border-border bg-card p-5">
        <div className="h-10 w-10 rounded-xl bg-primary/15 text-primary grid place-items-center mb-3">
          <Palette className="h-5 w-5" />
        </div>
        <div className="font-display font-semibold">Appearance</div>
        <p className="text-sm text-muted-foreground mt-1 mb-4">
          Choose your preferred theme for the interface.
        </p>
        <div className="inline-flex bg-background border border-border rounded-lg p-1">
          {(
            [
              { id: "light", label: "Light", icon: Sun },
              { id: "dark", label: "Dark", icon: Moon },
              { id: "system", label: "System", icon: Monitor },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              onClick={() => setTheme(t.id)}
              className={`flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium transition-colors ${
                theme === t.id
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground hover:bg-secondary/50"
              }`}
            >
              <t.icon className="h-4 w-4" />
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <LLMProviders />

      <div className="mt-4 rounded-2xl border border-destructive/30 bg-destructive/5 p-5">
        <div className="font-display font-semibold text-destructive">Danger zone</div>
        <p className="text-sm text-muted-foreground mt-1 mb-3">
          Permanently clear your portfolio, cached fund data, and AI chat history.
        </p>
        <Button variant="destructive" size="sm" onClick={reset}>
          <Trash2 className="h-4 w-4" /> Reset all data
        </Button>
      </div>
    </div>
  );
}
