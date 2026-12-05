"use client";

import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { QuestionRecord, SessionRecord } from "@/lib/types";

/** Persistencia de sesiones y del banco de preguntas. */
export interface Repo {
  kind: "local" | "cloud";
  saveSession(s: SessionRecord): Promise<void>;
  getSession(id: string): Promise<SessionRecord | null>;
  listSessions(): Promise<SessionRecord[]>;
  saveQuestion(q: QuestionRecord): Promise<void>;
  listQuestions(): Promise<QuestionRecord[]>;
  /** Borra la sesión y todas sus preguntas del banco. */
  deleteSession(id: string): Promise<void>;
  /** Borra una pregunta del banco (y la quita de su sesión). */
  deleteQuestion(id: string): Promise<void>;
}

/* ----------------------------- IndexedDB ----------------------------- */

interface CodeCueDB extends DBSchema {
  sessions: { key: string; value: SessionRecord; indexes: { startedAt: number } };
  questions: { key: string; value: QuestionRecord; indexes: { sessionId: string; nextReviewAt: number } };
}

let dbPromise: Promise<IDBPDatabase<CodeCueDB>> | null = null;
function db() {
  if (!dbPromise) {
    dbPromise = openDB<CodeCueDB>("codecue", 1, {
      upgrade(d) {
        const s = d.createObjectStore("sessions", { keyPath: "id" });
        s.createIndex("startedAt", "startedAt");
        const q = d.createObjectStore("questions", { keyPath: "id" });
        q.createIndex("sessionId", "sessionId");
        q.createIndex("nextReviewAt", "nextReviewAt");
      },
    });
  }
  return dbPromise;
}

export const localRepo: Repo = {
  kind: "local",
  async saveSession(s) {
    await (await db()).put("sessions", s);
  },
  async getSession(id) {
    return (await (await db()).get("sessions", id)) ?? null;
  },
  async listSessions() {
    const all = await (await db()).getAll("sessions");
    return all.sort((a, b) => b.startedAt - a.startedAt);
  },
  async saveQuestion(q) {
    await (await db()).put("questions", q);
  },
  async listQuestions() {
    const all = await (await db()).getAll("questions");
    return all.sort((a, b) => b.createdAt - a.createdAt);
  },
  async deleteSession(id) {
    const tx = (await db()).transaction(["sessions", "questions"], "readwrite");
    const qids = await tx.objectStore("questions").index("sessionId").getAllKeys(id);
    await Promise.all([...qids.map((k) => tx.objectStore("questions").delete(k)), tx.objectStore("sessions").delete(id), tx.done]);
  },
  async deleteQuestion(id) {
    const tx = (await db()).transaction(["sessions", "questions"], "readwrite");
    const q = await tx.objectStore("questions").get(id);
    if (q) {
      const s = await tx.objectStore("sessions").get(q.sessionId);
      if (s) await tx.objectStore("sessions").put({ ...s, questionIds: s.questionIds.filter((x) => x !== id) });
      await tx.objectStore("questions").delete(id);
    }
    await tx.done;
  },
};

/* ------------------------- Nube (Neon vía API) ------------------------ */

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
    credentials: "same-origin",
  });
  if (res.status === 404) return null as T;
  if (!res.ok) {
    const { error } = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(error ?? `${path} failed (${res.status})`);
  }
  return (await res.json()) as T;
}

const cloudRepo: Repo = {
  kind: "cloud",
  async saveSession(s) {
    await api("/api/data/sessions", { method: "PUT", body: JSON.stringify(s) });
  },
  getSession(id) {
    return api<SessionRecord | null>(`/api/data/sessions/${encodeURIComponent(id)}`);
  },
  listSessions() {
    return api<SessionRecord[]>("/api/data/sessions");
  },
  async saveQuestion(q) {
    await api("/api/data/questions", { method: "PUT", body: JSON.stringify(q) });
  },
  listQuestions() {
    return api<QuestionRecord[]>("/api/data/questions");
  },
  async deleteSession(id) {
    await api(`/api/data/sessions/${encodeURIComponent(id)}`, { method: "DELETE" });
  },
  async deleteQuestion(id) {
    await api(`/api/data/questions/${encodeURIComponent(id)}`, { method: "DELETE" });
  },
};

/* --------------------------- Selección -------------------------------- */

let signedIn = false;
export function setSignedIn(v: boolean) {
  signedIn = v;
}

/** Nube (Neon) si hay sesión iniciada; si no, IndexedDB del dispositivo. */
export function repo(): Repo {
  return signedIn ? cloudRepo : localRepo;
}

/** Al iniciar sesión, sube lo guardado en este dispositivo a la cuenta. */
export async function migrateLocalToCloud(): Promise<number> {
  const sessions = await localRepo.listSessions();
  const questions = await localRepo.listQuestions();
  if (!sessions.length && !questions.length) return 0;
  await api("/api/data/import", { method: "POST", body: JSON.stringify({ sessions, questions }) });
  const d = await db();
  await d.clear("questions");
  await d.clear("sessions");
  return sessions.length;
}
