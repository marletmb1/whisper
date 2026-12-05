import type { z } from "zod";

export type Tier = "smart" | "fast";
export type Effort = "low" | "medium" | "high";

export interface TextRequest {
  tier: Tier;
  system: string;
  user: string;
  maxTokens: number;
  effort?: Effort;
  signal?: AbortSignal;
}

export interface JsonRequest<S extends z.ZodType> extends Omit<TextRequest, "signal"> {
  schema: S;
  /** Nombre corto del esquema (lo piden algunos proveedores). */
  name: string;
}

/** Lo único que la app necesita de un modelo de lenguaje. */
export interface LLMAdapter {
  /** Texto en streaming (la sugerencia en vivo). */
  streamText(req: TextRequest): AsyncIterable<string>;
  /** Respuesta JSON validada contra un esquema Zod. */
  json<S extends z.ZodType>(req: JsonRequest<S>): Promise<z.infer<S>>;
}

/** El modelo rechazó la petición por sus filtros de seguridad. */
export class RefusalError extends Error {
  constructor() {
    super("The model declined this request");
  }
}

/** Falta configuración (proveedor, modelo o clave). */
export class LLMConfigError extends Error {}
