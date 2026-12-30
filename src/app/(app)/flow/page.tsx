import { ArrowRight, Banknote, Bot, Calculator, ClipboardList, HandCoins, Lightbulb, RefreshCw, ShieldCheck, UserRound, type LucideIcon } from "lucide-react";

import { PageHeader } from "@/components/layout/page-header";
import { GlanceCard, GlanceGrid, Pill } from "@/components/shared/glance";
import { getLang, getMessages } from "@/i18n/server";
import { requireUser } from "@/lib/auth";
import { ROLE_FLOW, WHOLE_FLOW } from "@/lib/flow-text";
import type { Role } from "@/lib/permissions";
import { cn } from "@/lib/utils";

const WHO: Partial<Record<Role, LucideIcon>> = { requester: UserRound, custodian: HandCoins, approver: ShieldCheck, accounting: Calculator };

// The person's own part first, then both flows from start to finish as a row of steps; their own steps stand out.
export default async function FlowPage() {
  const user = await requireUser("/flow");
  const [messages, lang] = await Promise.all([getMessages(), getLang()]);
  const w = messages.shell.flow;
  const mine = ROLE_FLOW[user.role];
  return (
    <div className="space-y-5">
      <PageHeader title={w.title} description={w.say} />
      <GlanceGrid early>
        <GlanceCard icon={ClipboardList} title={mine.title[lang]} hint={w.mineSay} value={String(mine.steps.length)} unit={w.steps} width="main">
          <ol className="grid gap-2">
            {mine.steps.map((step, index) => (
              <li key={step.en} className="flex items-center gap-3 rounded-2xl bg-background p-3.5 text-[15px] leading-snug">
                <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full bg-brand-strong text-sm font-bold text-white">{index + 1}</span>
                {step[lang]}
              </li>
            ))}
          </ol>
        </GlanceCard>
        <GlanceCard icon={Lightbulb} title={w.rules} hint={w.rulesSay} width="side">
          <dl className="grid gap-2">
            {w.rule.map(([name, say]) => (
              <div key={name} className="rounded-2xl bg-background p-3.5">
                <dt className="text-[20px] leading-tight font-bold tracking-tight">{name}</dt>
                <dd className="mt-0.5 text-[15px] leading-snug text-muted-foreground">{say}</dd>
              </div>
            ))}
          </dl>
        </GlanceCard>
        {WHOLE_FLOW.map((flow) => (
          <GlanceCard key={flow.key} icon={flow.key === "advance" ? Banknote : RefreshCw} title={flow.title[lang]} hint={flow.key === "advance" ? w.advanceSay : w.replenishSay} value={String(flow.steps.length)} unit={w.steps} width="all">
            <ol className="grid grid-cols-1 gap-2 @4xl:grid-cols-5 @4xl:gap-3">
              {flow.steps.map((step, index) => {
                const Icon = (step.role && WHO[step.role]) || Bot;
                const yours = step.role === user.role;
                return (
                  <li key={step.en} className={cn("relative flex min-w-0 gap-3 rounded-2xl p-3.5 @4xl:flex-col", yours ? "bg-brand-soft ring-2 ring-brand ring-inset" : "bg-background")}>
                    <span aria-hidden className={cn("grid size-11 shrink-0 place-items-center rounded-full", yours ? "bg-brand-strong text-white" : "bg-card text-brand-text")}><Icon className="size-5.5" /></span>
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[15px] leading-snug font-bold">{index + 1}. {step.who[lang]}{yours ? <Pill tone="wait">{w.yours}</Pill> : null}</p>
                      <p className="mt-0.5 text-[15px] leading-snug text-muted-foreground">{step[lang]}</p>
                    </div>
                    {index < flow.steps.length - 1 ? <ArrowRight aria-hidden className="absolute top-1/2 -right-[15px] z-10 hidden size-4.5 -translate-y-1/2 text-muted-foreground @4xl:block" /> : null}
                  </li>
                );
              })}
            </ol>
          </GlanceCard>
        ))}
      </GlanceGrid>
    </div>
  );
}
