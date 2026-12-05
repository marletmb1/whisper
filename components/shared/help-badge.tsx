"use client";

import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/useT";
import type { HelpLevel } from "@/lib/types";

const TONE: Record<HelpLevel, string> = {
  independent: "border-success/40 text-success",
  oriented: "border-info/40 text-info",
  read: "border-primary/40 text-primary",
  guided: "border-destructive/40 text-destructive",
};

export function HelpBadge({ level }: { level: HelpLevel }) {
  const t = useT();
  return (
    <span className={cn("inline-flex shrink-0 rounded-full border px-2 py-0.5 text-[11px]", TONE[level])}>{t.help[level]}</span>
  );
}

export function ScorePill({ score }: { score: number | null }) {
  if (score === null) return <span className="font-mono text-sm text-muted-foreground">—</span>;
  const tone = score >= 80 ? "text-success" : score >= 60 ? "text-primary" : "text-destructive";
  return <span className={cn("font-mono text-lg font-bold tabular-nums", tone)}>{score}</span>;
}
