import { describe, expect, it } from "vitest";
import { readLLMConfig } from "@/lib/server/llm/config";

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
