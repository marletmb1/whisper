import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod";
import { ANTHROPIC_API_URL, type LLMConfig } from "./config";
import { RefusalError, type Effort, type JsonRequest, type LLMAdapter, type TextRequest } from "./types";

/**
 * Si los filtros de seguridad rechazan una petición, la API la reintenta en
 * otro modelo de Claude (fallback del lado del servidor). Solo en los modelos
 * que lo admiten y hablando directo con Anthropic o con el gateway de Netlify;
 * con un AI_BASE_URL propio (p. ej. Vercel) no se envía, por si no lo soporta.
 */
const FALLBACK_BETA = "server-side-fallback-2026-07-01";
const FALLBACK_MODELS = new Set(["claude-sonnet-5-5", "claude-opus-5-5", "claude-opus-5", "claude-fable-5-1", "claude-fable-5-2"]);

/** Modelos que aceptan `output_config.effort`. */
const supportsEffort = (model: string) =>
  /^claude-(opus|sonnet|haiku|fable|mythos)-5/.test(model) || /^claude-opus-4-[5-8]/.test(model) || model === "claude-sonnet-4-6";

export function anthropicAdapter(cfg: LLMConfig): LLMAdapter {
  // Sin apiKey/baseURL explícitos, el SDK usa ANTHROPIC_API_KEY / ANTHROPIC_BASE_URL del entorno.
  const client = new Anthropic({
    ...(cfg.apiKey ? { apiKey: cfg.apiKey } : {}),
    ...(cfg.baseURL ? { baseURL: cfg.baseURL } : {}),
  });
  const modelFor = (tier: "smart" | "fast") => (tier === "smart" ? cfg.model : cfg.fastModel);
  // Directo a Anthropic o por el gateway de Netlify (baseURL del entorno); no con otros gateways.
  const direct = !cfg.baseURL || cfg.baseURL === ANTHROPIC_API_URL;

  const extras = (model: string, effort: Effort | undefined) => ({
    ...(effort && supportsEffort(model) ? { output_config: { effort } } : {}),
    ...(direct && FALLBACK_MODELS.has(model) ? { betas: [FALLBACK_BETA], fallbacks: "default" as const } : {}),
  });

  return {
    async *streamText(req: TextRequest) {
      const model = modelFor(req.tier);
      const stream = client.beta.messages.stream(
        {
          model,
          max_tokens: req.maxTokens,
          system: req.system,
          messages: [{ role: "user", content: req.user }],
          ...extras(model, req.effort),
        },
        { signal: req.signal },
      );
      for await (const event of stream) {
        if (event.type === "content_block_delta" && event.delta.type === "text_delta") yield event.delta.text;
      }
      const final = await stream.finalMessage();
      if (final.stop_reason === "refusal") throw new RefusalError();
    },

    async json<S extends z.ZodType>(req: JsonRequest<S>): Promise<z.infer<S>> {
      const model = modelFor(req.tier);
      const base = extras(model, req.effort);
      const response = await client.beta.messages.parse({
        model,
        max_tokens: req.maxTokens,
        system: req.system,
        messages: [{ role: "user", content: req.user }],
        ...base,
        output_config: { ...(base.output_config ?? {}), format: betaZodOutputFormat(req.schema) },
      });
      if (response.stop_reason === "refusal") throw new RefusalError();
      if (response.parsed_output == null) {
        throw new Error(`Model returned unparseable output (stop_reason=${response.stop_reason})`);
      }
      return response.parsed_output as z.infer<S>;
    },
  };
}
