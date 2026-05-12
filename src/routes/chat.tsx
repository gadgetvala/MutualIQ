import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Plus,
  MessageSquare,
  Search,
  Send,
  Sparkles,
  Paperclip,
  Mic,
  MoreHorizontal,
  Pencil,
  Trash2,
  Bot,
  User,
  TrendingUp,
  PieChart,
  Shield,
  Layers,
  Cpu,
  ChevronDown,
  AtSign,
  X,
  Star,
  Download,
  FileText,
  FileDown,
  Wrench,
  StopCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useLiveQuery } from "dexie-react-hooks";
import { db, type ChatMessage } from "@/services/storage/db";
import { useLLMStore } from "@/store/llm";
import { PROVIDERS } from "@/services/llm/catalog";
import { generatePortfolioContext } from "@/services/llm/prompts";
import { streamChat, type ChatMsg } from "@/services/llm/stream";
import { generateFollowUps } from "@/services/llm/followups";
import { downloadMarkdown, exportChatToPdf } from "@/services/export/chatExport";
import type { PortfolioItem } from "@/types";
import { num } from "@/utils/format";
import { StructuredMessageContent } from "@/components/chat/StructuredMessageContent";
import { summarizeStructuredContent } from "@/services/llm/structured";
import { toast } from "sonner";

export const Route = createFileRoute("/chat")({
  component: ChatPage,
});

const suggestionChips = [
  { icon: PieChart, label: "Show sector allocation" },
  { icon: Layers, label: "Find fund overlap" },
  { icon: Shield, label: "Check concentration risk" },
  { icon: TrendingUp, label: "Top performing funds" },
  { icon: TrendingUp, label: "Plan ₹1Cr in 10 years" },
  { icon: Shield, label: "Estimate tax and ELSS options" },
];

