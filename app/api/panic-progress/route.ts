import { z } from "zod";
import { aiErrorResponse, llmFor } from "@/lib/server/llm";
import { badRequest, parseBody } from "@/lib/server/body";
import { PROGRESS_INSTRUCTIONS } from "@/lib/prompts";

export const runtime = "nodejs";

const Body = z.object({
  steps: z.array(z.string().max(500)).min(1).max(8),
  spoken: z.string().max(8000),
});

const Result = z.object({
  current: z.number().int().min(0),
  done: z.boolean(),
});

/** Avanza el cursor de la guía Panic según lo que el estudiante ya dijo. */
export async function POST(req: Request) {
  const parsed = await parseBody(req, Body);
  if (!parsed.success) return badRequest(parsed.error);
  const { steps, spoken } = parsed.data;
  try {
    const ai = await llmFor(req);
    const result = await ai.json({
      tier: "fast",
      name: "panic_progress",
      effort: "low",
      system: PROGRESS_INSTRUCTIONS,
      user: `Steps:\n${steps.map((s, i) => `${i}. ${s}`).join("\n")}\n\nStudent said so far:\n"""${spoken}"""`,
      schema: Result,
      maxTokens: 800,
    });
    return Response.json({ current: Math.min(result.current, steps.length), done: result.done || result.current >= steps.length });
  } catch (error) {
    return aiErrorResponse(error);
  }
}
