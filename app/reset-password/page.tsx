"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { KeyRound, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { AuthCard, authButton, authField } from "@/components/auth/auth-card";
import { useT } from "@/lib/i18n/useT";
import { authClient } from "@/lib/auth-client";
import { cn } from "@/lib/utils";

function ResetForm() {
  const t = useT();
  const router = useRouter();
  const params = useSearchParams();
  const token = params.get("token");
  const linkError = params.get("error");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  if (!token || linkError) {
    return (
      <AuthCard title={t.auth.forgotTitle} back={{ href: "/signin", label: t.auth.backToSignIn }}>
        <p className="mt-5 rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">{t.auth.invalidLink}</p>
        <Link href="/forgot-password" className={cn(authButton, "mt-4")}>
          {t.auth.sendReset}
        </Link>
      </AuthCard>
    );
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (password !== confirm) return setError(t.auth.mismatch);
    setPending(true);
    setError("");
    const { error } = await authClient.resetPassword({ newPassword: password, token: token! });
    setPending(false);
    if (error) return setError(error.code === "INVALID_TOKEN" ? t.auth.invalidLink : (error.message ?? "Error"));
    toast.success(t.auth.resetDone);
    router.push("/signin");
  }

  return (
    <AuthCard title={t.auth.forgotTitle} back={{ href: "/signin", label: t.auth.backToSignIn }}>
      <form onSubmit={submit} className="mt-5 space-y-3">
        <label className="block space-y-2">
          <span className="cc-label">{t.auth.newPassword}</span>
          <input type="password" required minLength={8} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} className={authField} />
          <span className="text-xs text-muted-foreground">{t.auth.passwordHint}</span>
        </label>
        <label className="block space-y-2">
          <span className="cc-label">{t.auth.confirmPassword}</span>
          <input type="password" required minLength={8} autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} className={authField} />
        </label>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <button disabled={pending} className={authButton}>
          {pending ? <Loader2 className="size-4 animate-spin" /> : <KeyRound className="size-4" />}
          {t.auth.savePassword}
        </button>
      </form>
    </AuthCard>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense>
      <ResetForm />
    </Suspense>
  );
}
