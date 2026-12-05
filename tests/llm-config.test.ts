import { describe, expect, it } from "vitest";
import { anthropicFromNetlify, readLLMConfig, readLLMSetup, readProviderConfig, viaNetlifyGateway } from "@/lib/server/llm/config";

const ok = (env: Record<string, string>) => {
  const r = readLLMConfig(env);
  if (!r.ok) throw new Error(r.error);
  return r.config;
};
const err = (env: Record<string, string>) => {
  const r = readLLMConfig(env);
  if (r.ok) throw new Error("expected an error");
  return r.error;
};

describe("readLLMConfig", () => {
  it("sin AI_* usa Claude con las credenciales de Anthropic (p. ej. Netlify AI Gateway)", () => {
    expect(ok({ ANTHROPIC_API_KEY: "x" })).toEqual({
      provider: "anthropic",
      model: "claude-sonnet-5-5",
      fastModel: "claude-haiku-5-5",
      apiKey: undefined,
      baseURL: undefined,
    });
  });

  it("sin ninguna clave de Anthropic avisa qué falta", () => {
    expect(err({})).toMatch(/AI_API_KEY/);
  });

  it("openai exige modelo y clave", () => {
    expect(err({ AI_PROVIDER: "openai", AI_API_KEY: "k" })).toMatch(/AI_MODEL/);
    expect(err({ AI_PROVIDER: "openai", AI_MODEL: "gpt-x" })).toMatch(/AI_API_KEY/);
    expect(ok({ AI_PROVIDER: "openai", AI_MODEL: "gpt-x", OPENAI_API_KEY: "k" }).provider).toBe("openai");
  });

  it("AI_MODEL sin AI_MODEL_FAST usa el mismo modelo para ambas tareas", () => {
    const c = ok({ AI_PROVIDER: "openai", AI_MODEL: "gpt-x", AI_API_KEY: "k" });
    expect(c.fastModel).toBe("gpt-x");
    const a = ok({ AI_MODEL: "claude-opus-5-5", AI_API_KEY: "k" });
    expect(a.fastModel).toBe("claude-opus-5-5");
  });

  it("deepseek trae modelo y URL por defecto", () => {
    expect(ok({ AI_PROVIDER: "deepseek", AI_API_KEY: "k" })).toMatchObject({
      model: "deepseek-v4-pro",
      fastModel: "deepseek-flash",
      baseURL: "https://api.deepseek.com",
    });
  });

  it("openai-compatible exige AI_BASE_URL", () => {
    expect(err({ AI_PROVIDER: "openai-compatible", AI_MODEL: "m", AI_API_KEY: "k" })).toMatch(/AI_BASE_URL/);
  });

  it("Claude vía gateway: AI_BASE_URL y AI_API_KEY propios", () => {
    expect(ok({ AI_BASE_URL: "https://ai-gateway.vercel.sh", AI_API_KEY: "v" })).toMatchObject({
      provider: "anthropic",
      baseURL: "https://ai-gateway.vercel.sh",
      apiKey: "v",
    });
  });

  it("rechaza proveedores desconocidos e ignora espacios y mayúsculas", () => {
    expect(err({ AI_PROVIDER: "gemini" })).toMatch(/no es válido/);
    expect(ok({ AI_PROVIDER: " DeepSeek ", AI_API_KEY: " k " }).apiKey).toBe("k");
  });
});

