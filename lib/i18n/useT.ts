"use client";

import { usePrefs } from "@/lib/store/prefs";
import { dictionaries } from "./dict";

export function useT() {
  const lang = usePrefs((s) => s.uiLang);
  return dictionaries[lang];
}
