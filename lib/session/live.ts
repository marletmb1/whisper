"use client";

import { create } from "zustand";
import { DeepgramStream, type SttSegment } from "@/lib/audio/deepgram";
import { repo } from "@/lib/store/repo";
import { usePrefs } from "@/lib/store/prefs";
import type { AiModel, QuestionRecord, ScoreResult, SessionRecord, Speaker, Turn } from "@/lib/types";
import {
  assignSpeaker,
  dueAt,
  heuristicHelpLevel,
  initialInterval,
  lexicalOverlap,
  looksLikeQuestion,
  parseSuggestion,
  resolveSpeaker,
  suggestionToText,
  type SpeakerMap,
} from "./logic";

/* ------------------------------------------------------------------ */
/* Estado                                                              */
/* ------------------------------------------------------------------ */

export type MicStatus = "off" | "connecting" | "on" | "error";
export type RoleMode = "auto" | Speaker;

export interface PanicState {
  status: "loading" | "ready" | "error";
  steps: { cue: string; say: string }[];
  current: number;
  done: boolean;
}

export interface CurrentQuestion {
  id: string;
  text: string;
  askedAt: number;
  suggestionRaw: string;
  suggestionStatus: "idle" | "streaming" | "done" | "error";
  suggestionShownAt: number | null;
  answerText: string;
  answerStartedAt: number | null;
  panic: PanicState | null;
  panicUsed: boolean;
  scoring: "idle" | "pending" | "done" | "error";
  result: ScoreResult | null;
  finalized: boolean;
  /** Proveedor y modelo que respondieron (cabeceras X-AI-*). */
  aiModel: AiModel | null;
}

function modelFrom(res: Response): AiModel | null {
  const provider = res.headers.get("X-AI-Provider");
  const model = res.headers.get("X-AI-Model");
  return provider && model ? { provider, model } : null;
}

export interface LiveAlert {
  id: string;
  questionText: string;
  verdict: string;
  correction: string;
  errors: string[];
}

interface LiveState {
  session: SessionRecord | null;
  mic: MicStatus;
  micError: string | null;
  roleMode: RoleMode;
  speakerMap: SpeakerMap;
  turns: Turn[];
  interim: { text: string; speaker: Speaker | null } | null;
  current: CurrentQuestion | null;
  history: QuestionRecord[];
  alert: LiveAlert | null;
}

const initial: LiveState = {
  session: null,
  mic: "off",
  micError: null,
  roleMode: "auto",
  speakerMap: {},
  turns: [],
  interim: null,
  current: null,
  history: [],
  alert: null,
};

export const useLive = create<LiveState>(() => initial);

const get = useLive.getState;
const set = useLive.setState;

const uid = () => crypto.randomUUID();
const now = () => Date.now();
const rel = () => now() - (get().session?.startedAt ?? now());

function patchCurrent(p: Partial<CurrentQuestion> | ((c: CurrentQuestion) => Partial<CurrentQuestion>)) {
  const cur = get().current;
  if (!cur) return;
  set({ current: { ...cur, ...(typeof p === "function" ? p(cur) : p) } });
}

/* ------------------------------------------------------------------ */
/* Sesión                                                              */
/* ------------------------------------------------------------------ */

function ensureSession(): SessionRecord {
  const existing = get().session;
  if (existing) return existing;
  const session: SessionRecord = {
    id: uid(),
    startedAt: now(),
    endedAt: null,
    setup: usePrefs.getState().setup,
    turns: [],
    questionIds: [],
    summary: null,
  };
  set({ session });
  return session;
}

async function persistSession() {
  const { session, turns, history } = get();
  if (!session) return;
  const record: SessionRecord = { ...session, turns, questionIds: history.map((q) => q.id) };
  set({ session: record });
  try {
    await repo().saveSession(record);
  } catch (e) {
    console.error("saveSession failed", e);
  }
}

