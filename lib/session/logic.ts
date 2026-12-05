import type { HelpLevel, Speaker, Suggestion } from "@/lib/types";

/* ------------------------------------------------------------------ */
/* Sugerencia: el modelo la emite como texto plano en streaming con   */
/* este formato, que podemos parsear parcialmente mientras llega:     */
/*   HEADLINE: ...                                                    */
/*   - punto                                                          */
/*   - punto                                                          */
/*   - punto                                                          */
/*   OPENER: ...                                                      */
/* ------------------------------------------------------------------ */
export function parseSuggestion(raw: string): Suggestion {
  const lines = raw.split("\n").map((l) => l.trim()).filter(Boolean);
  let headline = "";
  let opener = "";
  const points: string[] = [];
  for (const line of lines) {
    const h = line.match(/^HEADLINE:\s*(.*)$/i);
    const o = line.match(/^OPENER:\s*(.*)$/i);
    const p = line.match(/^[-•*]\s+(.*)$/);
    if (h) headline = h[1];
    else if (o) opener = o[1];
    else if (p) points.push(p[1]);
  }
  return { headline, points, opener };
}

export function suggestionToText(s: Suggestion | null): string {
  if (!s) return "";
  return [s.headline, ...s.points, s.opener].filter(Boolean).join("\n");
}

/* ------------------------------------------------------------------ */
/* Nivel de ayuda: pista determinista que se manda al modelo y que se  */
/* usa como respaldo si el modelo no responde.                         */
/* ------------------------------------------------------------------ */
export interface HelpSignals {
  panicUsed: boolean;
  /** ms en que apareció el primer texto de la sugerencia (null = nunca) */
  suggestionShownAt: number | null;
  /** ms en que el estudiante empezó a hablar (null = no habló) */
  answerStartedAt: number | null;
  /** similitud léxica 0..1 entre respuesta y sugerencia */
  overlap: number;
}

export function heuristicHelpLevel(sig: HelpSignals): HelpLevel {
  if (sig.panicUsed) return "guided";
  if (sig.suggestionShownAt === null) return "independent";
  if (sig.answerStartedAt !== null && sig.answerStartedAt < sig.suggestionShownAt + 1500) {
    // Empezó a hablar antes de poder leer la sugerencia.
    return sig.overlap > 0.55 ? "oriented" : "independent";
  }
  if (sig.overlap > 0.55) return "read";
  if (sig.overlap > 0.2) return "oriented";
  return "independent";
}

const STOP = new Set(
  "the a an and or of to in on for is are be it that this with as at by we i you your our de la el los las y o en un una que con por para es son lo se mi tu su".split(" "),
);

function tokens(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9ñ\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 2 && !STOP.has(w)),
  );
}

/** Proporción de palabras de la respuesta que también aparecen en la sugerencia. */
export function lexicalOverlap(answer: string, suggestion: string): number {
  const a = tokens(answer);
  const s = tokens(suggestion);
  if (a.size === 0 || s.size === 0) return 0;
  let hit = 0;
  for (const w of a) if (s.has(w)) hit++;
  return hit / a.size;
}

/* ------------------------------------------------------------------ */
/* Repetición espaciada del banco                                     */
/* ------------------------------------------------------------------ */
const DAY = 24 * 60 * 60 * 1000;

export function initialInterval(helpLevel: HelpLevel, score: number | null): number {
  const s = score ?? 50;
  switch (helpLevel) {
    case "guided":
      return 1;
    case "read":
      return 2;
    case "oriented":
      return s >= 75 ? 4 : 2;
    case "independent":
      return s >= 85 ? 10 : s >= 65 ? 5 : 2;
  }
}

/** Actualiza el intervalo tras un repaso en modo estudio. */
export function nextInterval(currentDays: number, knewIt: boolean): number {
  if (!knewIt) return 1;
  return Math.min(60, Math.max(2, Math.round(currentDays * 2.2)));
}

export function dueAt(from: number, days: number): number {
  return from + days * DAY;
}

/* ------------------------------------------------------------------ */
/* Diarización: mapa speaker de Deepgram -> rol                       */
/* ------------------------------------------------------------------ */
export type SpeakerMap = Record<number, Speaker>;

/**
 * Decide el rol de un segmento.
 * - Si el usuario fijó un rol manual, manda ese.
 * - Si el speaker ya está mapeado, usa el mapa.
 * - Si no, devuelve null (hay que clasificarlo).
 */
export function resolveSpeaker(
  dgSpeaker: number | undefined,
  map: SpeakerMap,
  manual: Speaker | null,
): Speaker | null {
  if (manual) return manual;
  if (dgSpeaker === undefined) return null;
  return map[dgSpeaker] ?? null;
}

/**
 * Asigna un rol a un speaker y, si solo hay dos voces, el otro speaker
 * conocido recibe el rol contrario.
 */
export function assignSpeaker(map: SpeakerMap, dgSpeaker: number, role: Speaker): SpeakerMap {
  const next: SpeakerMap = { ...map, [dgSpeaker]: role };
  const other: Speaker = role === "interviewer" ? "me" : "interviewer";
  for (const key of Object.keys(next)) {
    const k = Number(key);
    if (k !== dgSpeaker && next[k] === role) next[k] = other;
  }
  return next;
}

/** Heurística barata: ¿parece una pregunta? (antes de llamar al modelo). */
export function looksLikeQuestion(text: string): boolean {
  const t = text.trim().toLowerCase();
  if (t.endsWith("?")) return true;
  return /^(how|what|why|when|where|which|who|can you|could you|tell me|walk me|describe|explain|imagine|suppose|design|cómo|como|qué|que|por qué|cuándo|cuál|cual|quién|puedes|podrías|cuéntame|cuentame|háblame|hablame|describe|explica|imagina|supón|diseña)\b/.test(
    t,
  );
}
