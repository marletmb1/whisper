import { AudioLines } from "lucide-react";

export function Brand() {
  return (
    <div className="flex items-center gap-2.5">
      <div className="grid size-9 place-items-center rounded-xl bg-primary text-primary-foreground shadow-[0_0_24px_-6px] shadow-primary/60">
        <AudioLines className="size-5" strokeWidth={2.4} />
      </div>
      <div className="leading-none">
        <div className="text-[15px] font-bold tracking-tight text-foreground">CodeCue</div>
        <div className="mt-1 font-mono text-[9px] uppercase tracking-[0.28em] text-muted-foreground">Whisperer</div>
      </div>
    </div>
  );
}
