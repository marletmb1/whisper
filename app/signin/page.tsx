"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, LogIn, MailCheck, RotateCw, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { AuthCard, authButton, authField } from "@/components/auth/auth-card";
import { useT } from "@/lib/i18n/useT";
import { authClient } from "@/lib/auth-client";
import { cn } from "@/lib/utils";

export default function SignInPage() {
  const t = useT();
  const router = useRouter();
  const [mode, setMode] = useState<"in" | "up" | "verify">("in");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setError("");
    if (mode === "up") {
      const { error } = await authClient.signUp.email({
        name: name.trim() || email.split("@")[0],
        email,
        password,
        callbackURL: "/sessions",
      });
      setPending(false);
      if (error) return setError(error.message ?? "Error");
      setMode("verify");
      return;
    }
    const { data, error } = await authClient.signIn.email({ email, password, callbackURL: "/sessions" });
    setPending(false);
    if (error) {
      if (error.code === "EMAIL_NOT_VERIFIED") {
        // Better Auth ya reenvió el enlace (sendOnSignIn).
        toast.info(t.auth.notVerified);
        setMode("verify");
        return;
      }
      return setError(error.message ?? "Error");
    }
    toast.success(`${t.auth.welcome}, ${data?.user.name ?? ""}`);
    router.push("/sessions");
  }

  async function resend() {
    setPending(true);
    const { error } = await authClient.sendVerificationEmail({ email, callbackURL: "/sessions" });
    setPending(false);
    if (error) toast.error(error.message ?? "Error");
    else toast.success(t.auth.resent);
  }

  if (mode === "verify") {
    return (
      <AuthCard title={t.auth.checkTitle} back={{ href: "/live", label: t.nav.live }}>
        <div className="mt-5 flex items-start gap-3 rounded-xl border border-success/30 bg-success/10 p-3.5 text-sm">
          <MailCheck className="mt-0.5 size-5 shrink-0 text-success" />
          <div>
            <p className="text-foreground/90">{t.auth.checkBody.replace("{email}", email)}</p>
            <p className="mt-1.5 text-xs text-muted-foreground">{t.auth.checkSpam}</p>
          </div>
        </div>
        <button type="button" onClick={resend} disabled={pending} className={cn(authButton, "mt-4 border border-border bg-transparent text-foreground hover:border-primary/50")}>
          {pending ? <Loader2 className="size-4 animate-spin" /> : <RotateCw className="size-4" />}
          {t.auth.resend}
        </button>
        <button type="button" onClick={() => setMode("in")} className="mt-4 w-full text-center text-sm text-muted-foreground hover:text-foreground">
          {t.auth.backToSignIn}
        </button>
      </AuthCard>
    );
  }

  return (
    <AuthCard title={mode === "up" ? t.auth.titleUp : t.auth.title} subtitle={t.auth.subtitle} back={{ href: "/live", label: t.nav.live }}>
      <form onSubmit={submit} className="mt-5 space-y-3">
        {mode === "up" && (
          <label className="block space-y-2">
            <span className="cc-label">{t.auth.name}</span>
            <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" className={authField} />
          </label>
        )}
        <label className="block space-y-2">
          <span className="cc-label">{t.auth.email}</span>
          <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className={authField} />
        </label>
        <label className="block space-y-2">
          <span className="flex items-center justify-between">
            <span className="cc-label">{t.auth.password}</span>
            {mode === "in" && (
              <Link href="/forgot-password" className="text-xs text-muted-foreground hover:text-primary">
                {t.auth.forgot}
              </Link>
            )}
          </span>
          <input
            type="password"
            required
            minLength={8}
            autoComplete={mode === "up" ? "new-password" : "current-password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={authField}
          />
          {mode === "up" && <span className="text-xs text-muted-foreground">{t.auth.passwordHint}</span>}
        </label>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <button disabled={pending} className={authButton}>
          {pending ? <Loader2 className="size-4 animate-spin" /> : mode === "up" ? <UserPlus className="size-4" /> : <LogIn className="size-4" />}
          {mode === "up" ? t.auth.submitUp : t.auth.submit}
        </button>
      </form>
      <button
        type="button"
        onClick={() => {
          setMode(mode === "in" ? "up" : "in");
          setError("");
        }}
        className="mt-4 w-full text-center text-sm text-muted-foreground hover:text-foreground"
      >
        {mode === "in" ? t.auth.toggleUp : t.auth.toggleIn}
      </button>
    </AuthCard>
  );
}
