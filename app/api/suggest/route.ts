import { z } from "zod";
import { aiErrorResponse, aiModelHeaders, llm, RefusalError } from "@/lib/server/llm";
import { badRequest, formatTranscript, parseBody, recentTranscript, SetupSchema } from "@/lib/server/body";
import { COACH_BASE, contextBlock, SUGGEST_FORMAT } from "@/lib/prompts";

export const runtime = "nodejs";

const Body = z.object({
  setup: SetupSchema,
  question: z.string().min(1).max(4000),
  transcript: recentTranscript,
});

/** Respuesta sugerida en streaming (texto plano en formato HEADLINE / - / OPENER). */
export async function POST(req: Request) {
  const parsed = await parseBody(req, Body);
  if (!parsed.success) return badRequest(parsed.error);
  const { setup, question, transcript } = parsed.data;

  try {
    const ai = llm(); // falla aquí (503) si la configuración AI_* es inválida
    const abort = new AbortController();
    const pieces = ai.streamText({
      tier: "smart",
      maxTokens: 2000,
      effort: "low",
      signal: abort.signal,
      system: `${COACH_BASE}\n\n${contextBlock(setup)}`,
      user: `Recent conversation:\n${formatTranscript(transcript)}\n\nInterviewer's question:\n"""${question}"""\n\n${SUGGEST_FORMAT}`,
    });

    const encoder = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
      async start(controller) {
        try {
          for await (const piece of pieces) controller.enqueue(encoder.encode(piece));
          controller.close();
        } catch (err) {
          // El cliente reconoce este marcador y muestra "Could not generate a suggestion".
          if (err instanceof RefusalError) {
            controller.enqueue(encoder.encode("\n[[refusal]]"));
            controller.close();
          } else {
            console.error(err);
            controller.error(err);
          }
        }
      },
      cancel() {
        abort.abort();
      },
    });

    return new Response(body, {
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", ...aiModelHeaders("smart") },
    });
  } catch (error) {
    return aiErrorResponse(error);
  }
}
