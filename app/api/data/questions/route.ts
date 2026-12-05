import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/lib/server/db";
import { handle, QuestionInput, requireUser, upsertQuestion } from "@/lib/server/records";

export const runtime = "nodejs";

export async function GET() {
  try {
    const user = await requireUser();
    const rows = await db
      .select({ data: schema.question.data })
      .from(schema.question)
      .where(eq(schema.question.userId, user.id))
      .orderBy(desc(schema.question.createdAt))
      .limit(2000);
    return Response.json(rows.map((r) => r.data));
  } catch (e) {
    return handle(e);
  }
}

export async function PUT(req: Request) {
  try {
    const user = await requireUser();
    const parsed = QuestionInput.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return Response.json({ error: "Invalid question", issues: parsed.error.issues }, { status: 400 });
    await upsertQuestion(user.id, parsed.data);
    return Response.json({ ok: true });
  } catch (e) {
    return handle(e);
  }
}
