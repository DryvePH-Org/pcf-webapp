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
        "flex w-full items-start gap-3 rounded-xl border p-4 text-left transition-colors hover:bg-muted/60 focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-60",
        marked && "border-primary ring-2 ring-primary/20",
      )}
    >
      <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground [&_svg]:size-5">
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2 text-sm font-semibold">
          {name}
          {badge ? <Badge variant="secondary">{badge}</Badge> : null}
        </span>
        {hint ? <span className="mt-0.5 block text-sm text-muted-foreground">{hint}</span> : null}
      </span>
    </button>
  );
}
