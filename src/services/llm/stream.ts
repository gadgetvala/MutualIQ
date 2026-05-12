/**
 * Streaming chat orchestrator with client-side tool execution.
 *
 * Flow per turn:
 *   1. POST messages + tool defs to /api/llm/<provider>
 *   2. Read SSE and emit text deltas while accumulating tool calls
 *   3. Execute requested tools locally against Dexie
 *   4. Loop until the assistant returns a final text answer
 */
import { useLLMStore } from "@/store/llm";
import { useApiMonitorStore } from "@/store/apiMonitor";
import { normalizeModelId } from "./catalog";
import { PORTFOLIO_TOOLS, executeTool } from "./tools";

export interface ChatMsg {
  role: "system" | "user" | "assistant" | "tool";
  content: string | null;
  tool_calls?: Array<{
    id: string;
    type: "function";
    function: { name: string; arguments: string };
  }>;
  tool_call_id?: string;
  name?: string;
}

export interface ToolRun {
  id: string;
  name: string;
  arguments: string;
  result: string;
}

export interface StreamUsage {
  inputTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
}

export interface StreamCallbacks {
  onDelta: (chunk: string) => void;
  onToolStart?: (call: { id: string; name: string; arguments: string }) => void;
  onToolEnd?: (call: ToolRun) => void;
  onDone: (finalText: string, toolRuns: ToolRun[], usage: StreamUsage | null) => void;
  signal?: AbortSignal;
}

const MAX_TOOL_LOOPS = 4;

function createUsage(): StreamUsage {
  return {
    inputTokens: 0,
    outputTokens: 0,
    totalTokens: 0,
  };
}

function normalizeUsage(usage: StreamUsage): StreamUsage | null {
  const inputTokens = usage.inputTokens && usage.inputTokens > 0 ? usage.inputTokens : null;
  const outputTokens = usage.outputTokens && usage.outputTokens > 0 ? usage.outputTokens : null;
  const totalTokens =
    inputTokens != null || outputTokens != null
      ? (usage.totalTokens && usage.totalTokens > 0
          ? usage.totalTokens
          : (inputTokens ?? 0) + (outputTokens ?? 0))
      : null;

  if (inputTokens == null && outputTokens == null && totalTokens == null) {
    return null;
  }

  return { inputTokens, outputTokens, totalTokens };
}

function mergeUsage(total: StreamUsage, current: StreamUsage) {
  total.inputTokens = (total.inputTokens ?? 0) + (current.inputTokens ?? 0);
  total.outputTokens = (total.outputTokens ?? 0) + (current.outputTokens ?? 0);
  total.totalTokens = (total.totalTokens ?? 0) + (current.totalTokens ?? 0);
}

