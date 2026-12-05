export const runtime = "nodejs";

/**
 * Emite un token temporal de Deepgram (30 s para abrir el WebSocket) para que
 * la API key nunca llegue al navegador.
 */
export async function POST() {
  const key = process.env.DEEPGRAM_API_KEY;
  if (!key) {
    return Response.json({ error: "DEEPGRAM_API_KEY is not configured" }, { status: 503 });
  }
  const res = await fetch("https://api.deepgram.com/v1/auth/grant", {
    method: "POST",
    headers: { Authorization: `Token ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ ttl_seconds: 30 }),
    cache: "no-store",
  });
  if (!res.ok) {
    const detail = await res.text();
    console.error("Deepgram grant failed", res.status, detail);
    return Response.json({ error: "Could not get a speech-to-text token" }, { status: 502 });
  }
  const data = (await res.json()) as { access_token: string; expires_in: number };
  return Response.json({ token: data.access_token, expiresIn: data.expires_in });
}
