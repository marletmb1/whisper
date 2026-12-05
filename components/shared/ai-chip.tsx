"use client";

import { useQuery } from "@tanstack/react-query";
import { Cpu } from "lucide-react";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/useT";
import type { AiModel } from "@/lib/types";

export type Health = {
  ai:
    | { configured: true; provider: string; model: string; fastModel: string; gateway: string | null }
    | { configured: false; error: string };
  stt: boolean;
  database: boolean;
};

/** Estado de /api/health, compartido (una sola petición por carga). */
export function useHealth() {
  return useQuery<Health>({
    queryKey: ["health"],
    queryFn: () => fetch("/api/health").then((r) => r.json()),
    staleTime: Infinity,
  });
}

const PROVIDER_NAME: Record<string, string> = {
  anthropic: "Claude",
  openai: "OpenAI",
  deepseek: "DeepSeek",
  "openai-compatible": "Compatible",
};

export const providerName = (provider: string) => PROVIDER_NAME[provider] ?? provider;

const chip =
  "inline-flex max-w-full min-w-0 items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[11px] leading-none";

/** Chip con el proveedor y modelo activos. */
export function AiChip({ className }: { className?: string }) {
  const t = useT();
  const { data } = useHealth();
  if (!data) return null;
  const ai = data.ai;

  if (!ai.configured) {
    return (
      <span title={ai.error} className={cn(chip, "border-destructive/40 text-destructive", className)}>
        <span className="size-1.5 shrink-0 rounded-full bg-destructive" />
        {t.ai.off}
      </span>
    );
  }

  const name = ai.provider === "openai-compatible" && ai.gateway ? ai.gateway : providerName(ai.provider);
  const title = `${name}\n${t.ai.main}: ${ai.model}\n${t.ai.fast}: ${ai.fastModel}`;
  return (
    <span title={title} aria-label={title.replaceAll("\n", " · ")} className={cn(chip, "border-border text-muted-foreground", className)}>
      <span className="size-1.5 shrink-0 rounded-full bg-success shadow-[0_0_6px] shadow-success/70" />
      {/* "deepseek-v4-pro" ya dice el proveedor; "gpt-5" no: ahí se antepone. */}
      {!ai.model.toLowerCase().includes(name.toLowerCase()) && <span className="shrink-0 text-foreground/80">{name}</span>}
      <span className="truncate text-foreground/80">{ai.model}</span>
    </span>
  );
}

/** Chip pequeño para el modelo que respondió una pregunta del banco. */
export function ModelTag({ ai, className }: { ai: AiModel | null | undefined; className?: string }) {
  const t = useT();
  if (!ai) return null;
  return (
    <span
      title={`${t.ai.answeredBy}: ${providerName(ai.provider)} · ${ai.model}`}
      className={cn(chip, "gap-1 border-border/70 px-2 py-0.5 text-[10px] text-muted-foreground", className)}
    >
      <Cpu className="size-3 shrink-0" />
      <span className="truncate">{ai.model}</span>
    </span>
  );
}
