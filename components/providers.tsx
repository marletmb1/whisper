"use client";

import { QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { create } from "zustand";
import { toast } from "sonner";
import { Toaster } from "@/components/ui/sonner";
import { authClient } from "@/lib/auth-client";
import { migrateLocalToCloud, setSignedIn } from "@/lib/store/repo";
import { usePrefs } from "@/lib/store/prefs";
import { SetupSchema } from "@/lib/types";

export const useAuth = create<{ email: string | null; name: string | null; ready: boolean }>(() => ({
  email: null,
  name: null,
  ready: false,
}));

function AuthSync() {
  const qc = useQueryClient();
  const { data, isPending } = authClient.useSession();
  const lastEmail = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    if (isPending) return;
    const email = data?.user.email ?? null;
    if (email === lastEmail.current) return;
    lastEmail.current = email;
    setSignedIn(Boolean(email));
    useAuth.setState({ email, name: data?.user.name ?? null, ready: true });

    void (async () => {
      if (email) {
        try {
          const n = await migrateLocalToCloud();
          if (n) toast.success(`${n} session(s) synced to your account`);
        } catch (e) {
          console.error(e);
          toast.error("Could not sync this device's sessions");
        }
        // Trae los ajustes guardados en la cuenta.
        try {
          const res = await fetch("/api/data/setup");
          const parsed = SetupSchema.safeParse(res.ok ? await res.json() : null);
          if (parsed.success) usePrefs.getState().saveSetup(parsed.data);
        } catch {
          /* se quedan los locales */
        }
      }
      await qc.invalidateQueries();
    })();
  }, [data, isPending, qc]);
  return null;
}

/** Guarda los ajustes en la cuenta cada vez que cambian (si hay sesión). */
function SetupSync() {
  useEffect(
    () =>
      usePrefs.subscribe((s, prev) => {
        if (s.setup === prev.setup || !useAuth.getState().email) return;
        void fetch("/api/data/setup", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(s.setup),
        }).catch(() => undefined);
      }),
    [],
  );
  return null;
}

function LangSync() {
  const lang = usePrefs((s) => s.uiLang);
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  return null;
}

function ServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch((e) => console.error("SW registration failed", e));
    }
  }, []);
  return null;
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { staleTime: 10_000 } } }));
  return (
    <QueryClientProvider client={client}>
      <AuthSync />
      <SetupSync />
      <LangSync />
      <ServiceWorker />
      {children}
      <Toaster position="top-center" />
    </QueryClientProvider>
  );
}
