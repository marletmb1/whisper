"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeftRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Flag,
  Info,
  LifeBuoy,
  Loader2,
  Mic,
  MicOff,
  Send,
  Sparkles,
  TriangleAlert,
  User,
  Users,
  Wand2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/useT";
import { parseSuggestion } from "@/lib/session/logic";
import {
  dismissAlert,
  endSession,
  finalizeAnswer,
  newQuestion,
  panic,
  panicStep,
  relabelTurn,
  requestSuggestion,
  setRoleMode,
  startMic,
  stopMic,
  useLive,
  type CurrentQuestion,
  type RoleMode,
} from "@/lib/session/live";
import type { Dict } from "@/lib/i18n/dict";
import { AiChip, useHealth } from "@/components/shared/ai-chip";


export function LiveView() {
  const t = useT();
  const router = useRouter();
  const current = useLive((s) => s.current);
  const session = useLive((s) => s.session);
  const { data: health } = useHealth();

  async function onPanic() {
    const ok = await panic();
    if (!ok) toast.info(t.live.waiting);
  }

  async function onEnd() {
    const id = await endSession();
    if (id) router.push(`/debrief?id=${id}`);
  }

  // Atajo de teclado: P = pánico (si no se está escribiendo).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.closest("input, textarea, [contenteditable=true]")) return;
      if (e.key === "p" || e.key === "P") {
        e.preventDefault();
        void onPanic();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="space-y-4">
      <AiChip className="md:hidden" side="bottom" />
      {health && !health.ai.configured && (
        <Notice tone="error">AI is not configured: {health.ai.error} Suggestions, Panic and scoring are disabled.</Notice>
      )}
      <MicBar sttAvailable={health?.stt !== false} />
      <QuestionCard />
      <AlertBanner />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(300px,380px)]">
        <div className="order-2 lg:order-1">
          <Transcript />
        </div>
        <div className="order-1 space-y-4 lg:order-2">
          <div className="hidden gap-3 md:flex">
            <PanicButton onClick={onPanic} disabled={!current || current.finalized} />
            <EndButton onClick={onEnd} disabled={!session} />
          </div>
          {current && <CoachPanel q={current} />}
          <div className="md:hidden">
            <EndButton onClick={onEnd} disabled={!session} />
          </div>
        </div>
      </div>

      {/* Botón flotante en móvil, como en el mockup */}
      <button
        type="button"
        onClick={onPanic}
        disabled={!current || current.finalized}
        className="fixed right-4 bottom-[calc(env(safe-area-inset-bottom)+5.25rem)] z-40 flex h-14 items-center gap-2 rounded-2xl bg-primary px-5 font-bold text-primary-foreground shadow-[0_8px_32px_-8px] shadow-primary/70 transition-transform active:scale-95 disabled:opacity-60 md:hidden"
      >
        <LifeBuoy className="size-5" />
        {t.live.panic}
      </button>
    </div>
  );
}

function Notice({ tone, children }: { tone: "error" | "info"; children: React.ReactNode }) {
  return (
    <div
      className={cn(
        "flex items-start gap-2 rounded-xl border p-3 text-xs",
        tone === "error" ? "border-destructive/40 bg-destructive/10 text-destructive" : "border-border bg-secondary/30 text-muted-foreground",
      )}
    >
      <Info className="mt-px size-3.5 shrink-0" />
      <span>{children}</span>
    </div>
  );
}

/* ------------------------------------------------------------------ */

