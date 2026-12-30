import { Check, CircleAlert, Clock } from "lucide-react";

import type { TimelineState, TimelineStep } from "@/lib/replenishment-timeline";
import { cn } from "@/lib/utils";

const TONE: Record<TimelineState, string> = { done: "bg-brand-strong text-white", waiting: "bg-wait-soft text-wait ring-2 ring-[#d99a2b]", stopped: "bg-late-soft text-late ring-2 ring-late", todo: "bg-muted text-muted-foreground" };

// Each step of one replenishment with who did it and when, including the day the cash really changed hands.
export function ReplenishmentTimeline({ steps, label, words }: { steps: TimelineStep[]; label: string; words: Record<string, string> }) {
  return (
    <ol aria-label={label}>
      {steps.map((step, index) => (
        <li key={step.key} className="relative flex gap-3 pb-4 last:pb-0">
          {index < steps.length - 1 ? <span aria-hidden className={cn("absolute top-7 bottom-0.5 left-3 w-0.5 -translate-x-1/2", step.state === "done" ? "bg-brand/50" : "bg-border")} /> : null}
          <span aria-hidden className={cn("relative grid size-6 shrink-0 place-items-center rounded-full", TONE[step.state])}>
            {step.state === "done" ? <Check className="size-3.5" /> : step.state === "stopped" ? <CircleAlert className="size-3.5" /> : step.state === "waiting" ? <Clock className="size-3.5" /> : <span className="size-1.5 rounded-full bg-current opacity-50" />}
          </span>
          <div className="min-w-0 pt-0.5">
            <p className={cn("text-[15px] leading-tight", step.state === "todo" ? "text-muted-foreground" : "font-semibold")}>{step.label}</p>
            <p className="mt-0.5 text-[13px] leading-snug text-muted-foreground [overflow-wrap:anywhere]">
              <span className="sr-only">{words[step.state]}: </span>
              {step.detail}
            </p>
          </div>
        </li>
      ))}
    </ol>
  );
}
