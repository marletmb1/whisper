"use client";

import { useEffect, useState } from "react";
import { BookOpen, LifeBuoy, Mic, Save, ScanEye } from "lucide-react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { PageTitle } from "@/components/shared/page-title";
import { AiProviderPicker } from "@/components/shared/ai-chip";
import { useT } from "@/lib/i18n/useT";
import { usePrefs } from "@/lib/store/prefs";
import { ROUND_TYPES, SENIORITIES, type Setup } from "@/lib/types";

export default function SetupPage() {
  const t = useT();
  const saved = usePrefs((s) => s.setup);
  const saveSetup = usePrefs((s) => s.saveSetup);
  const [form, setForm] = useState<Setup>(saved);
  // Recarga el formulario cuando cambia el setup guardado (p. ej. al traerlo de la
  // nube), pero no por elegir proveedor de IA: eso borraría cambios sin guardar.
  const savedKey = JSON.stringify({ ...saved, aiProvider: undefined });
  useEffect(() => setForm((f) => ({ ...f, ...(JSON.parse(savedKey) as Omit<Setup, "aiProvider">) })), [savedKey]);

  const up = <K extends keyof Setup>(k: K, v: Setup[K]) => setForm((f) => ({ ...f, [k]: v }));

  return (
    <div className="mx-auto max-w-[840px]">
      <PageTitle title={t.setup.title} subtitle={t.setup.subtitle} />

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="cc-card space-y-5 p-5">
          <label className="block space-y-2.5">
            <span className="cc-label">{t.setup.role}</span>
            <Input
              value={form.role}
              onChange={(e) => up("role", e.target.value)}
              placeholder={t.setup.rolePh}
              className="h-11 rounded-xl bg-secondary/40"
            />
          </label>
          <label className="block space-y-2.5">
            <span className="cc-label">{t.setup.stack}</span>
            <Input
              value={form.stack}
              onChange={(e) => up("stack", e.target.value)}
              placeholder={t.setup.stackPh}
              className="h-11 rounded-xl bg-secondary/40"
            />
          </label>
        </section>

        <section className="cc-card space-y-5 p-5">
          <fieldset className="space-y-2.5">
            <legend className="cc-label mb-2.5">{t.setup.seniority}</legend>
            <div className="flex flex-wrap gap-2">
              {SENIORITIES.map((s) => (
                <button key={s} type="button" className="cc-chip" data-active={form.seniority === s} onClick={() => up("seniority", s)}>
                  {t.setup.seniorities[s]}
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend className="cc-label mb-2.5">{t.setup.round}</legend>
            <div className="flex flex-wrap gap-2">
              {ROUND_TYPES.map((r) => (
                <button key={r} type="button" className="cc-chip" data-active={form.roundType === r} onClick={() => up("roundType", r)}>
                  {t.setup.rounds[r]}
                </button>
              ))}
            </div>
          </fieldset>
        </section>
      </div>

      <section className="cc-card mt-4 space-y-5 p-5">
        <fieldset>
          <legend className="cc-label mb-2.5">{t.setup.lang}</legend>
          <div className="flex gap-2">
            <button type="button" className="cc-chip" data-active={form.answerLang === "en"} onClick={() => up("answerLang", "en")}>
              🇬🇧 English
            </button>
            <button type="button" className="cc-chip" data-active={form.answerLang === "es"} onClick={() => up("answerLang", "es")}>
              🇪🇸 Español
            </button>
          </div>
        </fieldset>

        <label className="flex cursor-pointer items-center gap-3 text-sm">
          <Switch checked={form.autoSuggest} onCheckedChange={(v) => up("autoSuggest", v)} />
          {t.setup.autoSuggest}
        </label>
        <label className="flex cursor-pointer items-center gap-3 text-sm">
          <Switch checked={form.scoreAnswers} onCheckedChange={(v) => up("scoreAnswers", v)} />
          {t.setup.score}
        </label>

        <button
          type="button"
          onClick={() => {
            // El proveedor se guarda al elegirlo; aquí no se pisa con un valor viejo del formulario.
            saveSetup({ ...form, aiProvider: usePrefs.getState().setup.aiProvider });
            toast.success(t.setup.saved);
          }}
          className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary font-semibold text-primary-foreground transition-[filter,transform] hover:brightness-105 active:scale-[0.99]"
        >
          <Save className="size-4" />
          {t.setup.save}
        </button>
      </section>

      <AiProviderPicker />

      <section className="cc-card mt-4 p-5">
        <h2 className="cc-label mb-4">{t.setup.how}</h2>
        <ol className="space-y-4">
          {[
            { icon: Mic, text: t.setup.how1 },
            { icon: ScanEye, text: t.setup.how2 },
            { icon: LifeBuoy, text: t.setup.how3 },
          ].map(({ icon: Icon, text }, i) => (
            <li key={i} className="flex gap-3">
              <div className="grid size-8 shrink-0 place-items-center rounded-lg border border-border bg-secondary/40 text-primary">
                <Icon className="size-4" />
              </div>
              <div>
                <div className="font-mono text-[10px] text-muted-foreground">0{i + 1}</div>
                <p className="text-sm text-foreground/90">{text}</p>
              </div>
            </li>
          ))}
        </ol>
        <p className="mt-5 flex items-start gap-2 rounded-xl border border-border bg-secondary/30 p-3 text-xs text-muted-foreground">
          <BookOpen className="mt-px size-3.5 shrink-0 text-info" />
          {t.setup.note}
        </p>
      </section>
    </div>
  );
}
