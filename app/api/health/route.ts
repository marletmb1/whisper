import { aiStatus } from "@/lib/server/llm";

export const runtime = "nodejs";

/** Qué servicios están configurados (para mostrar avisos en la UI). */
export async function GET() {
  return Response.json({
    ai: aiStatus(),
    stt: Boolean(process.env.DEEPGRAM_API_KEY),
    database: Boolean(process.env.DATABASE_URL),
  });
}
