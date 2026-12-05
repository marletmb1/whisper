"use client";

import { useState } from "react";
import { Loader2, Mail, MailCheck } from "lucide-react";
import { AuthCard, authButton, authField } from "@/components/auth/auth-card";
import { useT } from "@/lib/i18n/useT";
import { authClient } from "@/lib/auth-client";

export default function ForgotPasswordPage() {
  const t = useT();
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setState("sending");
    await authClient.requestPasswordReset({ email, redirectTo: `${window.location.origin}/reset-password` });
    // Mismo mensaje exista o no la cuenta (no revelamos qué correos están registrados).
    setState("sent");
  }

  return (
    <AuthCard title={t.auth.forgotTitle} subtitle={t.auth.forgotBody} back={{ href: "/signin", label: t.auth.backToSignIn }}>
      {state === "sent" ? (
        <div className="mt-5 flex items-start gap-3 rounded-xl border border-success/30 bg-success/10 p-3.5 text-sm">
          <MailCheck className="mt-0.5 size-5 shrink-0 text-success" />
          <div>
            <p className="text-foreground/90">{t.auth.resetSent}</p>
            <p className="mt-1.5 text-xs text-muted-foreground">{t.auth.checkSpam}</p>
          </div>
        </div>
      ) : (
        <form onSubmit={submit} className="mt-5 space-y-3">
          <label className="block space-y-2">
            <span className="cc-label">{t.auth.email}</span>
            <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className={authField} />
          </label>
          <button disabled={state === "sending"} className={authButton}>
            {state === "sending" ? <Loader2 className="size-4 animate-spin" /> : <Mail className="size-4" />}
            {t.auth.sendReset}
          </button>
        </form>
      )}
    </AuthCard>
  );
}
