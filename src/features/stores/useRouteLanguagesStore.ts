import { create } from "zustand";

export const DEFAULT_ROUTE_LANGUAGES = ["en"] as const;

export interface RouteLanguagesStore {
  selectedLanguages: string[];
  addLanguage: (code: string) => void;
  removeLanguage: (code: string) => void;
  setLanguages: (codes: string[]) => void;
  initDefault: () => void;
  clear: () => void;
}

const normalizeUniqueLanguages = (codes: string[]): string[] => {
  const seen = new Set<string>();
  const next: string[] = [];
  for (const code of codes) {
    const trimmed = code.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      next.push(trimmed);
    }
  }
  return next;
};

export const useRouteLanguagesStore = create<RouteLanguagesStore>((set) => ({
  selectedLanguages: [...DEFAULT_ROUTE_LANGUAGES],
  addLanguage: (code) =>
    set((state) => {
      const trimmed = code.trim();
      if (!trimmed) return state;
      if (state.selectedLanguages.some((c) => c.toLowerCase() === trimmed.toLowerCase())) {
        return state;
      }
      return { selectedLanguages: [...state.selectedLanguages, trimmed] };
    }),
  removeLanguage: (code) =>
    set((state) => ({
      selectedLanguages: state.selectedLanguages.filter(
        (c) => c.toLowerCase() !== code.toLowerCase()
      ),
    })),
  setLanguages: (codes) => set({ selectedLanguages: normalizeUniqueLanguages(codes) }),
  initDefault: () => set({ selectedLanguages: [...DEFAULT_ROUTE_LANGUAGES] }),
  clear: () => set({ selectedLanguages: [] }),
}));

export default useRouteLanguagesStore;
