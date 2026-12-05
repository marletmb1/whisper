import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Brand } from "@/components/layout/brand";

export const authField =
  "h-11 w-full rounded-xl border border-border bg-secondary/40 px-3.5 text-base focus:border-primary/60 focus:outline-none";

export const authButton =
  "flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary font-semibold text-primary-foreground disabled:opacity-60";

export function AuthCard({
  title,
  subtitle,
  back,
  children,
}: {
  title: string;
  subtitle?: string;
  back: { href: string; label: string };
  children: React.ReactNode;
}) {
  return (
    <main className="grid min-h-dvh place-items-center px-4 py-10">
      <div className="w-full max-w-sm">
        <Link href={back.href} className="mb-8 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" />
          {back.label}
        </Link>
        <div className="cc-card p-6">
          <Brand />
          <h1 className="mt-6 text-2xl font-bold">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-muted-foreground text-pretty">{subtitle}</p>}
          {children}
        </div>
      </div>
    </main>
  );
}
