import type { ConnectedProvider, ProviderId } from "@/store/llm";

export interface ModelMeta {
  id: string;
  name: string;
  hint: string;
}

export interface ProviderMeta {
  id: ProviderId;
  name: string;
  tagline: string;
  accent: string;
  models: ModelMeta[];
}

export const PROVIDERS: ProviderMeta[] = [
  {
    id: "openai",
    name: "OpenAI",
    tagline: "GPT family · multimodal reasoning",
    accent: "from-emerald-500/30 to-teal-500/10",
    models: [
      { id: "gpt-4o", name: "GPT-4o", hint: "Most capable" },
      { id: "gpt-4o-mini", name: "GPT-4o Mini", hint: "Fast & balanced" },
    ],
  },
  {
    id: "anthropic",
    name: "Anthropic",
    tagline: "Claude family · long-context analysis",
    accent: "from-orange-500/30 to-amber-500/10",
    models: [
      { id: "claude-sonnet-4-6", name: "Claude Sonnet 4.6", hint: "Best balance of speed and intelligence" },
      { id: "claude-haiku-4-5-20251001", name: "Claude Haiku 4.5", hint: "Fastest" },
      { id: "claude-opus-4-7", name: "Claude Opus 4.7", hint: "Deep reasoning" },
    ],
  },
];

const LEGACY_MODEL_MIGRATIONS: Record<string, string> = {
  "claude-3-5-sonnet-20240620": "claude-sonnet-4-6",
  "claude-3-5-sonnet-20241022": "claude-sonnet-4-6",
  "claude-3-7-sonnet-20250219": "claude-sonnet-4-6",
  "claude-3-haiku-20240307": "claude-haiku-4-5-20251001",
  "claude-3-5-haiku-20241022": "claude-haiku-4-5-20251001",
  "claude-3-opus-20240229": "claude-opus-4-7",
};

export function getProviderMeta(providerId: ProviderId): ProviderMeta | undefined {
  return PROVIDERS.find((provider) => provider.id === providerId);
}

export function normalizeModelId(providerId: ProviderId, modelId: string): string {
  if (providerId !== "anthropic") return modelId;
  return LEGACY_MODEL_MIGRATIONS[modelId] ?? modelId;
}

export function normalizeProviderConfig(provider: ConnectedProvider): ConnectedProvider {
  const meta = getProviderMeta(provider.id);
  if (!meta) return provider;

  const supportedIds = new Set(meta.models.map((model) => model.id));
  const normalizedModels = Array.from(
    new Set(provider.models.map((modelId) => normalizeModelId(provider.id, modelId))),
  ).filter((modelId) => supportedIds.has(modelId));

  const fallbackModel = meta.models[0]?.id ?? "";
  const defaultModel = normalizeModelId(provider.id, provider.defaultModel);
  const nextDefaultModel = supportedIds.has(defaultModel)
    ? defaultModel
    : normalizedModels[0] ?? fallbackModel;

  return {
    ...provider,
    models: normalizedModels.length > 0 ? normalizedModels : [fallbackModel],
    defaultModel: nextDefaultModel,
  };
}

export function normalizeActiveModel(
  activeModelId: string | null,
  connected: ConnectedProvider[],
): string | null {
  if (!activeModelId) {
    return connected[0]?.defaultModel ?? null;
  }

  for (const provider of connected) {
    const normalized = normalizeModelId(provider.id, activeModelId);
    if (provider.models.includes(normalized)) {
      return normalized;
    }
  }

  return connected[0]?.defaultModel ?? null;
}
