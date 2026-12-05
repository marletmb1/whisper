"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { repo } from "./repo";
import { useAuth } from "@/components/providers";
import type { QuestionRecord, SessionRecord } from "@/lib/types";

/** La clave incluye el usuario para no mezclar datos locales y de la nube. */
function useScope() {
  return useAuth((s) => s.email ?? "local");
}

export function useSessions() {
  const scope = useScope();
  const ready = useAuth((s) => s.ready);
  return useQuery({ queryKey: ["sessions", scope], queryFn: () => repo().listSessions(), enabled: ready });
}

export function useSession(id: string | null) {
  const scope = useScope();
  const ready = useAuth((s) => s.ready);
  return useQuery({
    queryKey: ["session", scope, id],
    queryFn: () => (id ? repo().getSession(id) : null),
    enabled: ready && Boolean(id),
  });
}

export function useQuestions() {
  const scope = useScope();
  const ready = useAuth((s) => s.ready);
  return useQuery({ queryKey: ["questions", scope], queryFn: () => repo().listQuestions(), enabled: ready });
}

export function useSaveQuestion() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (q: QuestionRecord) => repo().saveQuestion(q),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["questions"] }),
  });
}

/** Tras borrar, refresca listas, sesión abierta y banco. */
function useInvalidateAll() {
  const qc = useQueryClient();
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ["sessions"] }),
      qc.invalidateQueries({ queryKey: ["session"] }),
      qc.invalidateQueries({ queryKey: ["questions"] }),
    ]);
}

export function useDeleteSession() {
  const invalidate = useInvalidateAll();
  return useMutation({ mutationFn: (id: string) => repo().deleteSession(id), onSuccess: invalidate });
}

export function useDeleteQuestion() {
  const invalidate = useInvalidateAll();
  return useMutation({ mutationFn: (id: string) => repo().deleteQuestion(id), onSuccess: invalidate });
}

export function useSaveSession() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (s: SessionRecord) => repo().saveSession(s),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["sessions"] }).then(() => qc.invalidateQueries({ queryKey: ["session"] })),
  });
}
