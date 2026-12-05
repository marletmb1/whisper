import { z } from "zod";
import { aiErrorResponse, llmFor } from "@/lib/server/llm";
import { badRequest, formatTranscript, parseBody, recentTranscript, SetupSchema } from "@/lib/server/body";
import { COACH_BASE, contextBlock, PANIC_INSTRUCTIONS } from "@/lib/prompts";

export const runtime = "nodejs";

const Body = z.object({
  setup: SetupSchema,
  question: z.string().min(1).max(4000),
  transcript: recentTranscript,
  saidSoFar: z.string().max(8000).default(""),
});

const Result = z.object({
  steps: z.array(z.object({ cue: z.string(), say: z.string() })).min(3).max(6),
});

/** Guía paso a paso para cuando el estudiante se bloquea. */
export async function POST(req: Request) {
  const parsed = await parseBody(req, Body);
  if (!parsed.success) return badRequest(parsed.error);
  const { setup, question, transcript, saidSoFar } = parsed.data;
  try {
    const ai = await llmFor(req);
    const result = await ai.json({
      tier: "smart",
      name: "panic_guide",
      effort: "low",
      system: `${COACH_BASE}\n\n${contextBlock(setup)}`,
      user: `${PANIC_INSTRUCTIONS}

Recent conversation:
${formatTranscript(transcript)}

Question:
"""${question}"""

What the student already said for this question (continue from there, do not repeat it):
"""${saidSoFar || "(nothing yet)"}"""`,
      schema: Result,
      maxTokens: 3000,
    });
    return Response.json(result, { headers: ai.headers("smart") });
  } catch (error) {
    return aiErrorResponse(error);
  }
}
