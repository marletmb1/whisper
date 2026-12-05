import { eq } from "drizzle-orm";
import { db, schema } from "@/lib/server/db";
import { handle, requireUser } from "@/lib/server/records";
import { SetupSchema } from "@/lib/types";

export const runtime = "nodejs";

export async function GET() {
  try {
    const user = await requireUser();
    const row = await db.query.profile.findFirst({ where: eq(schema.profile.userId, user.id) });
    return Response.json(row?.setup ?? null);
  } catch (e) {
    return handle(e);
  }
}

export async function PUT(req: Request) {
  try {
    const user = await requireUser();
    const parsed = SetupSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return Response.json({ error: "Invalid setup" }, { status: 400 });
    await db
      .insert(schema.profile)
      .values({ userId: user.id, setup: parsed.data })
      .onConflictDoUpdate({ target: schema.profile.userId, set: { setup: parsed.data, updatedAt: new Date() } });
    return Response.json({ ok: true });
  } catch (e) {
    return handle(e);
  }
}