/** Reinicia la vista Live para una nueva entrevista. */
export function resetLive() {
  stopMic();
  clearTimers();
  set({ ...initial });
}

/* ------------------------------------------------------------------ */
/* Micrófono                                                           */
/* ------------------------------------------------------------------ */

let stt: DeepgramStream | null = null;

export async function startMic() {
  if (stt) return;
  ensureSession();
  set({ mic: "connecting", micError: null });
  stt = new DeepgramStream({
    onStatus: (status, detail) => {
      if (status === "open") set({ mic: "on" });
      if (status === "closed") set({ mic: "off" });
      if (status === "error") {
        stt = null;
        set({ mic: "error", micError: detail ?? "error" });
      }
    },
    onInterim: (text, dg) => {
      const speaker = resolveSpeaker(dg, get().speakerMap, manualRole());
      set({ interim: { text, speaker } });
    },
    onFinal: (segments) => {
      set({ interim: null });
      for (const seg of segments) handleSegment(seg);
    },
    onUtteranceEnd: () => void handleUtteranceEnd(),
    onSpeechStarted: () => {
      if (answerTimer) clearTimeout(answerTimer);
    },
  });
  try {
    await stt.start();
  } catch (e) {
    stt?.stop();
    stt = null;
    const msg = e instanceof Error ? e.message : String(e);
    set({ mic: "error", micError: /denied|NotAllowed/i.test(msg) ? "denied" : msg });
  }
}

export function stopMic() {
  stt?.stop();
  stt = null;
  set({ mic: "off", interim: null });
}

/* ------------------------------------------------------------------ */
/* Quién habla                                                         */
/* ------------------------------------------------------------------ */

function manualRole(): Speaker | null {
  const m = get().roleMode;
  return m === "auto" ? null : m;
}

export function setRoleMode(mode: RoleMode) {
  set({ roleMode: mode });
}

/** Texto del entrevistador acumulado hasta que termina el enunciado. */
let pending: { text: string; turnIds: string[]; dg: number | undefined; guessed: boolean } | null = null;

function handleSegment(seg: SttSegment) {
  const text = seg.text.trim();
  if (!text) return;
  const { speakerMap } = get();
  let speaker = resolveSpeaker(seg.speaker, speakerMap, manualRole());
  let guessed = false;

  if (manualRole() && seg.speaker !== undefined) {
    // El usuario indicó quién habla: aprendemos esa voz.
    set({ speakerMap: assignSpeaker(speakerMap, seg.speaker, manualRole()!) });
  }

  if (!speaker) {
    guessed = true;
    const cur = get().current;
    speaker = looksLikeQuestion(text) || !cur || cur.finalized ? "interviewer" : "me";
    if (seg.speaker !== undefined) set({ speakerMap: assignSpeaker(get().speakerMap, seg.speaker, speaker) });
  }

  const turnId = appendTurn(speaker, text, seg.speaker);

  if (speaker === "interviewer") {
    if (answerTimer) clearTimeout(answerTimer);
    pending = pending
      ? { ...pending, text: `${pending.text} ${text}`, turnIds: [...pending.turnIds, turnId], guessed: pending.guessed || guessed }
      : { text, turnIds: [turnId], dg: seg.speaker, guessed };
  } else {
    onStudentSpeech(text);
  }
}

function appendTurn(speaker: Speaker, text: string, dg: number | undefined): string {
  const turns = get().turns;
  const last = turns.at(-1);
  const t = rel();
  if (last && last.speaker === speaker && t - last.tEnd < 2500) {
    const merged = { ...last, text: `${last.text} ${text}`, tEnd: t };
    set({ turns: [...turns.slice(0, -1), merged] });
    return last.id;
  }
  const turn: Turn = { id: uid(), speaker, text, tStart: t, tEnd: t, dgSpeaker: dg };
  set({ turns: [...turns, turn] });
  return turn.id;
}

