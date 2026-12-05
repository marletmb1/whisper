"use client";

import { usePrefs } from "@/lib/store/prefs";

/**
 * Cabeceras para las rutas de IA: JSON + el proveedor elegido en la interfaz.
 * El servidor solo lo respeta si está configurado y hay sesión iniciada.
 */
export function aiHeaders(): Record<string, string> {
  const choice = usePrefs.getState().setup.aiProvider;
  return { "Content-Type": "application/json", ...(choice ? { "X-AI-Choice": choice } : {}) };
}
