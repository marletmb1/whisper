import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";
import { anthropicAdapter } from "./anthropic";
import { currentUser } from "@/lib/server/auth";
import { readLLMConfig, readLLMSetup, viaNetlifyGateway, type LLMConfig } from "./config";
import { openaiAdapter } from "./openai";
import { LLMConfigError, RefusalError, type LLMAdapter, type Tier } from "./types";

export { RefusalError, LLMConfigError } from "./types";

/** Adaptador listo para usar, con la configuración que lo generó. */
export type AI = LLMAdapter & {
  config: LLMConfig;
  /** Cabeceras X-AI-Provider / X-AI-Model del modelo usado en ese nivel. */
  headers(tier: Tier): Record<string, string>;
};

/** Cabecera con la que el cliente pide un proveedor concreto. */
export const AI_CHOICE_HEADER = "X-AI-Choice";

const cache = new Map<string, AI>();

function build(config: LLMConfig): AI {
  const key = JSON.stringify(config);
  let ai = cache.get(key);
  if (!ai) {
    const adapter = config.provider === "anthropic" || config.provider === "anthropic-netlify" ? anthropicAdapter(config) : openaiAdapter(config);
    ai = {
      ...adapter,
      config,
      headers: (tier) => ({ "X-AI-Provider": config.provider, "X-AI-Model": tier === "smart" ? config.model : config.fastModel }),
    };
    cache.set(key, ai);
  }
  return ai;
}

/** Proveedor por defecto (variables AI_* / AI_PROVIDER). */
export function llm(): AI {
  const res = readLLMConfig(process.env);
  if (!res.ok) throw new LLMConfigError(res.error);
  return build(res.config);
}

/**
 * Proveedor para esta petición: el que pide la cabecera X-AI-Choice si está
 * configurado y hay sesión iniciada (lo pagan las claves del proyecto); si no,
 * el de por defecto.
 */
export async function llmFor(req: Request): Promise<AI> {
  const choice = req.headers.get(AI_CHOICE_HEADER)?.trim().toLowerCase();
  const setup = readLLMSetup(process.env);
  if (choice && choice !== setup.defaultProvider) {
    const cfg = setup.available.find((c) => c.provider === choice);
    if (cfg && (await currentUser().catch(() => null))) return build(cfg);
  }
  return llm();
}

/** Proveedores y modelos (sin claves), para /api/health. */
export function aiStatus() {
  const setup = readLLMSetup(process.env);
  const available = setup.available.map(({ provider, model, fastModel, baseURL }) => ({
    provider,
    model,
    fastModel,
    gateway: baseURL ? new URL(baseURL).host : null,
    netlify: viaNetlifyGateway(process.env, provider),
  }));
  const current = available.find((a) => a.provider === setup.defaultProvider);
  if (!current) return { configured: false as const, error: setup.error ?? "IA sin configurar.", available };
  return { configured: true as const, ...current, available };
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
