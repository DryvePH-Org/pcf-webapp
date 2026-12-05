"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { WHOLE_FLOW } from "@/lib/flow-text";

import { LangToggle, useFlowLang } from "./flow-card";

// Both flows from start to finish, who does each step, in English or Tagalog.
export function WholeFlow() {
  const lang = useFlowLang();
  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <LangToggle />
      </div>
      {WHOLE_FLOW.map((flow) => (
        <Card key={flow.title.en}>
          <CardHeader>
            <CardTitle>{flow.title[lang]}</CardTitle>
          </CardHeader>
          <CardContent>
            <ol className="space-y-2">
              {flow.steps.map((step, index) => (
                <li key={step.en} className="flex items-start gap-3 rounded-lg border bg-muted/30 p-3">
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-background text-sm font-semibold ring-1 ring-border">{index + 1}</span>
                  <span>
                    <span className="block text-xs font-semibold uppercase tracking-wide text-muted-foreground">{step.who[lang]}</span>
                    {step[lang]}
                  </span>
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
