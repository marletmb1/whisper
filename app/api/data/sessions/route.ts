import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/lib/server/db";
import { handle, requireUser, SessionInput, toSessionRecord, upsertSession } from "@/lib/server/records";

export const runtime = "nodejs";

export async function GET() {
  try {
    const user = await requireUser();
    const rows = await db
      .select()
      .from(schema.practiceSession)
      .where(eq(schema.practiceSession.userId, user.id))
      .orderBy(desc(schema.practiceSession.startedAt))
      .limit(200);
    return Response.json(rows.map(toSessionRecord));
  } catch (e) {
    return handle(e);
  }
}

export async function PUT(req: Request) {
  try {
    const user = await requireUser();
    const parsed = SessionInput.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return Response.json({ error: "Invalid session", issues: parsed.error.issues }, { status: 400 });
    await upsertSession(user.id, parsed.data);
    return Response.json({ ok: true });
  } catch (e) {
    return handle(e);
  }
}
