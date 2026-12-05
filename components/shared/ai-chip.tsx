"use client";

import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, ChevronDown, Cpu } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/useT";
import { usePrefs } from "@/lib/store/prefs";
import { useAuth } from "@/components/providers";
import type { AiModel } from "@/lib/types";

export type AiOption = { provider: string; model: string; fastModel: string; gateway: string | null; netlify?: boolean };

export type Health = {
  ai: ({ configured: true } & AiOption & { available: AiOption[] }) | { configured: false; error: string; available: AiOption[] };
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
  "anthropic-netlify": "Claude",
  openai: "OpenAI",
  deepseek: "DeepSeek",
  "openai-compatible": "Compatible",
};

export const providerName = (provider: string) => PROVIDER_NAME[provider] ?? provider;
const optionName = (o: AiOption) => (o.provider === "openai-compatible" && o.gateway ? o.gateway : providerName(o.provider));

/** Marca "Netlify" cuando las llamadas pasan por el AI Gateway de Netlify. */
function NetlifyBadge({ className }: { className?: string }) {
  const t = useT();
  return (
    <span
      title={t.ai.viaNetlify}
      className={cn("inline-flex shrink-0 items-center rounded-full bg-[#32e6e2]/15 px-1.5 py-px font-mono text-[9px] tracking-wide text-[#32e6e2] uppercase", className)}
    >
      Netlify
    </span>
  );
}

/**
 * Proveedor que se usará de verdad: el elegido si hay sesión y está disponible;
 * si no, el de por defecto (lo mismo que decide el servidor).
 */
export function useAiChoice() {
  const { data } = useHealth();
  const signedIn = Boolean(useAuth((s) => s.email));
  const choice = usePrefs((s) => s.setup.aiProvider);
  const ai = data?.ai;
  const available = ai?.available ?? [];
  const def = ai?.configured ? available.find((a) => a.provider === ai.provider) ?? null : null;
  const chosen = signedIn && choice ? available.find((a) => a.provider === choice) ?? null : null;
  return { loaded: Boolean(data), ai, available, def, active: chosen ?? def, signedIn, canChoose: signedIn && available.length > 1 };
}

/** Guarda el proveedor elegido (vacío = volver al de por defecto). */
function useChooseProvider() {
  const t = useT();
  return (o: AiOption, isDefault: boolean) => {
    const prefs = usePrefs.getState();
    prefs.saveSetup({ ...prefs.setup, aiProvider: isDefault ? undefined : o.provider });
    toast.success(`${t.ai.changed} ${optionName(o)} · ${o.model}`);
  };
}

const chip =
  "inline-flex max-w-full min-w-0 items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[11px] leading-none";

