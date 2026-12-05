import "server-only";
import { z } from "zod";
import { SetupSchema } from "@/lib/types";

export const TranscriptLine = z.object({
  speaker: z.enum(["interviewer", "me"]),
  text: z.string().max(4000),
});

export const recentTranscript = z.array(TranscriptLine).max(40).default([]);

export function formatTranscript(lines: z.infer<typeof TranscriptLine>[]): string {
  if (lines.length === 0) return "(no prior conversation)";
  return lines.map((l) => `${l.speaker === "interviewer" ? "INTERVIEWER" : "STUDENT"}: ${l.text}`).join("\n");
}

export async function parseBody<S extends z.ZodType>(req: Request, schema: S) {
  const json = await req.json().catch(() => null);
  return schema.safeParse(json);
}

export function badRequest(error: z.ZodError) {
  return Response.json({ error: "Invalid request", issues: error.issues }, { status: 400 });
}

export { SetupSchema };
