/**
 * Configuración del proveedor de IA desde variables de entorno.
 *
 *   AI_PROVIDER    anthropic | openai | deepseek | openai-compatible   (por defecto: anthropic)
 *   AI_MODEL       modelo principal: sugerir, Pánico, evaluar, debrief
 *   AI_MODEL_FAST  modelo rápido: clasificar turnos y seguir Pánico (por defecto: AI_MODEL)
 *   AI_API_KEY     clave del proveedor
 *   AI_BASE_URL    opcional: gateway o endpoint propio
 *
 * Sin variables AI_*, se usa Claude con las credenciales que el SDK de Anthropic
 * encuentre (ANTHROPIC_API_KEY, o las que inyecta el AI Gateway de Netlify).
 * Función pura (recibe el entorno) para poder testearla.
 */

export const PROVIDERS = ["anthropic", "openai", "deepseek", "openai-compatible"] as const;
export type Provider = (typeof PROVIDERS)[number];

export interface LLMConfig {
  provider: Provider;
  model: string;
  fastModel: string;
  apiKey?: string;
  baseURL?: string;
}

export type ConfigResult = { ok: true; config: LLMConfig } | { ok: false; error: string };

const DEFAULT_MODELS: Partial<Record<Provider, { model: string; fast: string }>> = {
  anthropic: { model: "claude-sonnet-5-5", fast: "claude-haiku-5-5" },
  deepseek: { model: "deepseek-v4-pro", fast: "deepseek-flash" },
};

const DEFAULT_BASE_URL: Partial<Record<Provider, string>> = {
  deepseek: "https://api.deepseek.com",
};

type Env = Record<string, string | undefined>;
const clean = (v: string | undefined) => (v && v.trim() ? v.trim() : undefined);

export function readLLMConfig(env: Env): ConfigResult {
  const rawProvider = clean(env.AI_PROVIDER)?.toLowerCase() ?? "anthropic";
  if (!PROVIDERS.includes(rawProvider as Provider)) {
    return { ok: false, error: `AI_PROVIDER="${rawProvider}" no es válido. Usa: ${PROVIDERS.join(", ")}.` };
  }
  const provider = rawProvider as Provider;
  const defaults = DEFAULT_MODELS[provider];
  const model = clean(env.AI_MODEL) ?? defaults?.model;
  if (!model) return { ok: false, error: `Falta AI_MODEL para el proveedor "${provider}".` };

  // Si se define AI_MODEL sin AI_MODEL_FAST, el rápido es el mismo modelo (no se mezcla con el default).
  const fastModel = clean(env.AI_MODEL_FAST) ?? (clean(env.AI_MODEL) ? model : (defaults?.fast ?? model));
  const baseURL = clean(env.AI_BASE_URL) ?? DEFAULT_BASE_URL[provider];
  const apiKey = clean(env.AI_API_KEY);

  if (provider === "openai-compatible" && !baseURL) {
    return { ok: false, error: 'Falta AI_BASE_URL para "openai-compatible".' };
  }
  if (provider === "anthropic") {
    // El SDK de Anthropic también acepta ANTHROPIC_API_KEY / ANTHROPIC_AUTH_TOKEN (Netlify AI Gateway).
    if (!apiKey && !clean(env.ANTHROPIC_API_KEY) && !clean(env.ANTHROPIC_AUTH_TOKEN)) {
      return { ok: false, error: "Falta AI_API_KEY (o ANTHROPIC_API_KEY) para anthropic." };
    }
  } else if (!apiKey && !(provider === "openai" && clean(env.OPENAI_API_KEY))) {
    return { ok: false, error: `Falta AI_API_KEY para el proveedor "${provider}".` };
  }

  return { ok: true, config: { provider, model, fastModel, apiKey, baseURL } };
}