/** Corrige a mano el rol de un turno ya transcrito. */
export function relabelTurn(turnId: string, speaker: Speaker) {
  const turns = get().turns.map((t) => (t.id === turnId ? { ...t, speaker } : t));
  const turn = turns.find((t) => t.id === turnId);
  set({ turns });
  if (turn?.dgSpeaker !== undefined) set({ speakerMap: assignSpeaker(get().speakerMap, turn.dgSpeaker, speaker) });
  if (turn && speaker === "interviewer") void newQuestion(turn.text);
}

async function handleUtteranceEnd() {
  const p = pending;
  if (!p) {
    scheduleAnswerEnd();
    return;
  }
  pending = null;

  type Kind = "question" | "answer" | "other";
  let kind = (looksLikeQuestion(p.text) ? "question" : "other") as Kind;
  let complete = true;
  try {
    const res = await fetch("/api/classify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: p.text }),
    });
    if (res.ok) ({ kind, complete } = (await res.json()) as { kind: Kind; complete: boolean });
  } catch {
    /* usamos la heurística */
  }

  if (kind === "answer" && p.guessed && get().roleMode === "auto") {
    // Era el estudiante, no el entrevistador: corregimos el mapa de voces.
    const turns = get().turns.map((t) => (p.turnIds.includes(t.id) ? { ...t, speaker: "me" as const } : t));
    set({ turns });
    if (p.dg !== undefined) set({ speakerMap: assignSpeaker(get().speakerMap, p.dg, "me") });
    onStudentSpeech(p.text);
    scheduleAnswerEnd();
    return;
  }

  if (kind === "question") {
    if (!complete) {
      // El entrevistador sigue hablando: esperamos al siguiente fin de enunciado.
      pending = p;
      return;
    }
    await newQuestion(p.text);
  }
}

/* ------------------------------------------------------------------ */
/* Preguntas, sugerencia, respuesta                                    */
/* ------------------------------------------------------------------ */

let suggestAbort: AbortController | null = null;

/** El entrevistador hizo una pregunta (por voz o escrita a mano). */
export async function newQuestion(text: string, opts: { forceSuggest?: boolean } = {}) {
  ensureSession();
  const cur = get().current;
  if (cur && !cur.finalized) void finalizeAnswer();

  const q: CurrentQuestion = {
    id: uid(),
    text: text.trim(),
    askedAt: rel(),
    suggestionRaw: "",
    suggestionStatus: "idle",
    suggestionShownAt: null,
    answerText: "",
    answerStartedAt: null,
    panic: null,
    panicUsed: false,
    scoring: "idle",
    result: null,
    finalized: false,
    aiModel: null,
  };
  set({ current: q, alert: null });

  if (opts.forceSuggest || usePrefs.getState().setup.autoSuggest) await requestSuggestion();
}

function recentTranscript() {
  return get()
    .turns.slice(-12)
    .map((t) => ({ speaker: t.speaker, text: t.text.slice(0, 1500) }));
}

export async function requestSuggestion() {
  const cur = get().current;
  if (!cur) return;
  suggestAbort?.abort();
  const abort = new AbortController();
  suggestAbort = abort;
  const qid = cur.id;
  patchCurrent({ suggestionStatus: "streaming", suggestionRaw: "" });

  try {
    const res = await fetch("/api/suggest", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ setup: usePrefs.getState().setup, question: cur.text, transcript: recentTranscript() }),
      signal: abort.signal,
    });
    if (!res.ok || !res.body) throw new Error(await res.text());
    const aiModel = modelFrom(res);
    if (aiModel && get().current?.id === qid) patchCurrent({ aiModel });
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      const chunk = decoder.decode(value, { stream: true });
      if (get().current?.id !== qid) return;
      patchCurrent((c) => ({
        suggestionRaw: c.suggestionRaw + chunk,
        suggestionShownAt: c.suggestionShownAt ?? rel(),
      }));
    }
    if (get().current?.id === qid) patchCurrent({ suggestionStatus: "done" });
  } catch (e) {
    if ((e as Error).name === "AbortError") return;
    console.error(e);
    if (get().current?.id === qid) patchCurrent({ suggestionStatus: "error" });
  }
}

