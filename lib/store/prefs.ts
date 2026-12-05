"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { DEFAULT_SETUP, type Lang, type Setup } from "@/lib/types";

interface PrefsState {
  uiLang: Lang;
  setup: Setup;
  setUiLang: (l: Lang) => void;
  saveSetup: (s: Setup) => void;
}

export const usePrefs = create<PrefsState>()(
  persist(
    (set) => ({
      uiLang: "en",
      setup: DEFAULT_SETUP,
      setUiLang: (uiLang) => set({ uiLang }),
      saveSetup: (setup) => set({ setup }),
    }),
    { name: "codecue-prefs", version: 1 },
  ),
);
