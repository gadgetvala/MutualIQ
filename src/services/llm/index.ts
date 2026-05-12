import { useLLMStore } from "@/store/llm";
import { useApiMonitorStore } from "@/store/apiMonitor";
import { normalizeModelId } from "./catalog";
import { callAnthropic, callOpenAI } from "./server";
import { normalizeAssistantResponse } from "./structured";

export interface LLMMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

interface GenerateLLMOptions {
  normalizeStructuredOutput?: boolean;
}

type LLMResult =
  | {
      ok: true;
      text: string;
      usage: {
        inputTokens: number | null;
        outputTokens: number | null;
        totalTokens: number | null;
      } | null;
    }
  | {
      ok: false;
      error: string;
      usage: {
        inputTokens: number | null;
        outputTokens: number | null;
        totalTokens: number | null;
      } | null;
      status: number | null;
    };

function maskApiKey(apiKey: string): string {
  if (apiKey.length <= 8) return "••••";
  return `${apiKey.slice(0, 4)}••••${apiKey.slice(-4)}`;
}

function summarizeMessages(messages: LLMMessage[]) {
  return messages.map((message, index) => ({
    index,
    role: message.role,
    length: message.content.length,
    preview: message.content.slice(0, 120),
  }));
}

/**
 * Generates a response using the currently active model.
 * Routes through TanStack Start server functions so API keys stay off the client.
 */
export async function generateLLMResponse(
  messages: LLMMessage[],
  options: GenerateLLMOptions = {},
): Promise<string> {
  const { activeModelId, getProviderForModel } = useLLMStore.getState();

  if (!activeModelId) {
    throw new Error("No active AI model selected. Please configure a provider in Settings.");
  }

  const providerConfig = getProviderForModel(activeModelId);

  if (!providerConfig) {
    throw new Error(`Provider configuration not found for model: ${activeModelId}`);
  }

  if (!providerConfig.apiKey) {
    throw new Error(`API key missing for provider: ${providerConfig.id}`);
  }

  const resolvedModelId = normalizeModelId(providerConfig.id, activeModelId);

  const payload = {
    messages,
    modelId: resolvedModelId,
    apiKey: providerConfig.apiKey,
  };

  let result: LLMResult;
  const startedAt = performance.now();

  console.groupCollapsed("[MutualIQ Chat] LLM request");
  console.log("provider:", providerConfig.id);
  console.log("model:", resolvedModelId);
  if (resolvedModelId !== activeModelId) {
    console.warn("legacyModelRemapped:", {
      from: activeModelId,
      to: resolvedModelId,
    });
  }
  console.log("apiKey:", maskApiKey(providerConfig.apiKey));
  console.log("messageCount:", messages.length);
  console.table(summarizeMessages(messages));

  try {
    if (providerConfig.id === "openai") {
      result = await callOpenAI({ data: payload });
    } else if (providerConfig.id === "anthropic") {
      result = await callAnthropic({ data: payload });
    } else {
      throw new Error(`Unsupported provider: ${providerConfig.id}`);
    }
  } catch (err: any) {
    useApiMonitorStore.getState().addCall({
      source: "llm",
      url: `llm://${providerConfig.id}/${resolvedModelId}`,
      method: "POST",
      status: 0,
      responseTimeMs: Math.round(performance.now() - startedAt),
      rateLimitLimit: null,
      rateLimitRemaining: null,
      provider: providerConfig.id,
      model: resolvedModelId,
      inputTokens: null,
      outputTokens: null,
      totalTokens: null,
      timestamp: Date.now(),
    });
    console.error("[MutualIQ Chat] LLM server function error", {
      provider: providerConfig.id,
      model: resolvedModelId,
      error: err,
    });
    console.groupEnd();
    throw new Error(err.message || "Failed to reach the AI service.");
  }

  useApiMonitorStore.getState().addCall({
    source: "llm",
    url: `llm://${providerConfig.id}/${resolvedModelId}`,
    method: "POST",
    status: result.ok ? 200 : (result.status ?? 0),
    responseTimeMs: Math.round(performance.now() - startedAt),
    rateLimitLimit: null,
    rateLimitRemaining: null,
    provider: providerConfig.id,
    model: resolvedModelId,
    inputTokens: result.usage?.inputTokens ?? null,
    outputTokens: result.usage?.outputTokens ?? null,
    totalTokens: result.usage?.totalTokens ?? null,
    timestamp: Date.now(),
  });

  if (!result.ok) {
    console.error("[MutualIQ Chat] LLM generation error", {
      provider: providerConfig.id,
      model: resolvedModelId,
      error: result.error,
    });
    console.groupEnd();
    throw new Error(result.error);
  }

  const responseText =
    options.normalizeStructuredOutput === false
      ? result.text
      : normalizeAssistantResponse(result.text);
  console.log("responseLength:", responseText.length);
  console.groupEnd();
  return responseText;
}

export const LLMService = {
  generate: generateLLMResponse,
};