let answerTimer: ReturnType<typeof setTimeout> | null = null;
let progressTimer: ReturnType<typeof setTimeout> | null = null;

function clearTimers() {
  if (answerTimer) clearTimeout(answerTimer);
  if (progressTimer) clearTimeout(progressTimer);
  answerTimer = progressTimer = null;
  pending = null;
}

function onStudentSpeech(text: string) {
  const cur = get().current;
  if (!cur || cur.finalized) return;
  patchCurrent((c) => ({
    answerText: c.answerText ? `${c.answerText} ${text}` : text,
    answerStartedAt: c.answerStartedAt ?? rel(),
  }));
  if (answerTimer) clearTimeout(answerTimer);
  if (cur.panic?.status === "ready" && !cur.panic.done) scheduleProgress();
}

/** Si el estudiante deja de hablar unos segundos, damos la respuesta por terminada. */
function scheduleAnswerEnd() {
  const cur = get().current;
  if (!cur || cur.finalized || !cur.answerText) return;
  if (answerTimer) clearTimeout(answerTimer);
  // Con Panic activo esperamos más: está leyendo y pensando.
  const wait = cur.panic && !cur.panic.done ? 9000 : 4500;
  answerTimer = setTimeout(() => void finalizeAnswer(), wait);
}

/* ------------------------------------------------------------------ */
/* Panic                                                               */
/* ------------------------------------------------------------------ */

export async function panic() {
  const cur = get().current;
  if (!cur || cur.finalized) return false;
  if (answerTimer) clearTimeout(answerTimer);
  const qid = cur.id;
  patchCurrent({ panicUsed: true, panic: { status: "loading", steps: [], current: 0, done: false } });
  try {
    const res = await fetch("/api/panic", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        setup: usePrefs.getState().setup,
        question: cur.text,
        transcript: recentTranscript(),
        saidSoFar: cur.answerText,
      }),
    });
    if (!res.ok) throw new Error(await res.text());
    const { steps } = (await res.json()) as { steps: PanicState["steps"] };
    if (get().current?.id !== qid) return true;
    patchCurrent((c) => ({ panic: { status: "ready", steps, current: 0, done: false }, aiModel: modelFrom(res) ?? c.aiModel }));
  } catch (e) {
    console.error(e);
    if (get().current?.id === qid) patchCurrent({ panic: { status: "error", steps: [], current: 0, done: false } });
  }
  return true;
}

function scheduleProgress() {
  if (progressTimer) return;
  progressTimer = setTimeout(async () => {
    progressTimer = null;
    const cur = get().current;
    if (!cur?.panic || cur.panic.status !== "ready" || cur.panic.done) return;
    try {
      const res = await fetch("/api/panic-progress", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ steps: cur.panic.steps.map((s) => s.say), spoken: cur.answerText }),
      });
      if (!res.ok) return;
      const { current, done } = (await res.json()) as { current: number; done: boolean };
      const latest = get().current;
      if (latest?.id !== cur.id || !latest.panic) return;
      // El cursor solo avanza, nunca retrocede.
      patchCurrent({ panic: { ...latest.panic, current: Math.max(latest.panic.current, current), done } });
      if (done) scheduleAnswerEnd();
    } catch {
      /* se reintenta con la siguiente frase */
    }
  }, 1200);
}

/** Avance manual del cursor (por si el estudiante improvisa). */
export function panicStep(delta: number) {
  const cur = get().current;
  if (!cur?.panic) return;
  const n = cur.panic.steps.length;
  const next = Math.min(n, Math.max(0, cur.panic.current + delta));
  patchCurrent({ panic: { ...cur.panic, current: next, done: next >= n } });
}

