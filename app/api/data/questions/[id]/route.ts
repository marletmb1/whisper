import { and, eq } from "drizzle-orm";
import { db, schema } from "@/lib/server/db";
import { handle, requireUser } from "@/lib/server/records";

export const runtime = "nodejs";

/** Borra una pregunta del banco del usuario y la quita de la lista de su sesión. */
export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await ctx.params;
    const ownedBy = and(eq(schema.question.id, id), eq(schema.question.userId, user.id));
    const deleted = await db.transaction(async (tx) => {
      const rows = await tx.delete(schema.question).where(ownedBy).returning({ sessionId: schema.question.sessionId });
      const sessionId = rows[0]?.sessionId;
      if (sessionId) {
        const s = await tx.query.practiceSession.findFirst({
          where: and(eq(schema.practiceSession.id, sessionId), eq(schema.practiceSession.userId, user.id)),
          columns: { questionIds: true },
        });
        if (s) {
          await tx
            .update(schema.practiceSession)
            .set({ questionIds: s.questionIds.filter((q) => q !== id) })
            .where(eq(schema.practiceSession.id, sessionId));
        }
      }
      return rows.length;
    });
    if (deleted === 0) return Response.json({ error: "Not found" }, { status: 404 });
    return Response.json({ ok: true });
  } catch (e) {
    return handle(e);
  }
}
