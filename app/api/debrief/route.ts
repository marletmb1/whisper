import { z } from "zod";
import { aiErrorResponse, llmFor } from "@/lib/server/llm";
import { badRequest, parseBody, SetupSchema } from "@/lib/server/body";
import { COACH_BASE, contextBlock, DEBRIEF_INSTRUCTIONS } from "@/lib/prompts";

export const runtime = "nodejs";

const Body = z.object({
  setup: SetupSchema,
  questions: z
    .array(
      z.object({
        text: z.string(),
        topic: z.string(),
        score: z.number().nullable(),
        helpLevel: z.string(),
        errors: z.array(z.string()),
        studentAnswer: z.string(),
      }),
    )
    .min(1)
    .max(60),
});

const Result = z.object({
  overall: z.string(),
  strengths: z.array(z.string()),
  weakTopics: z.array(z.string()),
  studyPlan: z.array(z.string()),
});

export async function POST(req: Request) {
  const parsed = await parseBody(req, Body);
  if (!parsed.success) return badRequest(parsed.error);
  const { setup, questions } = parsed.data;
  try {
    const ai = await llmFor(req);
    const result = await ai.json({
      tier: "smart",
      name: "debrief",
      system: `${COACH_BASE}\n\n${contextBlock(setup)}`,
      user: `${DEBRIEF_INSTRUCTIONS}\n\nScored questions (JSON):\n${JSON.stringify(questions, null, 1)}`,
      schema: Result,
      effort: "medium",
      maxTokens: 6000,
    });
    return Response.json(result);
  } catch (error) {
    return aiErrorResponse(error);
  }
}
