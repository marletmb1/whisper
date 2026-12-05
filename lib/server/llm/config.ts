/**
 * Configuración de los proveedores de IA desde variables de entorno.
 *
 * Varios proveedores a la vez, cada uno con su clave (el usuario elige en la
 * interfaz cuál usar):
 *   ANTHROPIC_API_KEY, OPENAI_API_KEY, DEEPSEEK_API_KEY, OPENAI_COMPATIBLE_API_KEY
 *   <PREFIJO>_MODEL / <PREFIJO>_MODEL_FAST / <PREFIJO>_BASE_URL   (opcionales)
 *
 * Claude con tu clave Y con los créditos de Netlify a la vez: guarda tu clave en
 * CLAUDE_API_KEY y deja ANTHROPIC_API_KEY/ANTHROPIC_BASE_URL sin definir, para
 * que el AI Gateway de Netlify las inyecte ("anthropic-netlify").
 *
 * Proveedor por defecto:
 *   AI_PROVIDER    anthropic | openai | deepseek | openai-compatible
 *                  (sin él: el primero con clave, en ese orden)
 *   AI_MODEL, AI_MODEL_FAST, AI_API_KEY, AI_BASE_URL
 *                  valen para el proveedor de AI_PROVIDER (forma corta, un solo proveedor)
 *
 * Claude también funciona con las credenciales que inyecta el AI Gateway de
 * Netlify (ANTHROPIC_API_KEY / ANTHROPIC_AUTH_TOKEN). Funciones puras (reciben el
 * entorno) para poder testearlas.
 */

export const PROVIDERS = ["anthropic", "anthropic-netlify", "openai", "deepseek", "openai-compatible"] as const;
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
  "anthropic-netlify": { model: "claude-sonnet-5-5", fast: "claude-haiku-5-5" },
  deepseek: { model: "deepseek-v4-pro", fast: "deepseek-flash" },
};

const DEFAULT_BASE_URL: Partial<Record<Provider, string>> = {
  deepseek: "https://api.deepseek.com",
};

/** Prefijo de las variables propias de cada proveedor. */
export const ENV_PREFIX: Record<Provider, string> = {
  anthropic: "ANTHROPIC",
  "anthropic-netlify": "ANTHROPIC",
  openai: "OPENAI",
  deepseek: "DEEPSEEK",
  "openai-compatible": "OPENAI_COMPATIBLE",
};

type Env = Record<string, string | undefined>;
const clean = (v: string | undefined) => (v && v.trim() ? v.trim() : undefined);

const isProvider = (v: string): v is Provider => (PROVIDERS as readonly string[]).includes(v);

/** AI_PROVIDER tal cual (null si no está) o un error si no es válido. */
function declaredDefault(env: Env): { ok: true; provider: Provider | null } | { ok: false; error: string } {
  const raw = clean(env.AI_PROVIDER)?.toLowerCase();
  if (!raw) return { ok: true, provider: null };
  if (!isProvider(raw)) return { ok: false, error: `AI_PROVIDER="${raw}" no es válido. Usa: ${PROVIDERS.join(", ")}.` };
  return { ok: true, provider: raw };
}

/** ¿ANTHROPIC_API_KEY/ANTHROPIC_BASE_URL los inyectó el AI Gateway de Netlify? */
export function anthropicFromNetlify(env: Env): boolean {
  const base = clean(env.ANTHROPIC_BASE_URL);
  const key = clean(env.ANTHROPIC_API_KEY);
  if (!base || !key) return false;
  const gwKey = clean(env.NETLIFY_AI_GATEWAY_KEY);
  const gwUrl = clean(env.NETLIFY_AI_GATEWAY_URL) ?? clean(env.NETLIFY_AI_GATEWAY_BASE_URL);
  if ((gwKey && key === gwKey) || (gwUrl && base.startsWith(gwUrl))) return true;
  try {
    return new URL(base).hostname.toLowerCase().includes("netlify");
  } catch {
    return false;
  }
}

/** Claude con tu clave ("anthropic") o con la del gateway de Netlify ("anthropic-netlify"). */
function readAnthropicConfig(env: Env, provider: "anthropic" | "anthropic-netlify", shortForm: boolean): ConfigResult {
  const pick = (name: string) => clean(env[`ANTHROPIC_${name}`]) ?? (shortForm ? clean(env[`AI_${name}`]) : undefined);
  const defaults = DEFAULT_MODELS[provider]!;
  const explicitModel = pick("MODEL");
  const model = explicitModel ?? defaults.model;
  const fastModel = pick("MODEL_FAST") ?? (explicitModel ? model : defaults.fast);
  const netlify = anthropicFromNetlify(env);

  if (provider === "anthropic-netlify") {
    if (!netlify) return { ok: false, error: "El AI Gateway de Netlify no está activo para Claude (no inyectó ANTHROPIC_API_KEY/ANTHROPIC_BASE_URL)." };
    // Sin apiKey/baseURL explícitos: el SDK usa las que inyecta Netlify.
    return { ok: true, config: { provider, model, fastModel } };
  }

  const apiKey = clean(env.CLAUDE_API_KEY) ?? (shortForm ? clean(env.AI_API_KEY) : undefined);
  const envKey = netlify ? undefined : clean(env.ANTHROPIC_API_KEY) ?? clean(env.ANTHROPIC_AUTH_TOKEN);
  if (!apiKey && !envKey) {
    return { ok: false, error: `Falta ${shortForm ? "AI_API_KEY (o ANTHROPIC_API_KEY / CLAUDE_API_KEY)" : "ANTHROPIC_API_KEY (o CLAUDE_API_KEY)"} para anthropic.` };
  }
  // Si Netlify inyectó su URL, hay que fijar la de Anthropic: si no, el SDK mandaría tu clave al gateway.
  const baseURL = clean(env.CLAUDE_BASE_URL) ?? (shortForm ? clean(env.AI_BASE_URL) : undefined) ?? (netlify ? ANTHROPIC_API_URL : undefined);
  return { ok: true, config: { provider, model, fastModel, apiKey, baseURL } };
}