export async function streamChat(initial: ChatMsg[], cb: StreamCallbacks): Promise<void> {
  const { activeModelId, getProviderForModel } = useLLMStore.getState();
  if (!activeModelId) {
    throw new Error("No active AI model selected. Configure a provider in Settings.");
  }

  const provider = getProviderForModel(activeModelId);
  if (!provider) {
    throw new Error(`Provider config missing for model: ${activeModelId}`);
  }
  if (!provider.apiKey) {
    throw new Error(`API key missing for provider: ${provider.id}`);
  }

  const modelId = normalizeModelId(provider.id, activeModelId);
  const isOpenAI = provider.id === "openai";
  const startedAt = performance.now();
  const aggregatedUsage = createUsage();

  let messages = [...initial];
  let combinedText = "";
  const allToolRuns: ToolRun[] = [];
  let logged = false;

  const logApiCall = (status: number) => {
    if (logged) return;
    logged = true;
    const usage = normalizeUsage(aggregatedUsage);
    useApiMonitorStore.getState().addCall({
      source: "llm",
      url: `llm://${provider.id}/${modelId}`,
      method: "POST",
      status,
      responseTimeMs: Math.round(performance.now() - startedAt),
      rateLimitLimit: null,
      rateLimitRemaining: null,
      provider: provider.id,
      model: modelId,
      inputTokens: usage?.inputTokens ?? null,
      outputTokens: usage?.outputTokens ?? null,
      totalTokens: usage?.totalTokens ?? null,
      timestamp: Date.now(),
    });
  };

  try {
    for (let loop = 0; loop < MAX_TOOL_LOOPS; loop += 1) {
      const body = {
        messages,
        modelId,
        apiKey: provider.apiKey,
        tools: PORTFOLIO_TOOLS,
      };

      const resp = await fetch(`/api/llm/${provider.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: cb.signal,
      });

      if (!resp.ok || !resp.body) {
        let msg = `Upstream error (${resp.status})`;
        try {
          const j = await resp.json();
          if (j?.error) msg = j.error;
        } catch {
          // ignored
        }
        logApiCall(resp.status || 0);
        throw new Error(msg);
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      let turnText = "";
      const toolAcc = new Map<number, { id: string; name: string; arguments: string }>();
      const loopUsage = createUsage();
      let done = false;

      while (!done) {
        const { value, done: streamDone } = await reader.read();
        if (streamDone) break;
        buf += decoder.decode(value, { stream: true });

        let nl: number;
        while ((nl = buf.indexOf("\n")) !== -1) {
          let line = buf.slice(0, nl);
          buf = buf.slice(nl + 1);
          if (line.endsWith("\r")) line = line.slice(0, -1);
          if (!line.startsWith("data: ")) continue;
          const data = line.slice(6).trim();
          if (!data) continue;
          if (data === "[DONE]") {
            done = true;
            break;
          }

          try {
            const json = JSON.parse(data);

            if (isOpenAI) {
              const delta = json.choices?.[0]?.delta;
              if (typeof delta?.content === "string" && delta.content.length > 0) {
                turnText += delta.content;
                combinedText += delta.content;
                cb.onDelta(delta.content);
              }

              if (Array.isArray(delta?.tool_calls)) {
                for (const tc of delta.tool_calls) {
                  const idx = tc.index ?? 0;
                  const cur = toolAcc.get(idx) ?? { id: "", name: "", arguments: "" };
                  if (tc.id) cur.id = tc.id;
                  if (tc.function?.name) cur.name = tc.function.name;
                  if (tc.function?.arguments) cur.arguments += tc.function.arguments;
                  toolAcc.set(idx, cur);
                }
              }

              if (json.usage) {
                loopUsage.inputTokens = json.usage.prompt_tokens ?? loopUsage.inputTokens;
                loopUsage.outputTokens = json.usage.completion_tokens ?? loopUsage.outputTokens;
                loopUsage.totalTokens = json.usage.total_tokens ?? loopUsage.totalTokens;
              }
            } else {
              if (json.type === "message_start" && json.message?.usage) {
                loopUsage.inputTokens = json.message.usage.input_tokens ?? loopUsage.inputTokens;
                loopUsage.outputTokens = json.message.usage.output_tokens ?? loopUsage.outputTokens;
              }

              if (json.type === "content_block_start" && json.content_block?.type === "tool_use") {
                const idx = json.index ?? toolAcc.size;
                toolAcc.set(idx, {
                  id: json.content_block.id ?? "",
                  name: json.content_block.name ?? "",
                  arguments: "",
                });
              }

              if (json.type === "content_block_delta") {
                if (json.delta?.type === "text_delta") {
                  const text = json.delta.text ?? "";
                  if (text) {
                    turnText += text;
                    combinedText += text;
                    cb.onDelta(text);
                  }
                }

                if (json.delta?.type === "input_json_delta") {
                  const idx = json.index ?? 0;
                  const cur = toolAcc.get(idx) ?? { id: "", name: "", arguments: "" };
                  cur.arguments += json.delta.partial_json ?? "";
                  toolAcc.set(idx, cur);
                }
              }

              if (json.type === "message_delta" && json.usage) {
                loopUsage.outputTokens = json.usage.output_tokens ?? loopUsage.outputTokens;
              }
            }
          } catch {
            buf = `${line}\n${buf}`;
            break;
          }
        }
      }

      if (
        loopUsage.inputTokens != null &&
        loopUsage.outputTokens != null &&
        (loopUsage.totalTokens == null || loopUsage.totalTokens === 0)
      ) {
        loopUsage.totalTokens = loopUsage.inputTokens + loopUsage.outputTokens;
      }
      mergeUsage(aggregatedUsage, loopUsage);

      const pendingTools = Array.from(toolAcc.values()).filter((tool) => tool.name);
      if (pendingTools.length === 0) {
        logApiCall(200);
        cb.onDone(combinedText, allToolRuns, normalizeUsage(aggregatedUsage));
        return;
      }

      messages.push({
        role: "assistant",
        content: turnText || null,
        tool_calls: pendingTools.map((tool) => ({
          id: tool.id,
          type: "function",
          function: { name: tool.name, arguments: tool.arguments },
        })),
      });

      for (const tool of pendingTools) {
        cb.onToolStart?.(tool);
        const res = await executeTool(tool.name, tool.arguments);
        const serialized = JSON.stringify(res);
        const run: ToolRun = { ...tool, result: serialized };
        allToolRuns.push(run);
        cb.onToolEnd?.(run);
        messages.push({
          role: "tool",
          tool_call_id: tool.id,
          name: tool.name,
          content: serialized,
        });
      }
    }

    logApiCall(200);
    cb.onDone(combinedText, allToolRuns, normalizeUsage(aggregatedUsage));
  } catch (err) {
    if (!logged) {
      logApiCall(0);
    }
    throw err;
  }
}

