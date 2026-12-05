import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { HELP_LEVELS, LANGS, SENIORITIES, SetupSchema } from "@/lib/types";
import { db, schema } from "./db";
import { currentUser } from "./auth";

/* Validación de lo que manda el navegador. */

const TurnSchema = z.object({
  id: z.string().max(64),
  speaker: z.enum(["interviewer", "me"]),
  text: z.string().max(20000),
  tStart: z.number(),
  tEnd: z.number(),
  dgSpeaker: z.number().optional(),
});

export const SessionInput = z.object({
  id: z.string().min(1).max(64),
  startedAt: z.number(),
  endedAt: z.number().nullable(),
  setup: SetupSchema,
  turns: z.array(TurnSchema).max(2000),
  questionIds: z.array(z.string().max(64)).max(500),
  summary: z
    .object({
      overall: z.string(),
      strengths: z.array(z.string()),
      weakTopics: z.array(z.string()),
      studyPlan: z.array(z.string()),
    })
    .nullable(),
});

export const QuestionInput = z.object({
  id: z.string().min(1).max(64),
  sessionId: z.string().min(1).max(64),
  createdAt: z.number(),
  text: z.string().max(4000),
  topic: z.string().max(200),
  suggestion: z.object({ headline: z.string(), points: z.array(z.string()), opener: z.string() }).nullable(),
  studentAnswer: z.string().max(20000),
  score: z.number().int().min(0).max(100).nullable(),
  verdict: z.string().max(2000),
  errors: z.array(z.string().max(2000)).max(20),
  correction: z.string().max(4000),
  idealAnswer: z.string().max(8000),
  helpLevel: z.enum(HELP_LEVELS),
  panicUsed: z.boolean(),
  nextReviewAt: z.number(),
  intervalDays: z.number(),
  role: z.string().max(200),
  seniority: z.enum(SENIORITIES),
  lang: z.enum(LANGS),
  aiModel: z.object({ provider: z.string().max(40), model: z.string().max(120) }).nullable().optional(),
});

export type SessionInputT = z.infer<typeof SessionInput>;
export type QuestionInputT = z.infer<typeof QuestionInput>;

export async function requireUser() {
  const user = await currentUser();
  if (!user) throw new HttpError(401, "Not signed in");
  return user;
}

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export function handle(error: unknown): Response {
  if (error instanceof HttpError) return Response.json({ error: error.message }, { status: error.status });
  console.error(error);
  return Response.json({ error: "Database error" }, { status: 500 });
}

/* Escrituras: cada fila queda siempre atada al usuario que la envía. */

export async function upsertSession(userId: string, s: SessionInputT) {
  const values = { ...s, userId };
  const existing = await db.query.practiceSession.findFirst({
    where: eq(schema.practiceSession.id, s.id),
    columns: { userId: true },
  });
  if (existing && existing.userId !== userId) throw new HttpError(403, "Forbidden");
  await db
    .insert(schema.practiceSession)
    .values(values)
    .onConflictDoUpdate({
      target: schema.practiceSession.id,
      set: { endedAt: s.endedAt, setup: s.setup, turns: s.turns, questionIds: s.questionIds, summary: s.summary },
    });
}

export async function upsertQuestion(userId: string, q: QuestionInputT) {
  const owner = await db.query.practiceSession.findFirst({
    where: eq(schema.practiceSession.id, q.sessionId),
    columns: { userId: true },
  });
  if (!owner) throw new HttpError(409, "Session must be saved before its questions");
  if (owner.userId !== userId) throw new HttpError(403, "Forbidden");
  const existing = await db.query.question.findFirst({ where: eq(schema.question.id, q.id), columns: { userId: true } });
  if (existing && existing.userId !== userId) throw new HttpError(403, "Forbidden");

  const row = {
    topic: q.topic,
    helpLevel: q.helpLevel,
    score: q.score,
    nextReviewAt: q.nextReviewAt,
    data: q,
  };
  await db
    .insert(schema.question)
    .values({ id: q.id, userId, sessionId: q.sessionId, createdAt: q.createdAt, ...row })
    .onConflictDoUpdate({ target: schema.question.id, set: row });
}

export async function ownedSessionIds(userId: string, ids: string[]) {
  if (ids.length === 0) return new Set<string>();
  const rows = await db
    .select({ id: schema.practiceSession.id })
    .from(schema.practiceSession)
    .where(and(eq(schema.practiceSession.userId, userId), inArray(schema.practiceSession.id, ids)));
  return new Set(rows.map((r) => r.id));
}

/** Fila de practice_session → SessionRecord (sin exponer user_id). */
export function toSessionRecord(row: typeof schema.practiceSession.$inferSelect) {
  return {
    id: row.id,
    startedAt: row.startedAt,
    endedAt: row.endedAt,
    setup: row.setup,
    turns: row.turns,
    questionIds: row.questionIds,
    summary: row.summary ?? null,
  };
}