function ProviderList({ onPick }: { onPick?: () => void }) {
  const t = useT();
  const { available, def, active } = useAiChoice();
  const choose = useChooseProvider();
  const bothClaude = available.some((a) => a.provider === "anthropic") && available.some((a) => a.provider === "anthropic-netlify");
  return (
    <ul role="listbox" aria-label={t.ai.provider} className="space-y-1">
      {available.map((o) => {
        const selected = active?.provider === o.provider;
        const isDefault = def?.provider === o.provider;
        return (
          <li key={o.provider}>
            <button
              type="button"
              role="option"
              aria-selected={selected}
              onClick={() => {
                if (!selected) choose(o, isDefault);
                onPick?.();
              }}
              className={cn(
                "flex w-full items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition-colors",
                selected ? "border-primary/60 bg-primary/10" : "border-border hover:border-foreground/30",
              )}
            >
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5 text-sm text-foreground">
                  {optionName(o)}
                  {bothClaude && o.provider === "anthropic" && <span className="text-[10px] text-muted-foreground">· {t.ai.ownKey}</span>}
                  {isDefault && <span className="text-[10px] text-muted-foreground">· {t.ai.default}</span>}
                  {o.netlify && <NetlifyBadge className="ml-auto" />}
                </span>
                <span className="block truncate font-mono text-[11px] text-muted-foreground">
                  {o.model}
                  {o.fastModel !== o.model && ` · ${o.fastModel}`}
                </span>
              </span>
              {selected && <Check className="size-4 shrink-0 text-primary" />}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** Chip con el proveedor y modelo activos; con sesión y varios proveedores, abre un selector. */
export function AiChip({ className, side = "top" }: { className?: string; side?: "top" | "bottom" }) {
  const t = useT();
  const { loaded, ai, active, canChoose } = useAiChoice();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!loaded || !ai) return null;

  if (!active) {
    return (
      <span title={ai.configured ? undefined : ai.error} className={cn(chip, "border-destructive/40 text-destructive", className)}>
        <span className="size-1.5 shrink-0 rounded-full bg-destructive" />
        {t.ai.off}
      </span>
    );
  }

  const name = optionName(active);
  const title = `${name} · ${active.netlify ? t.ai.viaNetlify : t.ai.direct}\n${t.ai.main}: ${active.model}\n${t.ai.fast}: ${active.fastModel}`;
  const content = (
    <>
      <span className="size-1.5 shrink-0 rounded-full bg-success shadow-[0_0_6px] shadow-success/70" />
      {/* "deepseek-v4-pro" ya dice el proveedor; "gpt-5" no: ahí se antepone. */}
      {!active.model.toLowerCase().includes(name.toLowerCase()) && <span className="shrink-0 text-foreground/80">{name}</span>}
      <span className="truncate text-foreground/80">{active.model}</span>
    </>
  );

  // Debajo del chip, para que el nombre del modelo no se corte.
  const netlifyNote = active.netlify && (
    <span title={t.ai.viaNetlify} className="mt-1 flex items-center gap-1 px-1 font-mono text-[10px] text-[#32e6e2]">
      <span aria-hidden>↳</span>
      {t.ai.viaNetlifyShort}
    </span>
  );

  if (!canChoose) {
    return (
      <div className={cn("flex max-w-full flex-col items-start", className)}>
        <span title={title} aria-label={title.replaceAll("\n", " · ")} className={cn(chip, "border-border text-muted-foreground")}>
          {content}
        </span>
        {netlifyNote}
      </div>
    );
  }

  return (
    <div ref={ref} className={cn("relative flex max-w-full flex-col items-start", className)}>
      <button
        type="button"
        title={title}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={cn(chip, "border-border text-muted-foreground transition-colors hover:border-primary/50 aria-expanded:border-primary/60")}
      >
        {content}
        <ChevronDown className={cn("size-3 shrink-0 transition-transform", open && "rotate-180")} />
      </button>
      {netlifyNote}
      {open && (
        <div
          className={cn(
            "absolute left-0 z-50 w-64 max-w-[calc(100vw-2rem)] rounded-2xl border border-border bg-popover p-2 shadow-xl shadow-black/40",
            side === "top" ? "bottom-full mb-2" : "top-full mt-2",
          )}
        >
          <div className="cc-label px-1.5 pt-1 pb-2">{t.ai.provider}</div>
          <ProviderList onPick={() => setOpen(false)} />
        </div>
      )}
    </div>
  );
}

/** Selector para la página Setup. */
export function AiProviderPicker() {
  const t = useT();
  const { loaded, available, signedIn } = useAiChoice();
  if (!loaded || available.length === 0) return null;
  return (
    <section className="cc-card mt-4 p-5">
      <h2 className="cc-label mb-3 flex items-center gap-2">
        <Cpu className="size-3.5" />
        {t.ai.provider}
      </h2>
      {!signedIn ? (
        <p className="text-sm text-muted-foreground">{t.ai.signInToChoose}</p>
      ) : available.length < 2 ? (
        <p className="text-sm text-muted-foreground">{t.ai.only}</p>
      ) : (
        <ProviderList />
      )}
    </section>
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