describe("varios proveedores a la vez", () => {
  const env = {
    AI_PROVIDER: "deepseek",
    DEEPSEEK_API_KEY: "d",
    OPENAI_API_KEY: "o",
    OPENAI_MODEL: "gpt-x",
    ANTHROPIC_API_KEY: "a",
  };

  it("lista los proveedores con clave y respeta AI_PROVIDER como defecto", () => {
    const s = readLLMSetup(env);
    expect(s.defaultProvider).toBe("deepseek");
    expect(s.available.map((c) => c.provider)).toEqual(["anthropic", "openai", "deepseek"]);
  });

  it("cada proveedor usa sus propias variables", () => {
    expect(readProviderConfig(env, "openai")).toMatchObject({ ok: true, config: { model: "gpt-x", fastModel: "gpt-x", apiKey: "o" } });
    expect(readProviderConfig(env, "deepseek")).toMatchObject({ ok: true, config: { model: "deepseek-v4-pro", apiKey: "d" } });
    expect(readProviderConfig(env, "openai-compatible")).toMatchObject({ ok: false });
  });

  it("las AI_* solo aplican al proveedor de AI_PROVIDER", () => {
    const e = { AI_PROVIDER: "deepseek", AI_API_KEY: "d", AI_MODEL: "deepseek-flash", OPENAI_API_KEY: "o" };
    expect(readProviderConfig(e, "deepseek")).toMatchObject({ ok: true, config: { model: "deepseek-flash", apiKey: "d" } });
    // OpenAI no hereda AI_MODEL: le falta OPENAI_MODEL.
    expect(readProviderConfig(e, "openai")).toMatchObject({ ok: false, error: expect.stringMatching(/OPENAI_MODEL/) });
  });

  it("sin AI_PROVIDER el defecto es el primero con clave", () => {
    expect(readLLMSetup({ DEEPSEEK_API_KEY: "d" }).defaultProvider).toBe("deepseek");
    expect(readLLMConfig({ DEEPSEEK_API_KEY: "d" })).toMatchObject({ ok: true, config: { provider: "deepseek" } });
  });

  it("si el proveedor por defecto está incompleto informa el error pero lista los demás", () => {
    const s = readLLMSetup({ AI_PROVIDER: "openai", DEEPSEEK_API_KEY: "d" });
    expect(s.defaultProvider).toBeNull();
    expect(s.error).toMatch(/OPENAI_API_KEY|AI_API_KEY/);
    expect(s.available.map((c) => c.provider)).toEqual(["deepseek"]);
  });
});


describe("AI Gateway de Netlify", () => {
  const injected = { ANTHROPIC_API_KEY: "nf-key", ANTHROPIC_BASE_URL: "https://mi-sitio.netlify.app/.netlify/ai" };

  it("solo gateway: Claude por Netlify, sin clave propia", () => {
    const s = readLLMSetup(injected);
    expect(s.available.map((c) => c.provider)).toEqual(["anthropic-netlify"]);
    expect(s.defaultProvider).toBe("anthropic-netlify");
    // El SDK toma la clave y la URL del entorno.
    expect(s.available[0]?.apiKey).toBeUndefined();
    expect(s.available[0]?.baseURL).toBeUndefined();
  });

  it("CLAUDE_API_KEY + gateway: las dos opciones, y tu clave va directo a Anthropic", () => {
    const s = readLLMSetup({ ...injected, CLAUDE_API_KEY: "mine" });
    expect(s.available.map((c) => c.provider)).toEqual(["anthropic", "anthropic-netlify"]);
    expect(s.available[0]).toMatchObject({ apiKey: "mine", baseURL: "https://api.anthropic.com" });
  });

  it("también lo reconoce por NETLIFY_AI_GATEWAY_KEY o NETLIFY_AI_GATEWAY_URL", () => {
    expect(anthropicFromNetlify({ ANTHROPIC_API_KEY: "k", ANTHROPIC_BASE_URL: "https://gw.example/anthropic", NETLIFY_AI_GATEWAY_KEY: "k" })).toBe(true);
    expect(anthropicFromNetlify({ ANTHROPIC_API_KEY: "x", ANTHROPIC_BASE_URL: "https://gw.example/anthropic", NETLIFY_AI_GATEWAY_URL: "https://gw.example" })).toBe(true);
  });

  it("con ANTHROPIC_API_KEY propia (Netlify no inyecta) no hay opción de Netlify", () => {
    expect(anthropicFromNetlify({ ANTHROPIC_API_KEY: "sk-ant" })).toBe(false);
    expect(readLLMSetup({ ANTHROPIC_API_KEY: "sk-ant" }).available.map((c) => c.provider)).toEqual(["anthropic"]);
    expect(viaNetlifyGateway({ DEEPSEEK_BASE_URL: "https://api.deepseek.com" }, "deepseek")).toBe(false);
    expect(viaNetlifyGateway({ OPENAI_BASE_URL: "https://x.netlify.app/.netlify/ai" }, "openai")).toBe(true);
  });
});
