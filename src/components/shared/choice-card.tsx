"use client";

import type { ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

// One big option in a "pick one" question (which form, which language). The last or current pick is outlined.
export function ChoiceCard({
  icon,
  name,
  hint,
  badge,
  marked = false,
  disabled,
  lang,
  onClick,
}: {
  icon: ReactNode;
  name: string;
  hint?: string;
  badge?: string;
  marked?: boolean;
  disabled?: boolean;
  lang?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      lang={lang}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-3.5 rounded-[1.25rem] bg-card p-4 text-left ring-1 ring-foreground/10 outline-none ring-inset hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60 sm:p-5",
        marked && "bg-brand-soft/60 ring-2 ring-brand hover:bg-brand-soft",
      )}
    >
      <span aria-hidden className="flex size-13 shrink-0 items-center justify-center rounded-full bg-brand-strong text-base font-bold text-white [&_svg]:size-6">
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2 text-[17px] leading-snug font-bold">
          {name}
          {badge ? <Badge variant="secondary">{badge}</Badge> : null}
        </span>
        {hint ? <span className="mt-0.5 block text-[15px] leading-snug text-muted-foreground">{hint}</span> : null}
      </span>
    </button>
  );
}
