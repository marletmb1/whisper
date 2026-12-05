"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Archive, Gauge, Languages, Library, LogIn, LogOut, Radio, SlidersHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/useT";
import { usePrefs } from "@/lib/store/prefs";
import { useAuth } from "@/components/providers";
import { authClient } from "@/lib/auth-client";
import { AiChip } from "@/components/shared/ai-chip";
import { Brand } from "./brand";

const ITEMS = [
  { href: "/live", key: "live", icon: Radio },
  { href: "/setup", key: "setup", icon: SlidersHorizontal },
  { href: "/debrief", key: "debrief", icon: Gauge },
  { href: "/sessions", key: "sessions", icon: Archive },
  { href: "/bank", key: "bank", icon: Library },
] as const;

function useActive() {
  const path = usePathname();
  return (href: string) => path === href || path.startsWith(`${href}/`);
}

export function LangToggle() {
  const lang = usePrefs((s) => s.uiLang);
  const setLang = usePrefs((s) => s.setUiLang);
  return (
    <button
      type="button"
      onClick={() => setLang(lang === "en" ? "es" : "en")}
      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border px-2.5 font-mono text-xs text-muted-foreground transition-colors hover:text-foreground"
      aria-label="Switch interface language"
    >
      <Languages className="size-3.5" />
      {lang.toUpperCase()}
    </button>
  );
}

export function AuthButton() {
  const t = useT();
  const email = useAuth((s) => s.email);
  if (email) {
    return (
      <button
        type="button"
        onClick={() => void authClient.signOut()}
        title={email}
        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border px-3 text-xs text-muted-foreground transition-colors hover:text-foreground"
      >
        <LogOut className="size-3.5" />
        {t.signOut}
      </button>
    );
  }
  return (
    <Link
      href="/signin"
      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border px-3 text-xs text-foreground/90 transition-colors hover:border-primary/50"
    >
      <LogIn className="size-3.5" />
      {t.signIn}
    </Link>
  );
}

export function Sidebar() {
  const t = useT();
  const active = useActive();
  return (
    <aside className="sticky top-0 hidden h-dvh w-[clamp(200px,15vw,240px)] shrink-0 flex-col border-r border-sidebar-border bg-sidebar/80 md:flex">
      <div className="px-5 pt-5 pb-6">
        <Brand />
      </div>
      <nav className="flex flex-col gap-1.5 px-2.5">
        {ITEMS.map(({ href, key, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            data-active={active(href)}
            className={cn(
              "flex h-12 items-center gap-3 rounded-xl border border-transparent px-3.5 text-sm text-muted-foreground transition-colors hover:text-foreground",
              "data-[active=true]:border-foreground/80 data-[active=true]:text-primary",
            )}
          >
            <Icon className="size-4" />
            {t.nav[key]}
          </Link>
        ))}
      </nav>
      <div className="mt-auto border-t border-sidebar-border px-3 pt-3 pb-4">
        <AiChip className="mb-3" />
        <div className="flex items-center justify-between gap-2">
          <LangToggle />
          <AuthButton />
        </div>
        <p className="mt-3 px-1 text-[10px] text-muted-foreground/70">{t.tagline}</p>
      </div>
    </aside>
  );
}

export function MobileHeader() {
  return (
    <header className="sticky top-0 z-30 flex items-center justify-between border-b border-border bg-background/85 px-4 pt-[max(env(safe-area-inset-top),0.75rem)] pb-3 backdrop-blur md:hidden">
      <Brand />
      <div className="flex items-center gap-2">
        <LangToggle />
        <AuthButton />
      </div>
    </header>
  );
}

export function BottomTabs() {
  const t = useT();
  const active = useActive();
  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-border bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
      {ITEMS.map(({ href, key, icon: Icon }) => (
        <Link
          key={href}
          href={href}
          data-active={active(href)}
          className="flex flex-col items-center gap-1 border border-transparent py-2.5 text-[10px] text-muted-foreground select-none [-webkit-tap-highlight-color:transparent] data-[active=true]:rounded-t-lg data-[active=true]:border-foreground/70 data-[active=true]:text-primary"
        >
          <Icon className="size-5" />
          {t.nav[key]}
        </Link>
      ))}
    </nav>
  );
}
