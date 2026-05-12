import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Bot, Plus, Sparkles, Trash2, Check, Eye, EyeOff, KeyRound, Cpu } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { useLLMStore } from "@/store/llm";
import { PROVIDERS, type ProviderMeta } from "@/services/llm/catalog";

export function LLMProviders() {
  const { connected, addOrUpdateProvider, removeProvider } = useLLMStore();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [activeProvider, setActiveProvider] = useState<ProviderMeta | null>(null);
  const [apiKey, setApiKey] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [selectedModels, setSelectedModels] = useState<string[]>([]);
  const [defaultModel, setDefaultModel] = useState<string>("");

  const openProvider = (p: ProviderMeta) => {
    const existing = connected.find((c) => c.id === p.id);
    setActiveProvider(p);
    setApiKey(existing?.apiKey ?? "");
    setSelectedModels(existing?.models ?? []);
    setDefaultModel(existing?.defaultModel ?? "");
    setShowKey(false);
    setPickerOpen(false);
  };

  const toggleModel = (id: string) => {
    setSelectedModels((prev) => {
      const next = prev.includes(id) ? prev.filter((m) => m !== id) : [...prev, id];
      if (!next.includes(defaultModel)) setDefaultModel(next[0] ?? "");
      return next;
    });
  };

  const save = () => {
    if (!activeProvider) return;
    if (!apiKey.trim()) return toast.error("API key required");
    if (selectedModels.length === 0) return toast.error("Select at least one model");
    
    addOrUpdateProvider({
      id: activeProvider.id,
      apiKey: apiKey.trim(),
      models: selectedModels,
      defaultModel: defaultModel || selectedModels[0],
    });

    toast.success(`${activeProvider.name} connected`);
    setActiveProvider(null);
  };

  const mask = (k: string) => (k.length <= 8 ? "••••" : `${k.slice(0, 3)}••••${k.slice(-4)}`);

  return (
    <div className="rounded-2xl border border-border bg-card p-5">
      <div className="flex items-start justify-between gap-4 mb-4">
        <div className="flex gap-3">
          <div className="h-10 w-10 rounded-xl bg-primary/15 text-primary grid place-items-center">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <div className="font-display font-semibold">AI Providers</div>
            <p className="text-sm text-muted-foreground mt-1">
              Connect your own LLM keys. Bring multiple providers and choose which models power your chat.
            </p>
          </div>
        </div>
        <Button size="sm" onClick={() => setPickerOpen(true)} className="shrink-0">
          <Plus className="h-4 w-4" /> Add provider
        </Button>
      </div>

      <AnimatePresence mode="popLayout">
        {connected.length === 0 ? (
          <motion.div
            key="empty"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="rounded-xl border border-dashed border-border/70 p-6 text-center"
          >
            <Bot className="h-7 w-7 mx-auto text-muted-foreground" />
            <div className="mt-2 font-medium">No providers yet</div>
            <p className="text-sm text-muted-foreground">
              Add OpenAI or Anthropic to start chatting with your portfolio data.
            </p>
          </motion.div>
        ) : (
          <motion.div layout className="grid sm:grid-cols-2 gap-3">
            {connected.map((c) => {
              const meta = PROVIDERS.find((p) => p.id === c.id)!;
              return (
                <motion.div
                  key={c.id}
                  layout
                  initial={{ opacity: 0, y: 10, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.96 }}
                  whileHover={{ y: -2 }}
                  className={`relative overflow-hidden rounded-xl border border-border bg-gradient-to-br ${meta.accent} p-4`}
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="font-display font-semibold flex items-center gap-2">
                        {meta.name}
                        <Badge variant="secondary" className="text-[10px]">
                          <Check className="h-3 w-3" /> Active
                        </Badge>
                      </div>
                      <div className="text-xs text-muted-foreground mt-0.5">{meta.tagline}</div>
                    </div>
                    <button
                      onClick={() => {
                        removeProvider(c.id);
                        toast.success("Provider removed");
                      }}
                      className="h-7 w-7 grid place-items-center rounded-md text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="mt-3 flex items-center gap-2 text-xs">
                    <KeyRound className="h-3.5 w-3.5 text-muted-foreground" />
                    <code className="font-mono text-muted-foreground">{mask(c.apiKey)}</code>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {c.models.map((m) => (
                      <Badge
                        key={m}
                        variant={m === c.defaultModel ? "default" : "outline"}
                        className="text-[10px]"
                      >
                        {m === c.defaultModel && <Cpu className="h-3 w-3" />}
                        {meta.models.find((mm) => mm.id === m)?.name ?? m}
                      </Badge>
                    ))}
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="mt-3 w-full"
                    onClick={() => openProvider(meta)}
                  >
                    Manage
                  </Button>
                </motion.div>
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Provider picker */}
      <Dialog open={pickerOpen} onOpenChange={setPickerOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Choose a provider</DialogTitle>
            <DialogDescription>
              Pick the LLM provider you want to connect. You can add more later.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 mt-2">
            {PROVIDERS.map((p, i) => {
              const isConnected = connected.some((c) => c.id === p.id);
              return (
                <motion.button
                  key={p.id}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.05 }}
                  whileHover={{ scale: 1.01 }}
                  whileTap={{ scale: 0.99 }}
                  onClick={() => openProvider(p)}
                  className={`relative overflow-hidden text-left rounded-xl border border-border bg-gradient-to-br ${p.accent} p-4 hover:border-primary/50 transition`}
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="font-display font-semibold">{p.name}</div>
                      <div className="text-xs text-muted-foreground mt-0.5">{p.tagline}</div>
                    </div>
                    {isConnected ? (
                      <Badge variant="secondary" className="text-[10px]">
                        <Check className="h-3 w-3" /> Connected
                      </Badge>
                    ) : (
                      <Plus className="h-4 w-4 text-muted-foreground" />
                    )}
                  </div>
                  <div className="mt-2 text-[11px] text-muted-foreground">
                    {p.models.length} models available
                  </div>
                </motion.button>
              );
            })}
          </div>
        </DialogContent>
      </Dialog>

      {/* Configure provider */}
      <Dialog open={!!activeProvider} onOpenChange={(o) => !o && setActiveProvider(null)}>
        <DialogContent className="max-w-lg">
          {activeProvider && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-primary" />
                  Configure {activeProvider.name}
                </DialogTitle>
                <DialogDescription>
                  Add your API key and choose which models to enable.
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4 mt-2">
                <div className="space-y-2">
                  <Label htmlFor="apiKey">API Key</Label>
                  <div className="relative">
                    <KeyRound className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      id="apiKey"
                      type={showKey ? "text" : "password"}
                      placeholder={activeProvider.id === "openai" ? "sk-..." : "sk-ant-..."}
                      value={apiKey}
                      onChange={(e) => setApiKey(e.target.value)}
                      className="pl-9 pr-10 font-mono text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => setShowKey((s) => !s)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    >
                      {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    Saved in this browser and forwarded through our server only to call the
                    provider on your behalf.
                  </p>
                </div>

                <div className="space-y-2">
                  <Label>Available Models</Label>
                  <div className="grid gap-2">
                    {activeProvider.models.map((m) => {
                      const checked = selectedModels.includes(m.id);
                      const isDefault = defaultModel === m.id;
                      return (
                        <motion.div
                          key={m.id}
                          whileHover={{ x: 2 }}
                          className={`flex items-center justify-between gap-3 rounded-lg border p-3 cursor-pointer transition ${
                            checked
                              ? "border-primary/60 bg-primary/5"
                              : "border-border hover:border-border/80"
                          }`}
                          onClick={() => toggleModel(m.id)}
                        >
                          <div className="flex items-center gap-3">
                            <div
                              className={`h-5 w-5 rounded-md border grid place-items-center transition ${
                                checked
                                  ? "bg-primary border-primary text-primary-foreground"
                                  : "border-border"
                              }`}
                            >
                              <AnimatePresence>
                                {checked && (
                                  <motion.span
                                    initial={{ scale: 0 }}
                                    animate={{ scale: 1 }}
                                    exit={{ scale: 0 }}
                                  >
                                    <Check className="h-3.5 w-3.5" />
                                  </motion.span>
                                )}
                              </AnimatePresence>
                            </div>
                            <div>
                              <div className="text-sm font-medium">{m.name}</div>
                              <div className="text-[11px] text-muted-foreground">{m.hint}</div>
                            </div>
                          </div>
                          {checked && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setDefaultModel(m.id);
                              }}
                              className={`text-[10px] px-2 py-1 rounded-md border transition ${
                                isDefault
                                  ? "bg-primary text-primary-foreground border-primary"
                                  : "border-border text-muted-foreground hover:text-foreground"
                              }`}
                            >
                              {isDefault ? "Default" : "Set default"}
                            </button>
                          )}
                        </motion.div>
                      );
                    })}
                  </div>
                </div>
              </div>

              <DialogFooter className="mt-4">
                <Button variant="ghost" onClick={() => setActiveProvider(null)}>
                  Cancel
                </Button>
                <Button onClick={save}>
                  <Check className="h-4 w-4" /> Save provider
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
