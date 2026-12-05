import { z } from "zod";
import { handle, QuestionInput, requireUser, SessionInput, upsertQuestion, upsertSession } from "@/lib/server/records";

export const runtime = "nodejs";

const Body = z.object({
  sessions: z.array(SessionInput).max(500),
  questions: z.array(QuestionInput).max(5000),
});

/** Sube lo guardado en el dispositivo (IndexedDB) a la cuenta tras iniciar sesión. */
export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return Response.json({ error: "Invalid import", issues: parsed.error.issues }, { status: 400 });
    const { sessions, questions } = parsed.data;
    for (const s of sessions) await upsertSession(user.id, s);
    let skipped = 0;
    for (const q of questions) {
      try {
        await upsertQuestion(user.id, q);
      } catch {
        skipped++; // pregunta huérfana (su sesión no estaba en el dispositivo)
      }
    }
    return Response.json({ sessions: sessions.length, questions: questions.length - skipped, skipped });
  } catch (e) {
    return handle(e);
  }
}
