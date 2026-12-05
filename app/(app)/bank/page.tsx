"use client";

import { useMemo, useState } from "react";
import { BookOpenCheck, Eye, Library, Loader2, Search, ThumbsDown, ThumbsUp, X } from "lucide-react";
import { EmptyState, PageTitle } from "@/components/shared/page-title";
import { HelpBadge, ScorePill } from "@/components/shared/help-badge";
import { ModelTag } from "@/components/shared/ai-chip";
import { useT } from "@/lib/i18n/useT";
import { useDeleteQuestion, useQuestions, useSaveQuestion } from "@/lib/store/queries";
import { DeleteButton } from "@/components/shared/delete-button";
import { dueAt, nextInterval } from "@/lib/session/logic";
import type { QuestionRecord } from "@/lib/types";

export default function BankPage() {
  const t = useT();
  const { data, isLoading } = useQuestions();
  const del = useDeleteQuestion();
  const [filter, setFilter] = useState<"due" | "all">("all");
  const [query, setQuery] = useState("");
  const [studying, setStudying] = useState(false);

  const now = Date.now();
  const due = useMemo(() => (data ?? []).filter((q) => q.nextReviewAt <= now), [data, now]);
  const list = useMemo(() => {
    const base = filter === "due" ? due : (data ?? []);
    const q = query.trim().toLowerCase();
    return q ? base.filter((x) => `${x.text} ${x.topic} ${x.aiModel?.provider ?? ""} ${x.aiModel?.model ?? ""}`.toLowerCase().includes(q)) : base;
  }, [data, due, filter, query]);

  if (studying) return <StudyMode queue={due} onExit={() => setStudying(false)} />;

  return (
    <div className="mx-auto max-w-[900px]">
      <PageTitle title={t.bank.title} subtitle={t.bank.subtitle} />

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="flex gap-2">
          <button className="cc-chip" data-active={filter === "all"} onClick={() => setFilter("all")}>
            {t.bank.all} · {data?.length ?? 0}
          </button>
          <button className="cc-chip" data-active={filter === "due"} onClick={() => setFilter("due")}>
            {t.bank.due} · {due.length}
          </button>
        </div>
        <label className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.bank.search}
            className="h-10 w-full rounded-xl border border-border bg-secondary/40 pr-3 pl-9 text-base focus:border-primary/60 focus:outline-none sm:text-sm"
          />
        </label>
        <button
          disabled={due.length === 0}
          onClick={() => setStudying(true)}
          className="flex h-10 items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-40"
        >
          <BookOpenCheck className="size-4" />
          {t.bank.study}
        </button>
      </div>

      {isLoading ? (
        <Loader2 className="mx-auto mt-12 size-5 animate-spin text-muted-foreground" />
      ) : list.length === 0 ? (
        <div className="cc-card">
          <EmptyState icon={<Library className="size-5" />} text={data?.length ? "—" : t.bank.empty} />
        </div>
      ) : (
        <ul className="space-y-3">
          {list.map((q) => (
            <li key={q.id}>
              <details className="cc-card p-4 sm:p-5">
                <summary className="flex cursor-pointer list-none items-start gap-3">
                  <ScorePill score={q.score} />
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-pretty">{q.text}</p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                      <HelpBadge level={q.helpLevel} />
                      {q.topic && <span className="font-mono">{q.topic}</span>}
                      {q.role && <span>· {q.role}</span>}
                      <span>· {new Date(q.nextReviewAt).toLocaleDateString()}</span>
                      <ModelTag ai={q.aiModel} />
                    </div>
                  </div>
                  <DeleteButton compact successMessage={t.common.questionDeleted} onDelete={() => del.mutateAsync(q.id)} />
                </summary>
                <div className="mt-4 border-t border-border pt-4">
                  <div className="cc-label mb-1.5 text-success">{t.debrief.ideal}</div>
                  <p className="text-sm text-foreground/90">{q.idealAnswer || "—"}</p>
                  {q.studentAnswer && (
                    <>
                      <div className="cc-label mt-4 mb-1.5">{t.debrief.yourAnswer}</div>
                      <p className="text-sm text-foreground/75">{q.studentAnswer}</p>
                    </>
                  )}
                </div>
              </details>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function StudyMode({ queue, onExit }: { queue: QuestionRecord[]; onExit: () => void }) {
  const t = useT();
  const save = useSaveQuestion();
  // Primero las que más ayuda necesitaron.
  const [items] = useState(() =>
    [...queue].sort((a, b) => rank(b) - rank(a)),
  );
  const [i, setI] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const q = items[i];

  const grade = (knew: boolean) => {
    const interval = nextInterval(q.intervalDays, knew);
    save.mutate({ ...q, intervalDays: interval, nextReviewAt: dueAt(Date.now(), interval) });
    setRevealed(false);
    setI((n) => n + 1);
  };

  return (
    <div className="mx-auto max-w-[720px]">
      <div className="mb-4 flex items-center justify-between">
        <span className="font-mono text-xs text-muted-foreground">
          {Math.min(i + 1, items.length)} / {items.length}
        </span>
        <button onClick={onExit} className="rounded-lg p-2 text-muted-foreground hover:text-foreground" aria-label="Exit study mode">
          <X className="size-4" />
        </button>
      </div>
      {!q ? (
        <div className="cc-card">
          <EmptyState icon={<BookOpenCheck className="size-5" />} text={t.bank.finished}>
            <button onClick={onExit} className="h-10 rounded-xl border border-border px-4 text-sm">
              {t.bank.title}
            </button>
          </EmptyState>
        </div>
      ) : (
        <section className="cc-card p-5 sm:p-7">
          <div className="flex items-center gap-2">
            <HelpBadge level={q.helpLevel} />
            {q.topic && <span className="font-mono text-[11px] text-muted-foreground">{q.topic}</span>}
            <ModelTag ai={q.aiModel} className="ml-auto" />
          </div>
          <p className="mt-4 text-xl font-semibold text-pretty">{q.text}</p>
          {revealed ? (
            <>
              <div className="mt-6 border-t border-border pt-5">
                <div className="cc-label mb-2 text-success">{t.debrief.ideal}</div>
                <p className="leading-relaxed text-foreground/90">{q.idealAnswer}</p>
                {q.suggestion?.opener && (
                  <p className="mt-4 rounded-xl border border-border bg-secondary/40 p-3 text-sm italic">“{q.suggestion.opener}”</p>
                )}
              </div>
              <div className="mt-6 grid grid-cols-2 gap-3">
                <button onClick={() => grade(false)} className="flex h-12 items-center justify-center gap-2 rounded-xl border border-destructive/40 text-destructive">
                  <ThumbsDown className="size-4" />
                  {t.bank.didnt}
                </button>
                <button onClick={() => grade(true)} className="flex h-12 items-center justify-center gap-2 rounded-xl bg-success/90 font-semibold text-black">
                  <ThumbsUp className="size-4" />
                  {t.bank.knew}
                </button>
              </div>
            </>
          ) : (
            <button
              onClick={() => setRevealed(true)}
              className="mt-8 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary font-semibold text-primary-foreground"
            >
              <Eye className="size-4" />
              {t.bank.reveal}
            </button>
          )}
        </section>
      )}
    </div>
  );
}

function rank(q: QuestionRecord) {
  const help = { guided: 3, read: 2, oriented: 1, independent: 0 }[q.helpLevel];
  return help * 100 + (100 - (q.score ?? 50));
}
