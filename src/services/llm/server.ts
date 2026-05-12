import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";

// Allowlist of accepted model IDs (kept in sync with catalog.ts).
// Locking down the modelId prevents the proxy from being abused to call arbitrary
// models or upstream endpoints with attacker-controlled identifiers.
const OPENAI_MODELS = new Set(["gpt-4o", "gpt-4o-mini"]);
const ANTHROPIC_MODELS = new Set([
  "claude-sonnet-4-6",
  "claude-haiku-4-5-20251001",
  "claude-opus-4-7",
]);

const LLMMessageSchema = z.object({
  role: z.enum(["system", "user", "assistant"]),
  content: z.string().max(20000),
});

const BaseInputSchema = z.object({
  messages: z.array(LLMMessageSchema).min(1).max(50),
  apiKey: z.string().min(10).max(500),
});

const OpenAIInputSchema = BaseInputSchema.extend({
  modelId: z.string().refine((v) => OPENAI_MODELS.has(v), { message: "Unsupported model" }),
});

const AnthropicInputSchema = BaseInputSchema.extend({
  modelId: z.string().refine((v) => ANTHROPIC_MODELS.has(v), { message: "Unsupported model" }),
});

type LLMInput = z.infer<typeof OpenAIInputSchema>;
export interface LLMUsage {
  inputTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
}

type LLMResult =
  | { ok: true; text: string; usage: LLMUsage | null }
  | { ok: false; error: string; usage: LLMUsage | null; status: number | null };

// Simple in-memory sliding-window rate limiter, keyed by client IP.
// This is best-effort abuse mitigation for an open browser-only app — it caps how
// often the proxy will forward requests from a single source. Not a substitute
// for proper auth, but it stops trivial scraping/abuse of the worker.
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX = 20;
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

function checkRateLimit(): { ok: true } | { ok: false; error: string } {
  const ip = getClientIp();
  const now = Date.now();
  const arr = (ipHits.get(ip) ?? []).filter((t) => now - t < RATE_LIMIT_WINDOW_MS);
  if (arr.length >= RATE_LIMIT_MAX) {
    return { ok: false, error: "Rate limit exceeded. Please slow down and try again shortly." };
  }
  arr.push(now);
  ipHits.set(ip, arr);
  // opportunistic cleanup
  if (ipHits.size > 5000) {
    for (const [k, v] of ipHits) {
      if (v.every((t) => now - t > RATE_LIMIT_WINDOW_MS)) ipHits.delete(k);
    }
  }
  return { ok: true };
}

export const callOpenAI = createServerFn({ method: "POST" })
  .inputValidator((input: LLMInput) => OpenAIInputSchema.parse(input))
  .handler(async (ctx): Promise<LLMResult> => {
    const limited = checkRateLimit();
    if (!limited.ok) {
      return { ok: false, error: limited.error, usage: null, status: 429 };
    }
    const { messages, modelId, apiKey } = ctx.data;
    try {
      const response = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: modelId,
          messages,
          temperature: 0.7,
          max_tokens: 3000,
        }),
      });

      if (!response.ok) {
        const errorBody = await response.text();
        let errorMessage = `OpenAI API Error: ${response.status} ${response.statusText}`;
        try {
          const parsed = JSON.parse(errorBody);
          if (parsed?.error?.message) errorMessage = parsed.error.message;
        } catch { /* ignored */ }
        return { ok: false, error: errorMessage, usage: null, status: response.status };
      }

      const json = (await response.json()) as {
        choices: { message: { content: string } }[];
        usage?: {
          prompt_tokens?: number;
          completion_tokens?: number;
          total_tokens?: number;
        };
      };
      return {
        ok: true,
        text: json.choices[0].message.content,
        usage: {
          inputTokens: json.usage?.prompt_tokens ?? null,
          outputTokens: json.usage?.completion_tokens ?? null,
          totalTokens: json.usage?.total_tokens ?? null,
        },
      };
    } catch (e: any) {
      return {
        ok: false,
        error: e?.message ?? "Network error calling OpenAI",
        usage: null,
        status: null,
      };
    }
  });

export const callAnthropic = createServerFn({ method: "POST" })
  .inputValidator((input: LLMInput) => AnthropicInputSchema.parse(input))
  .handler(async (ctx): Promise<LLMResult> => {
    const limited = checkRateLimit();
    if (!limited.ok) {
      return { ok: false, error: limited.error, usage: null, status: 429 };
    }
    const { messages, modelId, apiKey } = ctx.data;
    try {
      const systemMessage = messages.find((m) => m.role === "system")?.content;
      const userMessages = messages.filter((m) => m.role !== "system");

      const response = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": apiKey,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model: modelId,
          system: systemMessage,
          messages: userMessages,
          max_tokens: 3000,
        }),
      });

      if (!response.ok) {
        const errorBody = await response.text();
        let errorMessage = `Anthropic API Error: ${response.status} ${response.statusText}`;
        try {
          const parsed = JSON.parse(errorBody);
          if (parsed?.error?.message) errorMessage = parsed.error.message;
        } catch { /* ignored */ }
        return { ok: false, error: errorMessage, usage: null, status: response.status };
      }

      const json = (await response.json()) as {
        content: { text: string }[];
        usage?: {
          input_tokens?: number;
          output_tokens?: number;
        };
      };
      const inputTokens = json.usage?.input_tokens ?? null;
      const outputTokens = json.usage?.output_tokens ?? null;
      return {
        ok: true,
        text: json.content[0].text,
        usage: {
          inputTokens,
          outputTokens,
          totalTokens:
            inputTokens != null && outputTokens != null ? inputTokens + outputTokens : null,
        },
      };
    } catch (e: any) {
      return {
        ok: false,
        error: e?.message ?? "Network error calling Anthropic",
        usage: null,
        status: null,
      };
    }
  });
