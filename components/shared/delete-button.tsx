"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/useT";

/**
 * Botón de borrar con confirmación en el mismo botón:
 * primer clic → "¿Borrar?" (3 s para confirmar), segundo clic → borra.
 */
export function DeleteButton({
  onDelete,
  successMessage,
  title,
  compact = false,
  className,
}: {
  onDelete: () => Promise<unknown>;
  successMessage: string;
  title?: string;
  compact?: boolean;
  className?: string;
}) {
  const t = useT();
  const [state, setState] = useState<"idle" | "confirm" | "deleting">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  async function click(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (state === "deleting") return;
    if (state === "idle") {
      setState("confirm");
      timer.current = setTimeout(() => setState("idle"), 3000);
      return;
    }
    if (timer.current) clearTimeout(timer.current);
    setState("deleting");
    try {
      await onDelete();
      toast.success(successMessage);
    } catch (err) {
      console.error(err);
      toast.error(t.common.deleteFailed);
      setState("idle");
    }
  }

  const label = state === "confirm" ? t.common.confirmDelete : state === "deleting" ? t.common.deleting : t.common.delete;
  return (
    <button
      type="button"
      onClick={click}
      title={title ?? t.common.delete}
      aria-label={compact && state === "idle" ? t.common.delete : undefined}
      aria-live="polite"
      className={cn(
        "inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg border px-2.5 text-xs transition-colors",
        state === "idle" && "border-transparent text-muted-foreground hover:border-destructive/40 hover:text-destructive",
        state === "confirm" && "border-destructive/60 bg-destructive/15 font-semibold text-destructive",
        state === "deleting" && "border-border text-muted-foreground",
        className,
      )}
    >
      {state === "deleting" ? <Loader2 className="size-3.5 animate-spin" /> : <Trash2 className="size-3.5" />}
      {(!compact || state !== "idle") && <span>{label}</span>}
    </button>
  );
}
