import { z } from "zod";

export const SENIORITIES = ["junior", "mid", "senior", "staff", "lead"] as const;
export const ROUND_TYPES = ["screening", "technical", "system_design", "behavioral", "coding"] as const;
export const LANGS = ["en", "es"] as const;

export type Seniority = (typeof SENIORITIES)[number];
export type RoundType = (typeof ROUND_TYPES)[number];
export type Lang = (typeof LANGS)[number];

export const SetupSchema = z.object({
  role: z.string().max(120),
  stack: z.string().max(300),
  seniority: z.enum(SENIORITIES),
  roundType: z.enum(ROUND_TYPES),
  answerLang: z.enum(LANGS),
  autoSuggest: z.boolean(),
  scoreAnswers: z.boolean(),
  /** Proveedor de IA elegido (solo con sesión iniciada; vacío = el de por defecto). */
  aiProvider: z.string().max(40).optional(),
});
export type Setup = z.infer<typeof SetupSchema>;

export const DEFAULT_SETUP: Setup = {
  role: "",
  stack: "",
  seniority: "senior",
  roundType: "technical",
  answerLang: "en",
  autoSuggest: true,
  scoreAnswers: true,
};

/** Quién habla en un turno. */
export type Speaker = "interviewer" | "me";

export interface Turn {
  id: string;
  speaker: Speaker;
  text: string;
  /** ms desde el inicio de la sesión */
  tStart: number;
  tEnd: number;
  /** id de diarización de Deepgram, si vino del micrófono */
  dgSpeaker?: number;
}

/**
 * Cuánta ayuda necesitó el estudiante en una pregunta.
 * - independent: respondió sin apoyarse en la sugerencia
 * - oriented: arrancó con la sugerencia y siguió con ideas propias
 * - read: su respuesta calca la sugerencia
 * - guided: usó Panic
 */
export const HELP_LEVELS = ["independent", "oriented", "read", "guided"] as const;
export type HelpLevel = (typeof HELP_LEVELS)[number];

export interface Suggestion {
  headline: string;
  points: string[];
  opener: string;
}

export const ScoreResultSchema = z.object({
  score: z.number().int().min(0).max(100),
  verdict: z.string().describe("Una frase sobre la calidad de la respuesta"),
  errors: z.array(z.string()).describe("Errores conceptuales o de criterio concretos; vacío si no hay"),
  severe: z.boolean().describe("true si hay un error técnico grave que el entrevistador notaría"),
  correction: z.string().describe("Corrección breve y accionable; vacío si no hace falta"),
  idealAnswer: z.string().describe("Respuesta ideal breve (3-5 frases) con enfoque en decisiones y trade-offs"),
  helpLevel: z.enum(HELP_LEVELS),
  topic: z.string().describe("Tema corto en 1-3 palabras, ej. 'Caching', 'Kafka', 'Incident response'"),
});
export type ScoreResult = z.infer<typeof ScoreResultSchema>;

export interface QuestionRecord {
  id: string;
  sessionId: string;
  createdAt: number;
  text: string;
  topic: string;
  suggestion: Suggestion | null;
  studentAnswer: string;
  score: number | null;
  verdict: string;
  errors: string[];
  correction: string;
  idealAnswer: string;
  helpLevel: HelpLevel;
  panicUsed: boolean;
  /** epoch ms cuando toca repasarla en el banco */
  nextReviewAt: number;
  /** intervalo actual de repaso, en días */
  intervalDays: number;
  role: string;
  seniority: Seniority;
  lang: Lang;
  /** Modelo de IA que generó la sugerencia/evaluación (ausente en registros antiguos). */
  aiModel?: AiModel | null;
}

export interface AiModel {
  provider: string;
  model: string;
}

export interface DebriefSummary {
  overall: string;
  strengths: string[];
  weakTopics: string[];
  studyPlan: string[];
}

export interface SessionRecord {
  id: string;
  startedAt: number;
  endedAt: number | null;
  setup: Setup;
  turns: Turn[];
  questionIds: string[];
  summary: DebriefSummary | null;
}
