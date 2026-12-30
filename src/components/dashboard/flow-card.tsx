"use client";

import Link from "@/components/shared/link";

import { useLang } from "@/i18n/client";
import { ROLE_FLOW } from "@/lib/flow-text";
import type { Role } from "@/lib/permissions";
import { cn } from "@/lib/utils";

// The flow follows the person's language (account menu, or the app's default).
export const useFlowLang = useLang;

// The person's own part of the flow at a glance, in their language.
// Chewy's "How it works" button opens it.
export function FlowSteps({ role, current = null }: { role: Role; current?: number | null }) {
  const lang = useFlowLang();
  const flow = ROLE_FLOW[role];
  return (
    <div className="space-y-3">
      <p className="font-medium">{flow.title[lang]}</p>
      <ol className="grid gap-2">
        {flow.steps.map((step, index) => (
          <li
            key={step.en}
            aria-current={current === index ? "step" : undefined}
            className={cn(
              "flex items-start gap-2 rounded-lg border p-2.5 text-sm",
              current === index ? "border-amber-400 bg-amber-50 text-amber-950 dark:border-wait/35 dark:bg-wait-soft dark:text-wait" : "bg-muted/30",
            )}
          >
            <span className={cn("flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold", current === index ? "bg-amber-500 text-white" : "bg-background ring-1 ring-border")}>
              {index + 1}
            </span>
            <span>
              {step[lang]}
              {current === index ? <span className="mt-1 block text-xs font-semibold">{lang === "en" ? "You are here" : "Nandito ka"}</span> : null}
            </span>
          </li>
        ))}
      </ol>
      <Link href="/flow" className="tap-link inline-block text-sm underline underline-offset-4">
        {lang === "en" ? "See the whole flow" : "Tingnan ang buong proseso"}
      </Link>
    </div>
  );
}