export const ANTHROPIC_API_URL = "https://api.anthropic.com";

/**
 * Configuración de un proveedor concreto. Las variables con su prefijo mandan;
 * las AI_* solo se aplican si es el proveedor de AI_PROVIDER (o, sin AI_PROVIDER,
 * si es Claude, para mantener la configuración original).
 */
export function readProviderConfig(env: Env, provider: Provider): ConfigResult {
  const decl = declaredDefault(env);
  const shortForm = decl.ok && (decl.provider ?? "anthropic") === provider;
  if (provider === "anthropic" || provider === "anthropic-netlify") return readAnthropicConfig(env, provider, shortForm);
  const pre = ENV_PREFIX[provider];
  const pick = (name: string) => clean(env[`${pre}_${name}`]) ?? (shortForm ? clean(env[`AI_${name}`]) : undefined);

  const defaults = DEFAULT_MODELS[provider];
  const explicitModel = pick("MODEL");
  const model = explicitModel ?? defaults?.model;
  const apiKey = pick("API_KEY");
  const baseURL = pick("BASE_URL") ?? DEFAULT_BASE_URL[provider];
  const keyVar = shortForm ? `AI_API_KEY (o ${pre}_API_KEY)` : `${pre}_API_KEY`;

  if (!apiKey) {
    return { ok: false, error: `Falta ${keyVar} para el proveedor "${provider}".` };
  }
  if (!model) return { ok: false, error: `Falta ${shortForm ? "AI_MODEL" : `${pre}_MODEL`} para el proveedor "${provider}".` };
  if (provider === "openai-compatible" && !baseURL) {
    return { ok: false, error: `Falta ${shortForm ? "AI_BASE_URL" : `${pre}_BASE_URL`} para "openai-compatible".` };
  }
  // Si se define el modelo sin el rápido, el rápido es el mismo (no se mezcla con el default).
  const fastModel = pick("MODEL_FAST") ?? (explicitModel ? model : (defaults?.fast ?? model));
  return { ok: true, config: { provider, model, fastModel, apiKey, baseURL } };
}

export interface LLMSetup {
  /** Proveedor por defecto (null si no hay ninguno utilizable). */
  defaultProvider: Provider | null;
  /** Error del proveedor por defecto, si lo hay. */
  error?: string;
  /** Proveedores con credenciales completas, en orden de PROVIDERS. */
  available: LLMConfig[];
}

export function readLLMSetup(env: Env): LLMSetup {
  const available = PROVIDERS.map((p) => readProviderConfig(env, p)).flatMap((r) => (r.ok ? [r.config] : []));
  const decl = declaredDefault(env);
  if (!decl.ok) return { defaultProvider: null, error: decl.error, available };
  if (decl.provider) {
    const r = readProviderConfig(env, decl.provider);
    return r.ok ? { defaultProvider: decl.provider, available } : { defaultProvider: null, error: r.error, available };
  }
  if (available[0]) return { defaultProvider: available[0].provider, available };
  return { defaultProvider: null, error: readProviderConfig(env, "anthropic").ok ? undefined : "No hay ningún proveedor de IA configurado: define AI_API_KEY (o ANTHROPIC_API_KEY, CLAUDE_API_KEY, OPENAI_API_KEY, DEEPSEEK_API_KEY).", available };
}

/**
 * ¿Las llamadas a este proveedor pasan por el AI Gateway de Netlify? Netlify
 * inyecta <PREFIJO>_API_KEY y <PREFIJO>_BASE_URL (apuntando a su gateway) solo
 * si no definiste tu propia clave; el SDK las toma del entorno.
 */
export function viaNetlifyGateway(env: Env, provider: Provider): boolean {
  if (provider === "anthropic-netlify") return true;
  if (provider === "anthropic") return false;
  const base = clean(env[`${ENV_PREFIX[provider]}_BASE_URL`]);
  if (!base) return false;
  if (base === clean(env.NETLIFY_AI_GATEWAY_BASE_URL) || base === clean(env.NETLIFY_AI_GATEWAY_URL)) return true;
  try {
    return new URL(base).hostname.toLowerCase().includes("netlify");
  } catch {
    return false;
  }
}

/** Configuración del proveedor por defecto. */
export function readLLMConfig(env: Env): ConfigResult {
  const setup = readLLMSetup(env);
  if (!setup.defaultProvider) return { ok: false, error: setup.error ?? "IA sin configurar." };
  return readProviderConfig(env, setup.defaultProvider);
}
