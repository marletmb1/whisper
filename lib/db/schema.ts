import { bigint, boolean, index, integer, jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import type { DebriefSummary, QuestionRecord, Setup, Turn } from "@/lib/types";

/* ------------------------------------------------------------------ */
/* Tablas de Better Auth (esquema base: user, session, account,        */
/* verification).                                                      */
/* ------------------------------------------------------------------ */

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: timestamp("expires_at").notNull(),
    token: text("token").notNull().unique(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (t) => [index("session_user_id_idx").on(t.userId)],
);

export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at"),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at"),
    scope: text("scope"),
    password: text("password"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [index("account_user_id_idx").on(t.userId)],
);

export const verification = pgTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [index("verification_identifier_idx").on(t.identifier)],
);

/* ------------------------------------------------------------------ */
/* Datos de la app                                                     */
/* ------------------------------------------------------------------ */

/** Ajustes de Setup por usuario (para que te sigan entre dispositivos). */
export const profile = pgTable("profile", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  setup: jsonb("setup").$type<Setup>().notNull(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

/** Una entrevista de práctica. */
export const practiceSession = pgTable(
  "practice_session",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    startedAt: bigint("started_at", { mode: "number" }).notNull(),
    endedAt: bigint("ended_at", { mode: "number" }),
    setup: jsonb("setup").$type<Setup>().notNull(),
    turns: jsonb("turns").$type<Turn[]>().notNull().default([]),
    questionIds: jsonb("question_ids").$type<string[]>().notNull().default([]),
    summary: jsonb("summary").$type<DebriefSummary | null>(),
  },
  (t) => [index("practice_session_user_started_idx").on(t.userId, t.startedAt)],
);

/** El banco de preguntas. */
export const question = pgTable(
  "question",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    sessionId: text("session_id")
      .notNull()
      .references(() => practiceSession.id, { onDelete: "cascade" }),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
    topic: text("topic").notNull().default(""),
    helpLevel: text("help_level").notNull(),
    score: integer("score"),
    nextReviewAt: bigint("next_review_at", { mode: "number" }).notNull(),
    data: jsonb("data").$type<QuestionRecord>().notNull(),
  },
  (t) => [
    index("question_user_review_idx").on(t.userId, t.nextReviewAt),
    index("question_session_idx").on(t.sessionId),
  ],
);
