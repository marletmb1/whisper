"use client";

import { aiHeaders } from "@/lib/ai-client";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Loader2, Target } from "lucide-react";
import { EmptyState, PageTitle } from "@/components/shared/page-title";
import { HelpBadge, ScorePill } from "@/components/shared/help-badge";
import { ModelTag } from "@/components/shared/ai-chip";
import { useT } from "@/lib/i18n/useT";
import { useDeleteQuestion, useDeleteSession, useQuestions, useSaveSession, useSession, useSessions } from "@/lib/store/queries";
import { DeleteButton } from "@/components/shared/delete-button";
import { HELP_LEVELS, type DebriefSummary } from "@/lib/types";

function DebriefInner() {
  const t = useT();
  const params = useSearchParams();
  const sessions = useSessions();
  const id = params.get("id") ?? sessions.data?.[0]?.id ?? null;
  const session = useSession(id);
  const questions = useQuestions();
  const saveSession = useSaveSession();
  const deleteSession = useDeleteSession();
  const deleteQuestion = useDeleteQuestion();
  const router = useRouter();
  const requested = useRef<string | null>(null);
  const [failed, setFailed] = useState(false);

  const qs = useMemo(() => {
    const ids = new Set(session.data?.questionIds ?? []);
    return (questions.data ?? []).filter((q) => ids.has(q.id)).sort((a, b) => a.createdAt - b.createdAt);
  }, [session.data, questions.data]);

  // Genera el resumen la primera vez que se abre el debrief.
  useEffect(() => {
    const s = session.data;
    if (!s || s.summary || qs.length === 0 || requested.current === s.id) return;
    requested.current = s.id;
    void (async () => {
      const res = await fetch("/api/debrief", {
        method: "POST",
        headers: aiHeaders(),
        body: JSON.stringify({
          setup: s.setup,
          questions: qs.map((q) => ({
            text: q.text,
            topic: q.topic,
            score: q.score,
            helpLevel: q.helpLevel,
            errors: q.errors,
            studentAnswer: q.studentAnswer.slice(0, 3000),
          })),
        }),
      });
      if (!res.ok) {
        setFailed(true);
        return;
      }
      const summary = (await res.json()) as DebriefSummary;
      saveSession.mutate({ ...s, summary });
    })();
  }, [session.data, qs, saveSession]);

  if (sessions.isLoading || session.isLoading) {
    return <Loader2 className="mx-auto mt-16 size-5 animate-spin text-muted-foreground" />;
  }

  if (!session.data) {
    return (
      <EmptyState icon={<Target className="size-5" />} text={t.debrief.empty}>
        <Link href="/live" className="flex h-11 items-center gap-2 rounded-xl bg-primary px-5 font-semibold text-primary-foreground">
          <ArrowLeft className="size-4" />
          {t.debrief.back}
        </Link>
      </EmptyState>
    );
  }

  const s = session.data;
  const scored = qs.filter((q) => q.score !== null);
  const avg = scored.length ? Math.round(scored.reduce((a, q) => a + (q.score ?? 0), 0) / scored.length) : null;
  const helpCounts = HELP_LEVELS.map((h) => [h, qs.filter((q) => q.helpLevel === h).length] as const);

  return (
    <div className="mx-auto max-w-[900px]">
      <div className="flex items-start justify-between gap-3">
        <PageTitle
          title={t.debrief.title}
          subtitle={`${s.setup.role || "—"} · ${t.setup.seniorities[s.setup.seniority]} · ${t.setup.rounds[s.setup.roundType]} · ${new Date(s.startedAt).toLocaleString()}`}
        />
        <DeleteButton
          title={t.common.deleteSessionHint}
          successMessage={t.common.sessionDeleted}
          onDelete={async () => {
            await deleteSession.mutateAsync(s.id);
            router.replace("/sessions");
          }}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="cc-card p-4">
          <div className="cc-label">{t.debrief.avgScore}</div>
          <div className="mt-2">
            <ScorePill score={avg} />
          </div>
        </div>
        <div className="cc-card p-4">
          <div className="cc-label">{t.debrief.questions}</div>
          <div className="mt-2 font-mono text-lg font-bold">{qs.length}</div>
        </div>
        <div className="cc-card flex flex-wrap items-center gap-1.5 p-4">
          {helpCounts
            .filter(([, n]) => n > 0)
            .map(([h, n]) => (
              <span key={h} className="flex items-center gap-1 text-xs text-muted-foreground">
                <HelpBadge level={h} /> ×{n}
              </span>
            ))}
        </div>
      </div>

      <section className="cc-card mt-4 p-5">
        <h2 className="cc-label">{t.debrief.overall}</h2>
        {s.summary ? (
          <div className="mt-3 space-y-5">
            <p className="text-sm leading-relaxed text-pretty">{s.summary.overall}</p>
            <div className="grid gap-5 sm:grid-cols-2">
              <List title={t.debrief.strengths} items={s.summary.strengths} />
              <List title={t.debrief.weak} items={s.summary.weakTopics} />
            </div>
            <List title={t.debrief.plan} items={s.summary.studyPlan} ordered />
          </div>
        ) : failed ? (
          <p className="mt-3 text-sm text-destructive">Could not generate the summary (check ANTHROPIC_API_KEY). Your questions are saved below.</p>
        ) : qs.length ? (
          <p className="mt-3 flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            {t.debrief.generating}
          </p>
        ) : (
          <p className="mt-3 text-sm text-muted-foreground">—</p>
        )}
      </section>

      <div className="mt-4 space-y-3">
        {qs.map((q, i) => (
          <details key={q.id} className="cc-card group p-4 sm:p-5" open={i === 0}>
            <summary className="flex cursor-pointer list-none items-start gap-3">
              <ScorePill score={q.score} />
              <div className="min-w-0 flex-1">
                <p className="font-medium text-pretty">{q.text}</p>
                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                  <HelpBadge level={q.helpLevel} />
                  {q.topic && <span className="font-mono text-[11px] text-muted-foreground">{q.topic}</span>}
                  <ModelTag ai={q.aiModel} />
                </div>
              </div>
              <DeleteButton compact successMessage={t.common.questionDeleted} onDelete={() => deleteQuestion.mutateAsync(q.id)} />
            </summary>
            <div className="mt-4 grid gap-4 border-t border-border pt-4 md:grid-cols-2">
              <div>
                <div className="cc-label mb-1.5">{t.debrief.yourAnswer}</div>
                <p className="text-sm text-foreground/85">{q.studentAnswer || "—"}</p>
                {q.errors.length > 0 && (
                  <>
                    <div className="cc-label mt-4 mb-1.5 text-destructive">{t.debrief.errors}</div>
                    <ul className="list-disc space-y-1 pl-4 text-sm text-foreground/85">
                      {q.errors.map((e, j) => (
                        <li key={j}>{e}</li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
              <div>
                <div className="cc-label mb-1.5 text-success">{t.debrief.ideal}</div>
                <p className="text-sm text-foreground/90">{q.idealAnswer || "—"}</p>
                {q.correction && (
                  <p className="mt-3 rounded-xl border border-border bg-secondary/40 p-3 text-sm">
                    <span className="font-semibold text-primary">{t.live.correction}: </span>
                    {q.correction}
                  </p>
                )}
              </div>
            </div>
          </details>
        ))}
      </div>
    </div>
  );
}

function List({ title, items, ordered }: { title: string; items: string[]; ordered?: boolean }) {
  const Tag = ordered ? "ol" : "ul";
  return (
    <div>
      <h3 className="cc-label mb-2">{title}</h3>
      <Tag className={ordered ? "list-decimal space-y-1.5 pl-5 text-sm" : "list-disc space-y-1.5 pl-5 text-sm"}>
        {items.map((it, i) => (
          <li key={i} className="text-foreground/90">
            {it}
          </li>
        ))}
      </Tag>
    </div>
  );
}

export default function DebriefPage() {
  return (
    <Suspense>
      <DebriefInner />
    </Suspense>
  );
}
