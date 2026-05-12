import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { normalizeActiveModel, normalizeModelId, normalizeProviderConfig } from "@/services/llm/catalog";

export type ProviderId = "openai" | "anthropic";

export interface ConnectedProvider {
  id: ProviderId;
  apiKey: string;
  models: string[];
  defaultModel: string;
}

interface LLMState {
  connected: ConnectedProvider[];
  activeModelId: string | null;
  addOrUpdateProvider: (provider: ConnectedProvider) => void;
  removeProvider: (id: ProviderId) => void;
  setActiveModel: (modelId: string) => void;
  getProviderForModel: (modelId: string) => ConnectedProvider | undefined;
}

export const useLLMStore = create<LLMState>()(
  persist(
    (set, get) => ({
      connected: [],
      activeModelId: null,

      addOrUpdateProvider: (provider) =>
        set((state) => {
          const normalizedProvider = normalizeProviderConfig(provider);
          const others = state.connected.filter((c) => c.id !== normalizedProvider.id);
          const nextConnected = [...others, normalizedProvider];
          
          // If no active model, set it to this provider's default
          let nextActive = state.activeModelId
            ? normalizeModelId(normalizedProvider.id, state.activeModelId)
            : state.activeModelId;
          if (!nextActive && normalizedProvider.defaultModel) {
            nextActive = normalizedProvider.defaultModel;
          }
          nextActive = normalizeActiveModel(nextActive, nextConnected);

          return {
            connected: nextConnected,
            activeModelId: nextActive,
          };
        }),

      removeProvider: (id) =>
        set((state) => {
          const nextConnected = state.connected.filter((c) => c.id !== id);
          
          // If the removed provider owned the active model, reset active model
          let nextActive = state.activeModelId;
          const removedProvider = state.connected.find((c) => c.id === id);
          if (removedProvider && nextActive && removedProvider.models.includes(nextActive)) {
            nextActive = nextConnected[0]?.defaultModel || null;
          }
          nextActive = normalizeActiveModel(nextActive, nextConnected);

          return {
            connected: nextConnected,
            activeModelId: nextActive,
          };
        }),

      setActiveModel: (modelId) =>
        set((state) => ({
          activeModelId: normalizeActiveModel(modelId, state.connected),
        })),

      getProviderForModel: (modelId) => {
        const { connected } = get();
        return connected.find((c) => c.models.includes(normalizeModelId(c.id, modelId)));
      },
    }),
    {
      name: "mutualiq-llm-store",
      // Persist provider config across browser restarts so connected models
      // survive full app reloads and reopened sessions.
      storage: createJSONStorage(() =>
        typeof window !== "undefined" ? window.localStorage : undefined,
      ),
      merge: (persistedState, currentState) => {
        const persisted = (persistedState ?? {}) as Partial<LLMState>;
        const connected = Array.isArray(persisted.connected)
          ? persisted.connected.map(normalizeProviderConfig)
          : currentState.connected;
        const activeModelId = normalizeActiveModel(persisted.activeModelId ?? null, connected);

        return {
          ...currentState,
          ...persisted,
          connected,
          activeModelId,
        };
      },
    }
  )
);
