import { create } from "zustand";

export interface ApiCallRecord {
  id: string;
  source: "api" | "llm";
  url: string;
  method: string;
  status: number;
  responseTimeMs: number;
  rateLimitLimit: string | null;
  rateLimitRemaining: string | null;
  provider?: string | null;
  model?: string | null;
  inputTokens?: number | null;
  outputTokens?: number | null;
  totalTokens?: number | null;
  timestamp: number;
}

interface ApiMonitorState {
  calls: ApiCallRecord[];
  addCall: (call: Omit<ApiCallRecord, "id">) => void;
  clearCalls: () => void;
  isOpen: boolean;
  toggleOpen: () => void;
}

export const useApiMonitorStore = create<ApiMonitorState>((set) => ({
  calls: [],
  addCall: (call) =>
    set((state) => {
      const newCall = { ...call, id: Math.random().toString(36).substr(2, 9) };
      // Keep only the last 50 calls
      return { calls: [newCall, ...state.calls].slice(0, 50) };
    }),
  clearCalls: () => set({ calls: [] }),
  isOpen: false,
  toggleOpen: () => set((state) => ({ isOpen: !state.isOpen })),
}));
