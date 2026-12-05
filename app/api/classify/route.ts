import { z } from "zod";
import { aiErrorResponse, llmFor } from "@/lib/server/llm";
import { badRequest, parseBody } from "@/lib/server/body";
import { CLASSIFY_INSTRUCTIONS } from "@/lib/prompts";

export const runtime = "nodejs";

const Body = z.object({ text: z.string().min(1).max(4000) });

const Result = z.object({
  kind: z.enum(["question", "answer", "other"]),
  complete: z.boolean(),
});

/** ¿El fragmento es una pregunta del entrevistador, una respuesta o ruido? */
export async function POST(req: Request) {
  const parsed = await parseBody(req, Body);
  if (!parsed.success) return badRequest(parsed.error);
  try {
    const ai = await llmFor(req);
    const result = await ai.json({
      tier: "fast",
      name: "classify",
      effort: "low",
      system: CLASSIFY_INSTRUCTIONS,
      user: `Utterance:\n"""${parsed.data.text}"""`,
      schema: Result,
      maxTokens: 1000,
    });
    return Response.json(result);
  } catch (error) {
    return aiErrorResponse(error);
  }
}