/* ------------------------------------------------------------------ */
/* Cierre de la pregunta: scoring + banco                              */
/* ------------------------------------------------------------------ */

export async function finalizeAnswer() {
  const cur = get().current;
  if (!cur || cur.finalized) return;
  if (answerTimer) clearTimeout(answerTimer);
  patchCurrent({ finalized: true });

  const setup = usePrefs.getState().setup;
  const suggestion = cur.suggestionRaw ? parseSuggestion(cur.suggestionRaw) : null;
  const suggestionText = suggestionToText(suggestion);
  const overlap = lexicalOverlap(cur.answerText, suggestionText);
  const startedBeforeSuggestion =
    cur.answerStartedAt !== null && (cur.suggestionShownAt === null || cur.answerStartedAt < cur.suggestionShownAt + 1500);
  const heuristic = heuristicHelpLevel({
    panicUsed: cur.panicUsed,
    suggestionShownAt: cur.suggestionShownAt,
    answerStartedAt: cur.answerStartedAt,
    overlap,
  });

  let result: ScoreResult | null = null;
  let scoreModel: AiModel | null = null;
  if (setup.scoreAnswers && cur.answerText.trim()) {
    patchCurrent({ scoring: "pending" });
    try {
      const res = await fetch("/api/score", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          setup,
          question: cur.text,
          answer: cur.answerText,
          suggestion: suggestionText,
          signals: { panicUsed: cur.panicUsed, startedBeforeSuggestion, lexicalOverlap: overlap, heuristicHelpLevel: heuristic },
        }),
      });
      if (!res.ok) throw new Error(await res.text());
      result = (await res.json()) as ScoreResult;
      scoreModel = modelFrom(res);
      if (get().current?.id === cur.id) patchCurrent({ scoring: "done", result });
      if (result.severe || result.score < 60) {
        set({
          alert: {
            id: cur.id,
            questionText: cur.text,
            verdict: result.verdict,
            correction: result.correction,
            errors: result.errors,
          },
        });
      }
    } catch (e) {
      console.error(e);
      if (get().current?.id === cur.id) patchCurrent({ scoring: "error" });
    }
  }

  // Sin respuesta = necesitó toda la ayuda: la pregunta vuelve pronto en el banco.
  const helpLevel = result?.helpLevel ?? (cur.answerText.trim() ? heuristic : "guided");
  const score = result?.score ?? null;
  const interval = initialInterval(helpLevel, score);
  const session = ensureSession();
  const record: QuestionRecord = {
    id: cur.id,
    sessionId: session.id,
    createdAt: now(),
    text: cur.text,
    topic: result?.topic ?? "",
    suggestion,
    studentAnswer: cur.answerText,
    score,
    verdict: result?.verdict ?? "",
    errors: result?.errors ?? [],
    correction: result?.correction ?? "",
    idealAnswer: result?.idealAnswer ?? suggestionText,
    helpLevel,
    panicUsed: cur.panicUsed,
    nextReviewAt: dueAt(now(), interval),
    intervalDays: interval,
    role: setup.role,
    seniority: setup.seniority,
    lang: setup.answerLang,
    aiModel: scoreModel ?? (get().current?.id === cur.id ? get().current?.aiModel : null) ?? cur.aiModel,
  };
  set({ history: [...get().history.filter((h) => h.id !== record.id), record] });
  try {
    await repo().saveQuestion(record);
  } catch (e) {
    console.error("saveQuestion failed", e);
  }
  await persistSession();
}

export function dismissAlert() {
  set({ alert: null });
}

/** Termina la entrevista y devuelve el id de la sesión para el debrief. */
export async function endSession(): Promise<string | null> {
  stopMic();
  const cur = get().current;
  if (cur && !cur.finalized) await finalizeAnswer();
  clearTimers();
  const session = get().session;
  if (!session) return null;
  set({ session: { ...session, endedAt: now() } });
  await persistSession();
  const id = session.id;
  set({ ...initial });
  return id;
}
