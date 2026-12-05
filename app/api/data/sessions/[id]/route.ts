import { and, eq } from "drizzle-orm";
import { db, schema } from "@/lib/server/db";
import { handle, requireUser, toSessionRecord } from "@/lib/server/records";

export const runtime = "nodejs";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await ctx.params;
    const row = await db.query.practiceSession.findFirst({
      where: and(eq(schema.practiceSession.id, id), eq(schema.practiceSession.userId, user.id)),
    });
    if (!row) return Response.json(null, { status: 404 });
    return Response.json(toSessionRecord(row));
  } catch (e) {
    return handle(e);
  }
}

/** Borra la sesión del usuario; sus preguntas se borran en cascada (FK). */
export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await ctx.params;
    const deleted = await db
      .delete(schema.practiceSession)
      .where(and(eq(schema.practiceSession.id, id), eq(schema.practiceSession.userId, user.id)))
      .returning({ id: schema.practiceSession.id });
    if (deleted.length === 0) return Response.json({ error: "Not found" }, { status: 404 });
    return Response.json({ ok: true });
  } catch (e) {
    return handle(e);
  }
}
