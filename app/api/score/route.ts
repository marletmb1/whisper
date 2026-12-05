import { z } from "zod";
import { aiErrorResponse, llmFor } from "@/lib/server/llm";
import { badRequest, parseBody, SetupSchema } from "@/lib/server/body";
import { COACH_BASE, contextBlock, SCORE_INSTRUCTIONS } from "@/lib/prompts";
import { HELP_LEVELS, ScoreResultSchema } from "@/lib/types";

export const runtime = "nodejs";

const Body = z.object({
  setup: SetupSchema,
  question: z.string().min(1).max(4000),
  answer: z.string().max(12000),
  suggestion: z.string().max(4000).default(""),
  signals: z.object({
    panicUsed: z.boolean(),
    startedBeforeSuggestion: z.boolean(),
    lexicalOverlap: z.number().min(0).max(1),
    heuristicHelpLevel: z.enum(HELP_LEVELS),
  }),
});

/** Evalúa lo que el estudiante dijo, lo corrige y estima cuánta ayuda necesitó. */
export async function POST(req: Request) {
  const parsed = await parseBody(req, Body);
  if (!parsed.success) return badRequest(parsed.error);
  const { setup, question, answer, suggestion, signals } = parsed.data;
  try {
    const ai = await llmFor(req);
    const result = await ai.json({
      tier: "smart",
      name: "score",
      system: `${COACH_BASE}\n\n${contextBlock(setup)}`,
      user: `${SCORE_INSTRUCTIONS}

Question:
"""${question}"""

Coach suggestion shown to the student (may be empty):
"""${suggestion || "(none shown)"}"""

Student's spoken answer (speech-to-text, may have transcription errors):
"""${answer || "(the student said nothing)"}"""

Signals: ${JSON.stringify(signals)}`,
      schema: ScoreResultSchema,
      effort: "medium",
      maxTokens: 6000,
    });
    // Panic siempre implica "guided", sin importar lo que diga el modelo.
    if (signals.panicUsed) result.helpLevel = "guided";
    return Response.json(result, { headers: ai.headers("smart") });
  } catch (error) {
    return aiErrorResponse(error);
  }
}
