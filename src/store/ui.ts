import { create } from "zustand";
import { persist } from "zustand/middleware";

type Theme = "light" | "dark" | "system";

interface UIState {
  theme: Theme;
  setTheme: (theme: Theme) => void;
  addFundOpen: boolean;
  openAddFund: () => void;
  closeAddFund: () => void;
  importCasOpen: boolean;
  openImportCas: () => void;
  closeImportCas: () => void;
}

export const useUIStore = create<UIState>()(
  persist(
    (set) => ({
      theme: "dark",
      setTheme: (theme) => set({ theme }),
      addFundOpen: false,
      openAddFund: () => set({ addFundOpen: true }),
      closeAddFund: () => set({ addFundOpen: false }),
      importCasOpen: false,
      openImportCas: () => set({ importCasOpen: true }),
      closeImportCas: () => set({ importCasOpen: false }),
    }),
    {
      name: "mutualiq-ui-store",
      partialize: (state) => ({ theme: state.theme }),
    }
  )
);