function MicBar({ sttAvailable }: { sttAvailable: boolean }) {
  const t = useT();
  const mic = useLive((s) => s.mic);
  const micError = useLive((s) => s.micError);
  const roleMode = useLive((s) => s.roleMode);
  const on = mic === "on" || mic === "connecting";

  const roles: { mode: RoleMode; label: string; icon: React.ElementType }[] = [
    { mode: "auto", label: t.live.auto, icon: Wand2 },
    { mode: "interviewer", label: t.live.interviewer, icon: Users },
    { mode: "me", label: t.live.me, icon: User },
  ];

  return (
    <section className="cc-card p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <button
          type="button"
          disabled={!sttAvailable}
          onClick={() => (on ? stopMic() : void startMic())}
          className={cn(
            "flex h-12 items-center justify-center gap-2 rounded-xl px-5 font-semibold transition-[filter,transform] active:scale-[0.98] disabled:opacity-50",
            on ? "border border-primary/60 bg-primary/10 text-primary" : "bg-primary text-primary-foreground hover:brightness-105",
          )}
        >
          {mic === "connecting" ? <Loader2 className="size-4 animate-spin" /> : on ? <MicOff className="size-4" /> : <Mic className="size-4" />}
          {on ? t.live.stopMic : t.live.startMic}
        </button>

        <div className="grid grid-cols-3 overflow-hidden rounded-xl border border-border" role="radiogroup" aria-label="Who is talking">
          {roles.map(({ mode, label, icon: Icon }) => (
            <button
              key={mode}
              type="button"
              role="radio"
              aria-checked={roleMode === mode}
              onClick={() => setRoleMode(mode)}
              className={cn(
                "flex h-12 items-center justify-center gap-1.5 border-r border-border px-3 text-sm text-muted-foreground transition-colors last:border-r-0 hover:text-foreground",
                roleMode === mode && (mode === "me" ? "bg-primary/10 text-primary" : "bg-info/10 text-info"),
              )}
            >
              <Icon className="size-4" />
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 font-mono text-[11px] tracking-[0.18em] text-muted-foreground uppercase sm:ml-auto">
          <span
            className={cn(
              "size-2 rounded-full bg-muted-foreground/60",
              mic === "on" && "animate-pulse bg-success",
              mic === "connecting" && "bg-primary",
              mic === "error" && "bg-destructive",
            )}
          />
          {mic === "on" ? t.live.micOn : mic === "connecting" ? t.live.connecting : t.live.micOff}
        </div>
      </div>
      <p className="mt-3 flex items-start gap-1.5 text-xs text-muted-foreground">
        <Info className="mt-px size-3 shrink-0" />
        {!sttAvailable ? t.live.noSttKey : micError === "denied" ? t.live.micDenied : micError ? micError : t.live.hint}
      </p>
      {on && <p className="mt-1 pl-[18px] text-[11px] text-muted-foreground/70">{t.live.consent}</p>}
    </section>
  );
}

/* ------------------------------------------------------------------ */

function QuestionCard() {
  const t = useT();
  const current = useLive((s) => s.current);
  const [draft, setDraft] = useState("");

  const submit = () => {
    const text = draft.trim();
    if (!text) return;
    setDraft("");
    void newQuestion(text, { forceSuggest: true });
  };

  return (
    <section className="cc-card p-4 sm:p-5">
      <h2 className="cc-label">{t.live.currentQuestion}</h2>
      <p className={cn("mt-2.5 text-pretty", current ? "text-lg font-medium text-foreground" : "text-sm text-muted-foreground")}>
        {current?.text ?? t.live.waiting}
      </p>
      <form
        className="mt-4 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={t.live.placeholder}
          className="h-11 min-w-0 flex-1 rounded-xl border border-border bg-secondary/40 px-3.5 text-base text-foreground placeholder:text-muted-foreground/70 focus:border-primary/60 focus:outline-none sm:text-sm"
        />
        <button
          type="submit"
          className="flex h-11 shrink-0 items-center gap-1.5 rounded-xl border border-border px-3.5 text-sm transition-colors hover:border-primary/50"
        >
          <Send className="size-4" />
          {t.live.useThis}
        </button>
      </form>
    </section>
  );
}

/* ------------------------------------------------------------------ */

function PanicButton({ onClick, disabled }: { onClick: () => void; disabled: boolean }) {
  const t = useT();
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title="P"
      className="flex h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-primary font-bold text-primary-foreground shadow-[0_8px_32px_-12px] shadow-primary/70 transition-[filter,transform] hover:brightness-105 active:scale-[0.98] disabled:opacity-60"
    >
      <LifeBuoy className="size-5" />
      {t.live.panic}
      <span className="text-xs font-medium opacity-70">· {t.live.guideMe}</span>
    </button>
  );
}

function EndButton({ onClick, disabled }: { onClick: () => void; disabled: boolean }) {
  const t = useT();
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="flex h-12 w-full items-center justify-center gap-1.5 rounded-xl border border-border px-4 text-sm text-muted-foreground transition-colors hover:text-foreground disabled:opacity-40 md:w-auto"
    >
      <Flag className="size-4" />
      {t.live.endDebrief}
    </button>
  );
}

/* ------------------------------------------------------------------ */

function CoachPanel({ q }: { q: CurrentQuestion }) {
  const t = useT();
  return (
    <div className="space-y-4">
      {q.panic ? <PanicGuide q={q} /> : <SuggestionCard q={q} />}
      {!q.finalized && q.answerText && (
        <button
          type="button"
          onClick={() => void finalizeAnswer()}
          className="flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-border text-sm text-muted-foreground hover:text-foreground"
        >
          <Check className="size-4" />
          {t.live.doneAnswering}
        </button>
      )}
      {q.scoring !== "idle" && <ScoreCard q={q} t={t} />}
    </div>
  );
}

function SuggestionCard({ q }: { q: CurrentQuestion }) {
  const t = useT();
  if (q.suggestionStatus === "idle") {
    return (
      <button
        type="button"
        onClick={() => void requestSuggestion()}
        className="cc-card flex w-full items-center justify-center gap-2 p-4 text-sm text-primary hover:bg-primary/5"
      >
        <Sparkles className="size-4" />
        {t.live.suggestion}
      </button>
    );
  }
  const s = parseSuggestion(q.suggestionRaw);
  const refused = q.suggestionRaw.includes("[[refusal]]");
  return (
    <section className="cc-card border-primary/30 p-4 sm:p-5" aria-live="polite">
      <div className="flex items-center justify-between">
        <h2 className="cc-label flex items-center gap-1.5 text-primary">
          <Sparkles className="size-3.5" />
          {t.live.suggestion}
        </h2>
        {q.suggestionStatus === "streaming" && <Loader2 className="size-3.5 animate-spin text-muted-foreground" />}
      </div>
      {q.suggestionStatus === "error" || refused ? (
        <p className="mt-3 text-sm text-destructive">
          Could not generate a suggestion.{" "}
          <button className="underline" onClick={() => void requestSuggestion()}>
            Retry
          </button>
        </p>
      ) : !s.headline ? (
        <p className="mt-3 text-sm text-muted-foreground">{t.live.thinking}</p>
      ) : (
        <>
          <p className="mt-3 text-[17px] leading-snug font-semibold text-foreground text-pretty">{s.headline}</p>
          <ul className="mt-3 space-y-2">
            {s.points.map((p, i) => (
              <li key={i} className="flex gap-2 text-sm leading-relaxed text-foreground/90">
                <span className="mt-[7px] size-1.5 shrink-0 rounded-full bg-primary" />
                {p}
              </li>
            ))}
          </ul>
          {s.opener && (
            <div className="mt-4 rounded-xl border border-border bg-secondary/40 p-3">
              <div className="cc-label mb-1">{t.live.openWith}</div>
              <p className="text-sm text-foreground italic">“{s.opener}”</p>
            </div>
          )}
        </>
      )}
    </section>
  );
}

function PanicGuide({ q }: { q: CurrentQuestion }) {
  const t = useT();
  const p = q.panic!;
  const listRef = useRef<HTMLOListElement>(null);
  const cursor = p.current;
  useEffect(() => {
    listRef.current?.querySelector('[data-current="true"]')?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [cursor]);

  return (
    <section className="cc-card border-primary/50 p-4 sm:p-5" aria-live="polite">
      <div className="flex items-center justify-between">
        <h2 className="cc-label flex items-center gap-1.5 text-primary">
          <LifeBuoy className="size-3.5" />
          {t.live.panicGuide}
        </h2>
        {p.status === "ready" && (
          <div className="flex items-center gap-1">
            <button className="rounded-md p-1 text-muted-foreground hover:text-foreground" onClick={() => panicStep(-1)} aria-label="Previous step">
              <ChevronLeft className="size-4" />
            </button>
            <span className="font-mono text-[11px] text-muted-foreground">
              {Math.min(p.current + 1, p.steps.length)}/{p.steps.length}
            </span>
            <button className="rounded-md p-1 text-muted-foreground hover:text-foreground" onClick={() => panicStep(1)} aria-label="Next step">
              <ChevronRight className="size-4" />
            </button>
          </div>
        )}
      </div>
      {p.status === "loading" && (
        <p className="mt-3 flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" />
          {t.live.thinking}
        </p>
      )}
      {p.status === "error" && <p className="mt-3 text-sm text-destructive">Panic guide failed. Press P to retry.</p>}
      {p.status === "ready" && (
        <ol ref={listRef} className="mt-3 space-y-2">
          {p.steps.map((s, i) => {
            const state = i < p.current ? "done" : i === p.current ? "current" : "next";
            return (
              <li
                key={i}
                data-current={state === "current"}
                className={cn(
                  "rounded-xl border p-3 transition-colors",
                  state === "current" && "border-primary/70 bg-primary/10",
                  state === "done" && "border-transparent opacity-45",
                  state === "next" && "border-border opacity-70",
                )}
              >
                <div className="flex items-center gap-2 font-mono text-[10px] tracking-wider text-muted-foreground uppercase">
                  {state === "done" ? <Check className="size-3 text-success" /> : <span>{i + 1}</span>}
                  {s.cue}
                </div>
                <p className={cn("mt-1 text-sm leading-relaxed", state === "current" ? "text-[16px] font-medium text-foreground" : "text-foreground/90")}>
                  {s.say}
                </p>
              </li>
            );
          })}
        </ol>
      )}
      {p.done && <p className="mt-3 flex items-center gap-1.5 text-sm text-success"><Check className="size-4" />{t.live.panicDone}</p>}
    </section>
  );
}

function ScoreCard({ q, t }: { q: CurrentQuestion; t: Dict }) {
  if (q.scoring === "pending") {
    return (
      <div className="cc-card flex items-center gap-2 p-4 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" />
        {t.live.scoring}
      </div>
    );
  }
  if (q.scoring === "error" || !q.result) return null;
  const r = q.result;
  const tone = r.score >= 80 ? "text-success" : r.score >= 60 ? "text-primary" : "text-destructive";
  return (
    <section className="cc-card p-4 sm:p-5">
      <div className="flex items-baseline justify-between">
        <h2 className="cc-label">{t.live.yourScore}</h2>
        <span className={cn("font-mono text-2xl font-bold tabular-nums", tone)}>{r.score}</span>
      </div>
      <p className="mt-2 text-sm text-foreground/90">{r.verdict}</p>
      <div className="mt-2 inline-flex rounded-full border border-border px-2.5 py-0.5 text-[11px] text-muted-foreground">
        {t.help[r.helpLevel]}
      </div>
      {r.correction && (
        <div className="mt-3 rounded-xl border border-border bg-secondary/40 p-3 text-sm">
          <div className="cc-label mb-1">{t.live.correction}</div>
          {r.correction}
        </div>
      )}
    </section>
  );
}

function AlertBanner() {
  const t = useT();
  const alert = useLive((s) => s.alert);
  if (!alert) return null;
  return (
    <div
      role="alert"
      className="animate-in fade-in slide-in-from-top-2 fixed inset-x-3 top-[calc(env(safe-area-inset-top)+4.5rem)] z-50 rounded-2xl border border-destructive/50 bg-[#1a0f10]/95 p-4 shadow-2xl backdrop-blur md:static md:inset-auto md:z-auto"
    >
      <div className="flex items-start gap-3">
        <TriangleAlert className="mt-0.5 size-5 shrink-0 text-destructive" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-destructive">{alert.verdict}</p>
          {alert.errors.length > 0 && (
            <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-xs text-foreground/80">
              {alert.errors.map((e, i) => (
                <li key={i}>{e}</li>
              ))}
            </ul>
          )}
          {alert.correction && (
            <p className="mt-2 text-sm text-foreground">
              <span className="font-semibold text-primary">{t.live.correction}: </span>
              {alert.correction}
            </p>
          )}
        </div>
        <button onClick={dismissAlert} className="rounded-md p-1 text-muted-foreground hover:text-foreground" aria-label="Dismiss">
          <X className="size-4" />
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */

function Transcript() {
  const t = useT();
  const turns = useLive((s) => s.turns);
  const interim = useLive((s) => s.interim);
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [turns.length, interim?.text]);

  return (
    <section className="cc-card flex min-h-[240px] flex-col p-4 sm:p-5 lg:max-h-[calc(100dvh-22rem)]">
      <div className="flex items-center justify-between">
        <h2 className="cc-label">{t.live.transcript}</h2>
        <span className="font-mono text-[11px] text-muted-foreground">
          {turns.length} {t.live.turns}
        </span>
      </div>
      {turns.length === 0 && !interim ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 py-8 text-center">
          <div className="grid size-11 place-items-center rounded-full border border-border bg-secondary/40 text-muted-foreground">
            <Sparkles className="size-4" />
          </div>
          <p className="max-w-xs text-sm text-muted-foreground">{t.live.empty}</p>
        </div>
      ) : (
        <div className="mt-3 flex-1 space-y-3 overflow-y-auto pr-1">
          {turns.map((turn) => (
            <div key={turn.id} className="group">
              <button
                type="button"
                onClick={() => relabelTurn(turn.id, turn.speaker === "me" ? "interviewer" : "me")}
                className={cn(
                  "mb-1 inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-mono text-[10px] tracking-wider uppercase",
                  turn.speaker === "me" ? "bg-primary/10 text-primary" : "bg-info/10 text-info",
                )}
                title="Swap speaker"
              >
                {turn.speaker === "me" ? t.live.me : t.live.interviewer}
                <ArrowLeftRight className="size-3 opacity-0 transition-opacity group-hover:opacity-70" />
              </button>
              <p className="text-sm leading-relaxed text-foreground/90">{turn.text}</p>
            </div>
          ))}
          {interim && <p className="text-sm text-muted-foreground italic">{interim.text}</p>}
          <div ref={endRef} />
        </div>
      )}
    </section>
  );
}
