import "server-only";
import OpenAI from "openai";
import { zodResponseFormat } from "openai/helpers/zod";
import { z } from "zod";
import type { LLMConfig } from "./config";
import { RefusalError, type JsonRequest, type LLMAdapter, type TextRequest } from "./types";

type Message = OpenAI.Chat.Completions.ChatCompletionMessageParam;

/**
 * Adaptador con el SDK de OpenAI. Sirve para:
 * - openai: salida JSON estricta por esquema (Structured Outputs).
 * - deepseek y openai-compatible (OpenRouter, Groq, Vercel, …): misma API con
 *   otra baseURL. Como no todos garantizan el esquema, se pide "JSON mode",
 *   se valida con Zod y, si falla, se reintenta una vez indicando el error.
 */
export function openaiAdapter(cfg: LLMConfig): LLMAdapter {
  const client = new OpenAI({
    ...(cfg.apiKey ? { apiKey: cfg.apiKey } : {}),
    ...(cfg.baseURL ? { baseURL: cfg.baseURL } : {}),
  });
  const isOpenAI = cfg.provider === "openai";
  const modelFor = (tier: "smart" | "fast") => (tier === "smart" ? cfg.model : cfg.fastModel);
  // Los modelos actuales de OpenAI usan max_completion_tokens; los compatibles, max_tokens.
  const limit = (n: number) => (isOpenAI ? { max_completion_tokens: n } : { max_tokens: n });
  // DeepSeek V4 razona ("thinking") por defecto antes de escribir: varios segundos
  // de espera y tokens de más. Para susurrar en vivo se desactiva siempre.
  const noThinking = cfg.provider === "deepseek" ? { thinking: { type: "disabled" } } : {};
  const messages = (system: string, user: string): Message[] => [
    { role: "system", content: system },
    { role: "user", content: user },
  ];

  async function strictJson<S extends z.ZodType>(req: JsonRequest<S>): Promise<z.infer<S>> {
    const completion = await client.chat.completions.parse({
      model: modelFor(req.tier),
      messages: messages(req.system, req.user),
      response_format: zodResponseFormat(req.schema, req.name),
      ...limit(req.maxTokens),
    });
    const msg = completion.choices[0]?.message;
    if (msg?.refusal) throw new RefusalError();
    if (msg?.parsed == null) throw new Error(`Model returned unparseable output (finish_reason=${completion.choices[0]?.finish_reason})`);
    return msg.parsed as z.infer<S>;
  }

  async function looseJson<S extends z.ZodType>(req: JsonRequest<S>): Promise<z.infer<S>> {
    const schemaText = JSON.stringify(z.toJSONSchema(req.schema));
    const system = `${req.system}\n\nRespond ONLY with a JSON object (no markdown, no prose) that matches this JSON Schema:\n${schemaText}`;
    const history = messages(system, req.user);
    let jsonMode = true;

    for (let attempt = 0; attempt < 2; attempt++) {
      let text: string;
      try {
        const completion = await client.chat.completions.create({
          model: modelFor(req.tier),
          messages: history,
          ...(jsonMode ? { response_format: { type: "json_object" as const } } : {}),
          ...noThinking,
          ...limit(req.maxTokens),
        });
        const msg = completion.choices[0]?.message;
        if (msg?.refusal) throw new RefusalError();
        text = msg?.content ?? "";
      } catch (err) {
        // Algunos proveedores compatibles no aceptan response_format: se reintenta sin él.
        if (jsonMode && err instanceof OpenAI.BadRequestError) {
          jsonMode = false;
          attempt--;
          continue;
        }
        throw err;
      }

      const cleaned = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
      let problem: string;
      try {
        const result = req.schema.safeParse(JSON.parse(cleaned));
        if (result.success) return result.data;
        problem = z.prettifyError(result.error);
      } catch {
        problem = "The response was not valid JSON.";
      }
      history.push({ role: "assistant", content: text }, { role: "user", content: `Invalid response: ${problem}\nReturn the corrected JSON object only.` });
    }
    throw new Error("Model did not return JSON matching the schema after a retry");
  }

  return {
    async *streamText(req: TextRequest) {
      const stream = await client.chat.completions.create(
        { model: modelFor(req.tier), messages: messages(req.system, req.user), stream: true, ...noThinking, ...limit(req.maxTokens) },
        { signal: req.signal },
      );
      for await (const chunk of stream) {
        const choice = chunk.choices[0];
        if (choice?.delta?.refusal) throw new RefusalError();
        const piece = choice?.delta?.content;
        if (piece) yield piece;
      }
    },

    async json<S extends z.ZodType>(req: JsonRequest<S>) {
      if (!isOpenAI) return looseJson(req);
      try {
        return await strictJson(req);
      } catch (err) {
        // Modelos sin Structured Outputs (400) o una respuesta que no valida:
        // se reintenta en modo JSON con validación y corrección.
        if (err instanceof RefusalError || (err instanceof OpenAI.APIError && err.status !== 400)) throw err;
        console.warn("Structured output failed, retrying in JSON mode:", err instanceof Error ? err.message.slice(0, 200) : err);
        return looseJson(req);
      }
    },
  };
}
