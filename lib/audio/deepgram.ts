"use client";

/**
 * Streaming de micrófono a Deepgram (nova-3, multilingüe EN/ES, con diarización).
 * El audio se convierte a PCM 16 kHz en un AudioWorklet para que funcione
 * igual en Chrome, Firefox y Safari (iOS incluido).
 */

export interface SttSegment {
  /** speaker de la diarización (0, 1, …) */
  speaker: number | undefined;
  text: string;
  /** segundos desde que se abrió el stream */
  start: number;
  end: number;
}

export interface SttHandlers {
  onInterim?: (text: string, speaker: number | undefined) => void;
  onFinal?: (segments: SttSegment[]) => void;
  onUtteranceEnd?: () => void;
  onSpeechStarted?: () => void;
  onStatus?: (status: "connecting" | "open" | "closed" | "error", detail?: string) => void;
}

const SAMPLE_RATE = 16000;

const WORKLET = `
class PcmWorklet extends AudioWorkletProcessor {
  constructor(opts) {
    super();
    this.ratio = sampleRate / ${SAMPLE_RATE};
    this.buf = [];
  }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (!ch) return true;
    // Reducción de muestreo por decimación (suficiente para voz).
    for (let i = 0; i < ch.length; i += this.ratio) {
      const idx = Math.floor(i);
      this.buf.push(ch[idx]);
    }
    if (this.buf.length >= ${SAMPLE_RATE / 10}) {
      const out = new Int16Array(this.buf.length);
      for (let i = 0; i < this.buf.length; i++) {
        const s = Math.max(-1, Math.min(1, this.buf[i]));
        out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
      }
      this.port.postMessage(out.buffer, [out.buffer]);
      this.buf = [];
    }
    return true;
  }
}
registerProcessor("pcm-worklet", PcmWorklet);
`;

interface DgWord {
  word: string;
  punctuated_word?: string;
  start: number;
  end: number;
  speaker?: number;
}

interface DgResults {
  type: "Results";
  is_final: boolean;
  speech_final: boolean;
  channel: { alternatives: { transcript: string; words: DgWord[] }[] };
}

export class DeepgramStream {
  private ws: WebSocket | null = null;
  private ctx: AudioContext | null = null;
  private media: MediaStream | null = null;
  private node: AudioWorkletNode | null = null;
  private keepAlive: ReturnType<typeof setInterval> | null = null;
  private stopped = false;

  constructor(private handlers: SttHandlers) {}

  async start(): Promise<void> {
    this.stopped = false;
    this.handlers.onStatus?.("connecting");

    const tokenRes = await fetch("/api/stt-token", { method: "POST" });
    if (!tokenRes.ok) {
      const { error } = (await tokenRes.json().catch(() => ({}))) as { error?: string };
      throw new Error(error ?? "stt-token failed");
    }
    const { token } = (await tokenRes.json()) as { token: string };

    this.media = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 },
    });

    const params = new URLSearchParams({
      model: "nova-3",
      language: "multi",
      diarize: "true",
      punctuate: "true",
      smart_format: "true",
      interim_results: "true",
      utterance_end_ms: "1500",
      vad_events: "true",
      endpointing: "400",
      encoding: "linear16",
      sample_rate: String(SAMPLE_RATE),
      channels: "1",
    });
    const ws = new WebSocket(`wss://api.deepgram.com/v1/listen?${params}`, ["bearer", token]);
    ws.binaryType = "arraybuffer";
    this.ws = ws;

    await new Promise<void>((resolve, reject) => {
      ws.onopen = () => resolve();
      ws.onerror = () => reject(new Error("Could not connect to Deepgram"));
    });
    this.handlers.onStatus?.("open");

    ws.onmessage = (ev) => this.handleMessage(ev.data);
    ws.onclose = (ev) => {
      this.handlers.onStatus?.(this.stopped ? "closed" : "error", this.stopped ? undefined : `closed (${ev.code})`);
      this.cleanupAudio();
    };
    ws.onerror = () => this.handlers.onStatus?.("error", "socket error");

    this.keepAlive = setInterval(() => {
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: "KeepAlive" }));
    }, 8000);

    this.ctx = new AudioContext();
    const url = URL.createObjectURL(new Blob([WORKLET], { type: "application/javascript" }));
    await this.ctx.audioWorklet.addModule(url);
    URL.revokeObjectURL(url);
    const source = this.ctx.createMediaStreamSource(this.media);
    this.node = new AudioWorkletNode(this.ctx, "pcm-worklet");
    this.node.port.onmessage = (e: MessageEvent<ArrayBuffer>) => {
      if (ws.readyState === WebSocket.OPEN) ws.send(e.data);
    };
    source.connect(this.node);
  }

  stop(): void {
    this.stopped = true;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: "CloseStream" }));
    }
    this.ws?.close();
    this.ws = null;
    this.cleanupAudio();
  }

  private cleanupAudio() {
    if (this.keepAlive) clearInterval(this.keepAlive);
    this.keepAlive = null;
    this.node?.disconnect();
    this.node = null;
    this.media?.getTracks().forEach((t) => t.stop());
    this.media = null;
    void this.ctx?.close().catch(() => undefined);
    this.ctx = null;
  }

  private handleMessage(raw: unknown) {
    if (typeof raw !== "string") return;
    let msg: { type: string };
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    if (msg.type === "UtteranceEnd") {
      this.handlers.onUtteranceEnd?.();
      return;
    }
    if (msg.type === "SpeechStarted") {
      this.handlers.onSpeechStarted?.();
      return;
    }
    if (msg.type !== "Results") return;
    const res = msg as DgResults;
    const alt = res.channel.alternatives[0];
    if (!alt || !alt.transcript.trim()) return;

    if (!res.is_final) {
      const speaker = alt.words.at(-1)?.speaker;
      this.handlers.onInterim?.(alt.transcript, speaker);
      return;
    }
    this.handlers.onFinal?.(groupBySpeaker(alt.words, alt.transcript));
  }
}

/** Agrupa palabras consecutivas del mismo speaker en segmentos. */
export function groupBySpeaker(words: DgWord[], fallback: string): SttSegment[] {
  if (words.length === 0) return [{ speaker: undefined, text: fallback, start: 0, end: 0 }];
  const out: SttSegment[] = [];
  for (const w of words) {
    const token = w.punctuated_word ?? w.word;
    const last = out.at(-1);
    if (last && last.speaker === w.speaker) {
      last.text += ` ${token}`;
      last.end = w.end;
    } else {
      out.push({ speaker: w.speaker, text: token, start: w.start, end: w.end });
    }
  }
  return out;
}
