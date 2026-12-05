"use client";

import Link from "next/link";
import { Archive, ChevronRight, Loader2, LogIn } from "lucide-react";
import { EmptyState, PageTitle } from "@/components/shared/page-title";
import { useT } from "@/lib/i18n/useT";
import { useDeleteSession, useSessions } from "@/lib/store/queries";
import { DeleteButton } from "@/components/shared/delete-button";
import { useAuth } from "@/components/providers";

export default function SessionsPage() {
  const t = useT();
  const email = useAuth((s) => s.email);
  const { data, isLoading } = useSessions();
  const del = useDeleteSession();

  return (
    <div className="mx-auto max-w-[840px]">
      <PageTitle title={t.sessions.title} subtitle={t.sessions.subtitle} />
      {!email && (
        <Link href="/signin" className="cc-card mb-4 flex items-center gap-2.5 px-4 py-3 text-sm text-foreground/90 hover:border-primary/40">
          <LogIn className="size-4 text-primary" />
          {t.sessions.signInHint}
        </Link>
      )}
      <section className="cc-card">
        {isLoading ? (
          <Loader2 className="mx-auto my-12 size-5 animate-spin text-muted-foreground" />
        ) : !data?.length ? (
          <EmptyState icon={<Archive className="size-5" />} text={t.sessions.empty} />
        ) : (
          <ul className="divide-y divide-border">
            {data.map((s) => (
              <li key={s.id} className="flex items-center gap-1 pr-2 transition-colors hover:bg-secondary/30 sm:pr-3">
                <Link href={`/debrief?id=${s.id}`} className="flex min-w-0 flex-1 items-center gap-4 px-4 py-4 sm:px-5">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{s.setup.role || "—"}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {new Date(s.startedAt).toLocaleString()} · {t.setup.seniorities[s.setup.seniority]} · {t.setup.rounds[s.setup.roundType]}
                    </p>
                  </div>
                  <span className="font-mono text-xs text-muted-foreground">
                    {s.questionIds.length} {t.debrief.questions.toLowerCase()}
                  </span>
                  <ChevronRight className="size-4 text-muted-foreground" />
                </Link>
                <DeleteButton
                  compact
                  title={t.common.deleteSessionHint}
                  successMessage={t.common.sessionDeleted}
                  onDelete={() => del.mutateAsync(s.id)}
                />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
