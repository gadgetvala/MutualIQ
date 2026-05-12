import { createFileRoute } from "@tanstack/react-router";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";

/**
 * Streaming LLM proxy.
 * POST /api/llm/openai or /api/llm/anthropic with JSON:
 *   { messages, modelId, apiKey, tools? }
 *
 * The response is a passthrough SSE stream from the upstream provider so the
 * client can render tokens token-by-token.
 *
 * Same security envelope as the non-streaming proxy in services/llm/server.ts:
 * - strict modelId allowlist
 * - input size caps
 * - per-IP sliding-window rate limit
 */

const OPENAI_MODELS = new Set(["gpt-4o", "gpt-4o-mini"]);
const ANTHROPIC_MODELS = new Set([
  "claude-sonnet-4-6",
  "claude-haiku-4-5-20251001",
  "claude-opus-4-7",
]);

const MessageSchema = z.object({
  role: z.enum(["system", "user", "assistant", "tool"]),
  content: z.union([z.string().max(40000), z.null()]).optional(),
  // OpenAI tool plumbing
  tool_calls: z.array(z.any()).optional(),
  tool_call_id: z.string().optional(),
  name: z.string().optional(),
});

const ToolSchema = z.object({
  type: z.literal("function").optional(),
  function: z
    .object({
      name: z.string(),
      description: z.string().optional(),
      parameters: z.record(z.any()).optional(),
    })
    .optional(),
  name: z.string().optional(),
  description: z.string().optional(),
  parameters: z.record(z.any()).optional(),
  input_schema: z.record(z.any()).optional(),
});

const InputSchema = z.object({
  messages: z.array(MessageSchema).min(1).max(80),
  modelId: z.string(),
  apiKey: z.string().min(10).max(500),
  tools: z.array(ToolSchema).max(20).optional(),
});

const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX = 30;
const ipHits = new Map<string, number[]>();

function getClientIp(): string {
  try {
    const req = getRequest();
    const h = req.headers;
    return (
      h.get("cf-connecting-ip") ||
      h.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      h.get("x-real-ip") ||
      "unknown"
    );
  } catch {
    return "unknown";
  }
}

function rateLimited(): boolean {
  const ip = getClientIp();
  const now = Date.now();
  const arr = (ipHits.get(ip) ?? []).filter((t) => now - t < RATE_LIMIT_WINDOW_MS);
  if (arr.length >= RATE_LIMIT_MAX) return true;
  arr.push(now);
  ipHits.set(ip, arr);
  return false;
}

function jsonError(status: number, error: string) {
  return new Response(JSON.stringify({ error }), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function safeParseJson(value: string | undefined) {
  if (!value) return {};
  try {
    return JSON.parse(value);
  } catch {
    return {};
  }
}

function toAnthropicMessages(messages: z.infer<typeof MessageSchema>[]) {
  const converted: Array<{
    role: "user" | "assistant";
    content: string | Array<Record<string, unknown>>;
  }> = [];

  for (const message of messages) {
    if (message.role === "system") continue;

    if (message.role === "user") {
      converted.push({
        role: "user",
        content: message.content ?? "",
      });
      continue;
    }

    if (message.role === "assistant") {
      const blocks: Array<Record<string, unknown>> = [];

      if (message.content) {
        blocks.push({ type: "text", text: message.content });
      }

      for (const toolCall of message.tool_calls ?? []) {
        const toolName = toolCall?.function?.name;
        if (!toolName) continue;
        blocks.push({
          type: "tool_use",
          id: toolCall.id,
          name: toolName,
          input: safeParseJson(toolCall?.function?.arguments),
        });
      }

      if (blocks.length === 0) continue;

      converted.push({
        role: "assistant",
        content: blocks,
      });
      continue;
    }

    if (message.role === "tool" && message.tool_call_id) {
      converted.push({
        role: "user",
        content: [
          {
            type: "tool_result",
            tool_use_id: message.tool_call_id,
            content: message.content ?? "",
          },
        ],
      });
    }
  }

  return converted;
}

export const Route = createFileRoute("/api/llm/$provider")({
  server: {
    handlers: {
      POST: async ({ request, params }) => {
        if (rateLimited()) {
          return jsonError(429, "Rate limit exceeded. Please slow down and try again shortly.");
        }

        const provider = params.provider;
        if (provider !== "openai" && provider !== "anthropic") {
          return jsonError(400, `Unknown provider: ${provider}`);
        }

        let parsed: z.infer<typeof InputSchema>;
        try {
          parsed = InputSchema.parse(await request.json());
        } catch (e: any) {
          return jsonError(400, e?.message ?? "Invalid input");
        }

        const allow = provider === "openai" ? OPENAI_MODELS : ANTHROPIC_MODELS;
        if (!allow.has(parsed.modelId)) {
          return jsonError(400, `Unsupported model: ${parsed.modelId}`);
        }

        let upstream: Response;
        try {
          if (provider === "openai") {
            const tools = parsed.tools?.map((t) => ({
              type: "function" as const,
              function: {
                name: t.function?.name ?? t.name ?? "",
                description: t.function?.description ?? t.description ?? "",
                parameters: t.function?.parameters ?? t.parameters ?? t.input_schema ?? {},
              },
            }));
            upstream = await fetch("https://api.openai.com/v1/chat/completions", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${parsed.apiKey}`,
              },
              body: JSON.stringify({
                model: parsed.modelId,
                messages: parsed.messages,
                temperature: 0.7,
                max_tokens: 3000,
                stream: true,
                stream_options: { include_usage: true },
                ...(tools && tools.length > 0 ? { tools, tool_choice: "auto" } : {}),
              }),
            });
          } else {
            const systemMessage = parsed.messages.find((m) => m.role === "system")?.content;
            const anthropicTools = parsed.tools?.map((t) => ({
              name: t.function?.name ?? t.name ?? "",
              description: t.function?.description ?? t.description ?? "",
              input_schema: t.function?.parameters ?? t.parameters ?? t.input_schema ?? {},
            }));
            upstream = await fetch("https://api.anthropic.com/v1/messages", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "x-api-key": parsed.apiKey,
                "anthropic-version": "2023-06-01",
              },
              body: JSON.stringify({
                model: parsed.modelId,
                system: systemMessage ?? undefined,
                messages: toAnthropicMessages(parsed.messages),
                max_tokens: 3000,
                stream: true,
                ...(anthropicTools && anthropicTools.length > 0 ? { tools: anthropicTools } : {}),
              }),
            });
          }
        } catch (e: any) {
          return jsonError(502, e?.message ?? "Upstream network error");
        }

        if (!upstream.ok || !upstream.body) {
          const text = await upstream.text().catch(() => "");
          return jsonError(upstream.status || 502, text || "Upstream error");
        }

        return new Response(upstream.body, {
          status: 200,
          headers: {
            "Content-Type": "text/event-stream",
            "Cache-Control": "no-cache, no-transform",
            Connection: "keep-alive",
          },
        });
      },
    },
  },
});