function formatTime(ts: number) {
  const diff = Date.now() - ts;
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

function shortFundName(name: string): string {
  return name
    .replace(/\s*-\s*(Direct|Regular|Growth|IDCW|Dividend|Plan).*$/i, "")
    .replace(/\s+Fund$/i, " Fund")
    .trim()
    .split(/\s+/)
    .slice(0, 4)
    .join(" ");
}

function describeTool(name: string): string {
  switch (name) {
    case "get_portfolio_overlap":
      return "Checking overlap across your holdings";
    case "get_sector_allocation":
      return "Reading live sector allocation";
    case "get_nav_history":
      return "Pulling recent NAV history";
    default:
      return `Running ${name}`;
  }
}

function trimForModel(value: string, maxChars: number): string {
  const clean = value.replace(/\s+/g, " ").trim();
  if (clean.length <= maxChars) return clean;
  return `${clean.slice(0, maxChars - 1).trimEnd()}…`;
}

function ChatPage() {
  const navigate = useNavigate();
  const [activeId, setActiveId] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [search, setSearch] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);
  const [pinnedOnly, setPinnedOnly] = useState(false);
  const [followUps, setFollowUps] = useState<string[]>([]);
  const [streamingText, setStreamingText] = useState<string>("");
  const [activeTool, setActiveTool] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const streamedTextRef = useRef("");
  const scrollRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // @mention state
  const [mentions, setMentions] = useState<Array<{ amfiCode: string; label: string }>>([]);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);

  // Dexie Queries
  const conversations =
    useLiveQuery(() => db.chats.orderBy("updatedAt").reverse().toArray(), []) ?? [];
  const messages =
    useLiveQuery(
      () => (activeId ? db.messages.where({ chatId: activeId }).sortBy("timestamp") : []),
      [activeId],
    ) ?? [];
  const portfolio =
    useLiveQuery<PortfolioItem[]>(() => db.portfolio.orderBy("createdAt").toArray(), []) ?? [];

  const active = conversations.find((c) => c.id === activeId);
  const filtered = conversations.filter((c) =>
    (c.title ?? "").toLowerCase().includes(search.toLowerCase()),
  );
  const visibleMessages = messages.filter((message) => {
    if (message.role === "system" || message.role === "tool") return false;
    if (!pinnedOnly) return true;
    return !!message.pinned;
  });

  // Auto-select first chat if none selected
  useEffect(() => {
    if (!activeId && conversations.length > 0) {
      setActiveId(conversations[0].id);
    }
  }, [conversations, activeId]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages.length, activeId, isGenerating, streamingText, activeTool]);

  useEffect(() => {
    setFollowUps([]);
  }, [activeId]);

  // LLM Store
  const { connected, activeModelId, setActiveModel } = useLLMStore();

  const newChat = async () => {
    const id = `c${Date.now()}`;
    await db.chats.add({
      id,
      title: "New conversation",
      preview: "Start chatting…",
      updatedAt: Date.now(),
    });
    setActiveId(id);
    setFollowUps([]);
  };

  const togglePinned = async (messageId: string, pinned?: boolean) => {
    await db.messages.update(messageId, { pinned: !pinned });
  };

  const exportActiveChatAsMarkdown = async () => {
    if (!active) return;
    const exportMessages = await db.messages.where({ chatId: active.id }).sortBy("timestamp");
    downloadMarkdown(active, exportMessages);
  };

  const exportActiveChatAsPdf = async () => {
    if (!active) return;
    const exportMessages = await db.messages.where({ chatId: active.id }).sortBy("timestamp");
    exportChatToPdf(active, exportMessages);
  };

  const send = async (text?: string) => {
    const content = (text ?? input).trim();
    if (!content || isGenerating) return;

    let chatId = activeId;
    if (!chatId) {
      chatId = `c${Date.now()}`;
      await db.chats.add({
        id: chatId,
        title: content.slice(0, 40),
        preview: content.slice(0, 60),
        updatedAt: Date.now(),
      });
      setActiveId(chatId);
    }

    if (!activeModelId) {
      toast.error("Please configure an AI provider in Settings first.");
      navigate({ to: "/settings" });
      return;
    }

    // Save user message
    const userMsgId = `u${Date.now()}`;
    await db.messages.add({
      id: userMsgId,
      chatId: chatId,
      role: "user",
      content,
      timestamp: Date.now(),
    });

    // Update chat metadata - never set title to undefined
    const isFirstMessage = (await db.messages.where({ chatId }).count()) <= 1;
    const updatePayload: Partial<{ title: string; preview: string; updatedAt: number }> = {
      preview: content.slice(0, 60),
      updatedAt: Date.now(),
    };
    if (isFirstMessage) {
      updatePayload.title = content.slice(0, 40);
    }
    await db.chats.update(chatId, updatePayload);

    // Capture mentions that are still present in the sent text, then clear UI state
    const focusedAmfiCodes = mentions
      .filter((m) => content.includes(`@${m.label}`))
      .map((m) => m.amfiCode);
    setInput("");
    setMentions([]);
    setMentionQuery(null);
    setIsGenerating(true);
    setFollowUps([]);
    setActiveTool(null);
    setStreamingText("");
    streamedTextRef.current = "";
    abortRef.current = new AbortController();

    try {
      console.info("[MutualIQ Chat] Sending message", {
        chatId,
        activeModelId,
        contentLength: content.length,
        contentPreview: content.slice(0, 120),
        focusedAmfiCodes,
      });

      const systemPrompt = await generatePortfolioContext({
        focusedAmfiCodes,
        mode: "markdown",
        compact: true,
      });
      const history = await db.messages.where({ chatId }).sortBy("timestamp");
      const recentHistory = history
        .filter((message) => message.role === "user" || message.role === "assistant")
        .slice(-8);
      const llmMessages: ChatMsg[] = [
        { role: "system", content: systemPrompt },
        ...recentHistory.map((message): ChatMsg => ({
          role: message.role,
          content:
            message.role === "assistant"
              ? trimForModel(summarizeStructuredContent(message.content, 700), 700)
              : trimForModel(message.content, 700),
        })),
      ];

      let responseText = "";
      let toolCalls: NonNullable<ChatMessage["toolCalls"]> = [];

      await streamChat(llmMessages, {
        signal: abortRef.current.signal,
        onDelta: (chunk) => {
          streamedTextRef.current += chunk;
          setStreamingText(streamedTextRef.current);
        },
        onToolStart: (tool) => {
          setActiveTool(describeTool(tool.name));
        },
        onToolEnd: () => {
          setActiveTool(null);
        },
        onDone: (finalText, toolRuns) => {
          responseText = finalText.trim();
          toolCalls = toolRuns.map((toolRun) => ({
            id: toolRun.id,
            name: toolRun.name,
            arguments: toolRun.arguments,
            result: toolRun.result,
          }));
          streamedTextRef.current = finalText;
          setStreamingText(finalText);
          setActiveTool(null);
        },
      });

      responseText = (responseText || streamedTextRef.current).trim();
      if (!responseText) {
        throw new Error("The assistant returned an empty response.");
      }

      if (toolCalls.length > 0) {
        const toolTimestamp = Date.now();
        await db.messages.bulkAdd(
          toolCalls.map((toolCall, index) => ({
            id: `t${toolTimestamp}${index}`,
            chatId,
            role: "tool" as const,
            content: toolCall.result ?? "{}",
            timestamp: toolTimestamp + index,
            toolCallId: toolCall.id,
            toolName: toolCall.name,
          })),
        );
      }

      // Save assistant message
      await db.messages.add({
        id: `a${Date.now()}`,
        chatId: chatId,
        role: "assistant",
        content: responseText,
        timestamp: Date.now(),
        toolCalls,
      });

      await db.chats.update(chatId, {
        preview: summarizeStructuredContent(responseText, 60) || "Assistant reply",
        updatedAt: Date.now(),
      });

      // Hand off from the transient streaming bubble to the persisted message immediately
      // so the same assistant reply does not render twice while follow-ups are generating.
      setStreamingText("");
      streamedTextRef.current = "";
      setActiveTool(null);
      setIsGenerating(false);
      abortRef.current = null;

      const nextHistory = [
        ...recentHistory
          .map((message) => ({
            role: message.role as "user" | "assistant",
            content:
              message.role === "assistant"
                ? trimForModel(summarizeStructuredContent(message.content, 500), 500)
                : trimForModel(message.content, 500),
          })),
        { role: "assistant" as const, content: responseText },
      ];

      try {
        const suggestions = await generateFollowUps(nextHistory);
        setFollowUps(suggestions);
      } catch (followUpError) {
        console.warn("[MutualIQ Chat] follow-up suggestions unavailable", followUpError);
        setFollowUps([]);
      }
    } catch (err: any) {
      const aborted = err?.name === "AbortError" || abortRef.current?.signal.aborted;
      if (aborted) {
        const partial = streamedTextRef.current.trim();
        if (partial) {
          await db.messages.add({
            id: `a${Date.now()}`,
            chatId,
            role: "assistant",
            content: partial,
            timestamp: Date.now(),
          });
          await db.chats.update(chatId, {
            preview: summarizeStructuredContent(partial, 60) || "Assistant reply",
            updatedAt: Date.now(),
          });
        }
        setFollowUps([]);
        toast.message("Response stopped");
        return;
      }

      console.error("[MutualIQ Chat] Send failed", {
        chatId,
        activeModelId,
        error: err,
        message: err?.message,
      });
      toast.error(err.message || "Failed to generate response");
      // Add error message to chat
      await db.messages.add({
        id: `e${Date.now()}`,
        chatId: chatId,
        role: "assistant",
        content: `**Error:** ${err.message}`,
        timestamp: Date.now(),
      });
      setFollowUps([]);
    } finally {
      setIsGenerating(false);
      setStreamingText("");
      streamedTextRef.current = "";
      setActiveTool(null);
      abortRef.current = null;
    }
  };

  const deleteConv = async (id: string) => {
    await db.chats.delete(id);
    await db.messages.where({ chatId: id }).delete();
    if (id === activeId) {
      setActiveId(conversations.find((c) => c.id !== id)?.id || null);
    }
  };

  return (
    <div className="flex h-[calc(100vh-0px)] md:h-screen overflow-hidden">
      {/* Conversations rail */}
      <aside className="hidden md:flex w-72 flex-col border-r border-border bg-sidebar/40 backdrop-blur-xl">
        <div className="p-4 space-y-3">
          <Button
            onClick={newChat}
            className="w-full justify-start gap-2 bg-gradient-primary text-primary-foreground hover:opacity-90 shadow-glow"
          >
            <Plus className="h-4 w-4" />
            New chat
          </Button>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search chats"
              className="pl-9 h-9 bg-background/60 border-border/60"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-2 pb-4 space-y-1">
          <div className="px-2 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Recent
          </div>
          <AnimatePresence initial={false}>
            {filtered.map((c) => {
              const isActive = c.id === activeId;
              return (
                <motion.div
                  key={c.id}
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, height: 0 }}
                  className="group relative"
                >
                  <button
                    onClick={() => setActiveId(c.id)}
                    className={`w-full text-left px-3 py-2.5 rounded-lg transition-colors ${
                      isActive
                        ? "bg-sidebar-accent text-sidebar-foreground"
                        : "hover:bg-sidebar-accent/50 text-sidebar-foreground/80"
                    }`}
                  >
                    {isActive && (
                      <motion.div
                        layoutId="chatActive"
                        className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-gradient-primary"
                        transition={{ type: "spring", stiffness: 400, damping: 30 }}
                      />
                    )}
                    <div className="flex items-center gap-2 mb-0.5">
                      <MessageSquare className="h-3.5 w-3.5 shrink-0 opacity-70" />
                      <span className="text-sm font-medium truncate flex-1">{c.title}</span>
                      <span className="text-[10px] text-muted-foreground whitespace-nowrap">
                        {formatTime(c.updatedAt)}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground truncate pl-5">{c.preview}</p>
                  </button>

                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button className="absolute right-2 top-2.5 opacity-0 group-hover:opacity-100 transition-opacity p-1 rounded hover:bg-background/60">
                        <MoreHorizontal className="h-3.5 w-3.5" />
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem>
                        <Pencil className="h-3.5 w-3.5 mr-2" /> Rename
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onClick={() => deleteConv(c.id)}
                        className="text-destructive focus:text-destructive"
                      >
                        <Trash2 className="h-3.5 w-3.5 mr-2" /> Delete
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </motion.div>
              );
            })}
          </AnimatePresence>
        </div>

        <div className="p-3 border-t border-border/60">
          <div className="flex items-center gap-2 px-2 py-1.5 rounded-lg">
            <div className="h-7 w-7 rounded-full bg-gradient-primary grid place-items-center">
              <Sparkles className="h-3.5 w-3.5 text-primary-foreground" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-xs font-medium">MutualIQ AI</div>
              <div className="text-[10px] text-muted-foreground">Portfolio assistant</div>
            </div>
          </div>
        </div>
      </aside>

      {/* Chat window */}
      <section className="flex-1 flex flex-col min-w-0 bg-white dark:bg-background relative">
        <header className="h-14 border-b border-border flex items-center justify-between px-6 bg-white dark:bg-background/80 dark:backdrop-blur-xl sticky top-0 z-10">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-8 w-8 rounded-lg bg-gradient-primary grid place-items-center shrink-0">
              <Bot className="h-4 w-4 text-primary-foreground" />
            </div>
            <div className="min-w-0">
              <div className="font-display font-semibold truncate">
                {active?.title ?? "New chat"}
              </div>
              <div className="text-[11px] text-muted-foreground flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                Connected to your portfolio
              </div>
            </div>
          </div>

          {/* Model Selector */}
          <div className="flex items-center gap-2">
            <Button
              variant={pinnedOnly ? "default" : "outline"}
              size="sm"
              className="h-8 text-xs font-medium"
              onClick={() => setPinnedOnly((value) => !value)}
            >
              <Star className={`h-3.5 w-3.5 mr-2 ${pinnedOnly ? "fill-current" : ""}`} />
              {pinnedOnly ? "Showing favorites" : "Show favorites"}
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" className="h-8 text-xs font-medium">
                  <Download className="h-3.5 w-3.5 mr-2" />
                  Export
                  <ChevronDown className="h-3.5 w-3.5 ml-2 opacity-50" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={exportActiveChatAsMarkdown} disabled={!active}>
                  <FileText className="h-3.5 w-3.5 mr-2" />
                  Export Markdown
                </DropdownMenuItem>
                <DropdownMenuItem onClick={exportActiveChatAsPdf} disabled={!active}>
                  <FileDown className="h-3.5 w-3.5 mr-2" />
                  Export PDF
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            {connected.length > 0 ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8 text-xs font-medium bg-background/50 backdrop-blur-md border-border/50"
                  >
                    <Cpu className="h-3.5 w-3.5 mr-2 text-muted-foreground" />
                    {activeModelId
                      ? (PROVIDERS.flatMap((p) => p.models).find((m) => m.id === activeModelId)
                          ?.name ?? activeModelId)
                      : "Select Model"}
                    <ChevronDown className="h-3.5 w-3.5 ml-2 opacity-50" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-[200px]">
                  {connected.map((c) => {
                    const meta = PROVIDERS.find((p) => p.id === c.id);
                    if (!meta) return null;
                    return (
                      <div key={c.id}>
                        <div className="px-2 py-1.5 text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
                          {meta.name}
                        </div>
                        {c.models.map((mId) => {
                          const mName = meta.models.find((mm) => mm.id === mId)?.name ?? mId;
                          return (
                            <DropdownMenuItem
                              key={mId}
                              onClick={() => setActiveModel(mId)}
                              className={mId === activeModelId ? "bg-primary/10 text-primary" : ""}
                            >
                              <div className="flex-1">{mName}</div>
                              {mId === activeModelId && <Sparkles className="h-3.5 w-3.5 ml-2" />}
                            </DropdownMenuItem>
                          );
                        })}
                      </div>
                    );
                  })}
                </DropdownMenuContent>
              </DropdownMenu>
            ) : (
              <Button
                variant="outline"
                size="sm"
                className="h-8 text-xs font-medium"
                onClick={() => navigate({ to: "/settings" })}
              >
                Configure AI
              </Button>
            )}
          </div>
        </header>

        <div ref={scrollRef} className="flex-1 overflow-y-auto">
          {active && visibleMessages.length > 0 ? (
            <div className="w-full max-w-6xl mx-auto px-6 lg:px-8 xl:px-10 py-8 space-y-6">
              <AnimatePresence initial={false}>
                {visibleMessages.map((m) => (
                  <motion.div
                    key={m.id}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.25 }}
                    className={`group flex gap-3 ${m.role === "user" ? "flex-row-reverse" : ""}`}
                  >
                    <div
                      className={`h-8 w-8 rounded-lg grid place-items-center shrink-0 ${
                        m.role === "user" ? "bg-muted" : "bg-gradient-primary shadow-glow"
                      }`}
                    >
                      {m.role === "user" ? (
                        <User className="h-4 w-4" />
                      ) : (
                        <Sparkles className="h-4 w-4 text-primary-foreground" />
                      )}
                    </div>
                    <div
                      className={`max-w-[88%] lg:max-w-[82%] xl:max-w-[76%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                        m.role === "user"
                          ? "bg-gradient-primary text-primary-foreground rounded-tr-sm"
                          : "bg-muted/50 border border-border/60 rounded-tl-sm"
                      }`}
                    >
                      <div
                        className={`mb-2 flex items-center justify-between gap-3 text-[10px] ${m.role === "user" ? "text-primary-foreground/80" : "text-muted-foreground"}`}
                      >
                        <span>{formatTime(m.timestamp)}</span>
                        <button
                          type="button"
                          onClick={() => togglePinned(m.id, m.pinned)}
                          className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 transition-opacity ${
                            m.pinned
                              ? m.role === "user"
                                ? "bg-white/15 text-primary-foreground"
                                : "bg-primary/10 text-primary"
                              : "opacity-0 group-hover:opacity-100 hover:opacity-100"
                          }`}
                          title={m.pinned ? "Remove from favorites" : "Favorite this message"}
                        >
                          <Star className={`h-3 w-3 ${m.pinned ? "fill-current" : ""}`} />
                          <span>{m.pinned ? "Favorited" : "Favorite"}</span>
                        </button>
                      </div>
                      {m.role === "assistant" && m.toolCalls && m.toolCalls.length > 0 && (
                        <div className="mb-3 flex flex-wrap gap-1.5">
                          {m.toolCalls.map((toolCall) => (
                            <span
                              key={toolCall.id}
                              className="inline-flex items-center gap-1 rounded-full border border-primary/20 bg-primary/5 px-2 py-1 text-[10px] font-medium text-primary"
                              title={toolCall.arguments}
                            >
                              <Wrench className="h-3 w-3" />
                              {toolCall.name}
                            </span>
                          ))}
                        </div>
                      )}
                      {m.role === "assistant" ? (
                        <StructuredMessageContent content={m.content} />
                      ) : (
                        <div className="whitespace-pre-wrap">{m.content}</div>
                      )}
                    </div>
                  </motion.div>
                ))}

                {isGenerating && (
                  <motion.div
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="flex gap-3"
                  >
                    <div className="h-8 w-8 rounded-lg grid place-items-center shrink-0 bg-gradient-primary shadow-glow">
                      <Sparkles className="h-4 w-4 text-primary-foreground animate-pulse" />
                    </div>
                    <div className="max-w-[88%] lg:max-w-[82%] xl:max-w-[76%] rounded-2xl px-4 py-3 text-sm bg-muted/50 border border-border/60 rounded-tl-sm">
                      {streamingText ? (
                        <StructuredMessageContent content={streamingText} />
                      ) : (
                        <div className="flex items-center gap-1.5 h-5">
                          <div className="h-1.5 w-1.5 rounded-full bg-primary animate-bounce [animation-delay:-0.3s]" />
                          <div className="h-1.5 w-1.5 rounded-full bg-primary animate-bounce [animation-delay:-0.15s]" />
                          <div className="h-1.5 w-1.5 rounded-full bg-primary animate-bounce" />
                        </div>
                      )}
                      {activeTool && (
                        <div className="mt-3 inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/5 px-2.5 py-1 text-[10px] font-medium text-primary">
                          <Wrench className="h-3 w-3" />
                          {activeTool}
                        </div>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
              {!isGenerating && followUps.length > 0 && (
                <div className="pt-2">
                  <div className="mb-3 text-[11px] font-medium text-muted-foreground">
                    Suggested follow-ups
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {followUps.map((suggestion) => (
                      <button
                        key={suggestion}
                        type="button"
                        onClick={() => send(suggestion)}
                        className="inline-flex items-center gap-2 rounded-lg border border-border bg-background px-3 py-2 text-sm text-left hover:border-primary/40 hover:bg-muted/50 transition-colors"
                      >
                        <Sparkles className="h-3.5 w-3.5 text-primary" />
                        <span>{suggestion}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : active &&
            pinnedOnly &&
            messages.some((message) => message.role !== "system" && message.role !== "tool") ? (
            <div className="h-full flex items-center justify-center px-6">
              <div className="max-w-md w-full text-center rounded-xl border border-border bg-card px-6 py-8">
                <div className="mx-auto mb-3 h-10 w-10 rounded-lg border border-border bg-background grid place-items-center">
                  <Star className="h-4 w-4 text-muted-foreground" />
                </div>
                <div className="text-sm font-medium">No favorited messages yet</div>
                <p className="mt-2 text-sm text-muted-foreground">
                  Star any reply or note you want to revisit quickly, then switch back to Favorites.
                </p>
              </div>
            </div>
          ) : (
            <EmptyState onPick={(q) => send(q)} />
          )}
        </div>

        {/* Composer */}
        <div className="border-t border-border bg-white dark:bg-background/80 dark:backdrop-blur-xl">
          <div className="w-full max-w-6xl mx-auto px-6 lg:px-8 xl:px-10 py-4">
            {/* Portfolio context badge + mention chips */}
            <div className="flex flex-wrap items-center gap-2 mb-2">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 text-primary px-2.5 py-1 text-[10px] font-medium border border-primary/20">
                <Sparkles className="h-3 w-3" />
                Portfolio auto-attached · {portfolio.length} fund{portfolio.length === 1 ? "" : "s"}
              </div>
              <AnimatePresence>
                {mentions.map((m) => (
                  <motion.span
                    key={m.amfiCode}
                    initial={{ opacity: 0, scale: 0.85 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.85 }}
                    className="inline-flex items-center gap-1 rounded-full bg-gradient-primary text-primary-foreground px-2.5 py-1 text-[10px] font-medium shadow-glow"
                  >
                    @{m.label}
                    <button
                      type="button"
                      onClick={() => {
                        setMentions((prev) => prev.filter((x) => x.amfiCode !== m.amfiCode));
                        setInput((prev) => prev.replace(new RegExp(`@${m.label}\\s?`, "g"), ""));
                      }}
                      className="hover:opacity-80"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </motion.span>
                ))}
              </AnimatePresence>
            </div>

            <div className="relative rounded-xl border border-border bg-white shadow-sm transition-colors focus-within:border-primary/30 dark:rounded-2xl dark:bg-card dark:shadow-lg dark:focus-within:border-primary/50 dark:focus-within:shadow-glow">
              {/* Mention popover */}
              <AnimatePresence>
                {mentionQuery !== null && portfolio.length > 0 && (
                  <motion.div
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 6 }}
                    className="absolute bottom-full left-0 right-0 mb-2 z-20 rounded-xl border border-border bg-popover shadow-xl overflow-hidden"
                  >
                    <div className="px-3 py-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground border-b border-border/60">
                      Mention a fund from your portfolio
                    </div>
                    <div className="max-h-64 overflow-y-auto py-1">
                      {portfolio
                        .filter(
                          (p) =>
                            !mentions.some((m) => m.amfiCode === p.amfiCode) &&
                            p.schemeName.toLowerCase().includes(mentionQuery.toLowerCase()),
                        )
                        .slice(0, 8)
                        .map((p) => {
                          const label = shortFundName(p.schemeName);
                          return (
                            <button
                              key={p.amfiCode}
                              type="button"
                              onClick={() => {
                                setInput((prev) => {
                                  const idx = prev.lastIndexOf("@");
                                  if (idx === -1) return prev + `@${label} `;
                                  return (
                                    prev.slice(0, idx) +
                                    `@${label} ` +
                                    prev.slice(idx + 1 + (mentionQuery?.length ?? 0))
                                  );
                                });
                                setMentions((prev) => [...prev, { amfiCode: p.amfiCode, label }]);
                                setMentionQuery(null);
                                requestAnimationFrame(() => textareaRef.current?.focus());
                              }}
                              className="w-full flex items-start gap-3 px-3 py-2 text-left hover:bg-muted/60 transition-colors"
                            >
                              <div className="h-7 w-7 rounded-md bg-gradient-primary grid place-items-center shrink-0">
                                <AtSign className="h-3.5 w-3.5 text-primary-foreground" />
                              </div>
                              <div className="min-w-0">
                                <div className="text-xs font-medium truncate">{p.schemeName}</div>
                                <div className="text-[10px] text-muted-foreground truncate">
                                  AMFI {p.amfiCode} · {num(p.units, 3)} units
                                </div>
                              </div>
                            </button>
                          );
                        })}
                      {portfolio.filter(
                        (p) =>
                          !mentions.some((m) => m.amfiCode === p.amfiCode) &&
                          p.schemeName.toLowerCase().includes(mentionQuery.toLowerCase()),
                      ).length === 0 && (
                        <div className="px-3 py-4 text-xs text-muted-foreground text-center">
                          No matching funds in your portfolio.
                        </div>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              <Textarea
                ref={textareaRef}
                value={input}
                onChange={(e) => {
                  const value = e.target.value;
                  setInput(value);
                  // Detect @<query> at the cursor (up to next whitespace)
                  const cursor = e.target.selectionStart ?? value.length;
                  const upToCursor = value.slice(0, cursor);
                  const match = upToCursor.match(/(?:^|\s)@([\w\-]*)$/);
                  setMentionQuery(match ? match[1] : null);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Escape" && mentionQuery !== null) {
                    e.preventDefault();
                    setMentionQuery(null);
                    return;
                  }
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    send();
                  }
                }}
                placeholder="Ask anything about your portfolio…  Type @ to mention a fund"
                rows={1}
                disabled={isGenerating}
                className="resize-none border-0 bg-transparent focus-visible:ring-0 shadow-none px-4 pt-3.5 pb-12 min-h-[56px] max-h-40 text-foreground placeholder:text-muted-foreground"
              />
              {isGenerating && activeTool && (
                <div className="pointer-events-none absolute bottom-12 left-4 inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/5 px-2.5 py-1 text-[10px] font-medium text-primary">
                  <Wrench className="h-3 w-3" />
                  {activeTool}
                </div>
              )}
              <div className="absolute bottom-2 left-2 flex items-center gap-1">
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-muted-foreground hover:text-primary"
                  onClick={() => {
                    setInput((prev) =>
                      prev.endsWith(" ") || prev.length === 0 ? prev + "@" : prev + " @",
                    );
                    setMentionQuery("");
                    requestAnimationFrame(() => textareaRef.current?.focus());
                  }}
                  title="Mention a fund"
                  disabled={isGenerating || portfolio.length === 0}
                >
                  <AtSign className="h-4 w-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-muted-foreground"
                  disabled
                >
                  <Paperclip className="h-4 w-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-muted-foreground"
                  disabled
                >
                  <Mic className="h-4 w-4" />
                </Button>
              </div>
              <div className="absolute bottom-2 right-2">
                {isGenerating ? (
                  <Button
                    size="icon"
                    type="button"
                    onClick={() => abortRef.current?.abort()}
                    className="h-8 w-8 bg-foreground text-background hover:opacity-90"
                    title="Stop response"
                  >
                    <StopCircle className="h-3.5 w-3.5" />
                  </Button>
                ) : (
                  <Button
                    size="icon"
                    onClick={() => send()}
                    disabled={!input.trim()}
                    className="h-8 w-8 bg-gradient-primary text-primary-foreground hover:opacity-90 disabled:opacity-40"
                  >
                    <Send className="h-3.5 w-3.5" />
                  </Button>
                )}
              </div>
            </div>
            <p className="text-[10px] text-muted-foreground text-center mt-2">
              MutualIQ AI Can Make Mistakes, Please Verify Before Making Investment Decisions
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}

function EmptyState({ onPick }: { onPick: (q: string) => void }) {
  return (
    <div className="h-full flex items-center justify-center px-6">
      <div className="max-w-2xl w-full text-center space-y-8">
        <motion.div
          initial={{ scale: 0.8, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: "spring", stiffness: 200 }}
          className="mx-auto h-16 w-16 rounded-2xl bg-gradient-primary grid place-items-center shadow-glow"
        >
          <Sparkles className="h-7 w-7 text-primary-foreground" />
        </motion.div>
        <div>
          <h2 className="font-display text-3xl font-semibold tracking-tight">
            How can I help with your portfolio?
          </h2>
          <p className="text-muted-foreground mt-2">
            Ask me about overlap, risk, sectors, or recommendations.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {suggestionChips.map((s, i) => (
            <motion.button
              key={s.label}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.1 + i * 0.05 }}
              onClick={() => onPick(s.label)}
              className="group flex items-center gap-3 p-4 rounded-xl border border-border hover:border-primary/50 hover:bg-muted/40 text-left transition-all"
            >
              <div className="h-9 w-9 rounded-lg bg-muted grid place-items-center group-hover:bg-gradient-primary transition-colors">
                <s.icon className="h-4 w-4 group-hover:text-primary-foreground transition-colors" />
              </div>
              <span className="text-sm font-medium">{s.label}</span>
            </motion.button>
          ))}
        </div>
      </div>
    </div>
  );
}
