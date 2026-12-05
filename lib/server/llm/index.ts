import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";
import { anthropicAdapter } from "./anthropic";
import { readLLMConfig } from "./config";
import { openaiAdapter } from "./openai";
import { LLMConfigError, RefusalError, type LLMAdapter } from "./types";

export { RefusalError, LLMConfigError } from "./types";

let cached: LLMAdapter | null = null;

/** Adaptador del proveedor configurado en las variables AI_*. */
export function llm(): LLMAdapter {
  if (cached) return cached;
  const res = readLLMConfig(process.env);
  if (!res.ok) throw new LLMConfigError(res.error);
  cached = res.config.provider === "anthropic" ? anthropicAdapter(res.config) : openaiAdapter(res.config);
  return cached;
}

/** Proveedor y modelos activos (sin claves), para /api/health. */
export function aiStatus() {
  const res = readLLMConfig(process.env);
  if (!res.ok) return { configured: false as const, error: res.error };
  const { provider, model, fastModel, baseURL } = res.config;
  return { configured: true as const, provider, model, fastModel, gateway: baseURL ? new URL(baseURL).host : null };
}

/** Cabeceras que indican al cliente qué proveedor y modelo respondieron. */
export function aiModelHeaders(tier: "smart" | "fast"): Record<string, string> {
  const res = readLLMConfig(process.env);
  if (!res.ok) return {};
  return { "X-AI-Provider": res.config.provider, "X-AI-Model": tier === "smart" ? res.config.model : res.config.fastModel };
}

/** Respuesta HTTP para cualquier error de IA, sea del SDK de Anthropic o del de OpenAI. */
export function aiErrorResponse(error: unknown): Response {
  if (error instanceof LLMConfigError) return Response.json({ error: error.message }, { status: 503 });
  if (error instanceof RefusalError) return Response.json({ error: error.message }, { status: 422 });

  const apiError = error instanceof Anthropic.APIError || error instanceof OpenAI.APIError ? error : null;
  if (apiError) {
    const status = apiError.status ?? 502;
    const message =
      status === 401 ? "Invalid AI API key (check AI_API_KEY)"
      : status === 429 ? "AI provider rate limit or quota exceeded, retry later"
      : status === 404 ? "Model not found (check AI_MODEL / AI_MODEL_FAST)"
      : apiError.message;
    return Response.json({ error: message }, { status });
  }
  console.error(error);
  return Response.json({ error: "Unexpected server error" }, { status: 500 });
}
