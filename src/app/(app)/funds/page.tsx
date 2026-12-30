import type { SupabaseClient } from "@supabase/supabase-js";
import { Landmark, Users } from "lucide-react";
import type { ReactNode } from "react";

import { FundAssignments } from "@/components/admin/fund-assignments";
import { FundRule } from "@/components/admin/fund-rule";
import { FundSelfApproval } from "@/components/admin/fund-self-approval";
import { PageHeader } from "@/components/layout/page-header";
import { Face, GlanceCard, GlanceGrid, HeroCard, HowItWorks, Lines, Nothing, onHero, Pill } from "@/components/shared/glance";
import { getMessages } from "@/i18n/server";
import { requireUser } from "@/lib/auth";
import { formatPHPBig } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import type { WorkflowDatabase } from "@/lib/workflow";

/** One fact about a fund with the button that changes it. */
function Part({ title, warn = false, button, children }: { title: string; warn?: boolean; button?: ReactNode; children: ReactNode }) {
  return (
    <li className={cn("flex flex-wrap items-center gap-3 rounded-2xl p-3.5", warn ? "bg-wait-soft" : "bg-background")}>
      <div className="min-w-0 flex-[1_1_5.5rem]">
        <h3 className="text-[13px] leading-snug text-muted-foreground">{title}</h3>
        {children}
      </div>
      {button}
    </li>
  );
}

const Names = ({ names }: { names: string[] }) => <p className="text-[15px] leading-snug font-semibold [overflow-wrap:anywhere]">{names.join(", ")}</p>;
const Say = ({ children }: { children: ReactNode }) => <p className="text-sm leading-snug">{children}</p>;

export default async function FundAssignmentsPage() {
  const user = await requireUser("/funds");
  const admin = user.role === "admin";
  const words = (await getMessages()).funds;
  const w = words.assign;
  const db = await createClient();
  const wf = db as unknown as SupabaseClient<WorkflowDatabase>;
  const [funds, custodians, links, approvers, approverLinks, flags] = await Promise.all([
    db.from("funds").select("id,name,amount,per_txn_limit,is_active").order("name"),
    db.from("profiles").select("id,full_name,role").or("role.eq.custodian,also_custodian.is.true").eq("is_active", true).order("full_name"),
    db.from("fund_custodians").select("fund_id,custodian_id,is_approver"),
    db.from("profiles").select("id,full_name").eq("role", "approver").eq("is_active", true).order("full_name"),
    wf.from("fund_approvers").select("fund_id,approver_id"),
    wf.rpc("fund_self_approval_flags"),
  ]);
  for (const result of [funds, custodians, links, approvers, approverLinks, flags]) if (result.error) throw new Error(result.error.message);

  const people = custodians.data ?? [];
  const custodianNames = new Map(people.map((person) => [person.id, person.full_name]));
  const approverNames = new Map((approvers.data ?? []).map((person) => [person.id, person.full_name]));
  const selfAllowed = new Set((flags.data ?? []).filter((flag) => flag.allowed).map((flag) => flag.fund_id));
  const rows = (funds.data ?? []).map((fund) => {
    const holders = (links.data ?? []).filter((link) => link.fund_id === fund.id).map((link) => link.custodian_id);
    return {
      ...fund,
      title: fund.is_active ? fund.name : w.inactive(fund.name),
      holders,
      // someone whose account was turned off cannot run it
      missing: fund.is_active && !holders.some((id) => custodianNames.has(id)),
      both: (links.data ?? []).filter((link) => link.fund_id === fund.id && link.is_approver).map((link) => link.custodian_id),
      reviewers: (approverLinks.data ?? []).filter((link) => link.fund_id === fund.id).map((link) => link.approver_id),
    };
  });
  // the funds with nobody to run them first, the ones not in use last
  rows.sort((a, b) => Number(b.missing) - Number(a.missing) || Number(b.is_active) - Number(a.is_active));
  const active = rows.filter((fund) => fund.is_active);
  const missing = rows.filter((fund) => fund.missing);
  const fine = active.length - missing.length;

  return (
    <div className="space-y-5">
      <PageHeader title={w.title} description={w.description} />
      {rows.length === 0 ? (
        <GlanceCard icon={Landmark} title={w.none} hint={w.noneSay} width="all"><Nothing icon={Landmark}>{w.noneSay}</Nothing></GlanceCard>
      ) : (
        <GlanceGrid early>
          <HeroCard
            width="side"
            ring={{ percent: active.length ? Math.round((fine / active.length) * 100) : 0, big: `${fine}/${active.length}`, small: w.ring }}
            title={missing.length ? w.missing(missing.length) : w.complete}
            say={missing.length ? w.missingSay(missing.map((fund) => fund.name).join(", ")) : w.completeSay}
          >
            {missing.length === 1 ? <FundAssignments fundId={missing[0].id} name={missing[0].name} selected={missing[0].holders} custodians={people} className={cn(onHero, "h-13 px-6 text-base font-bold max-sm:w-full")} /> : null}
          </HeroCard>
          <GlanceCard icon={Users} title={w.people} hint={w.peopleHint} width="main">
            {people.length ? (
              <Lines>
                {people.map((person) => {
                  const theirs = rows.filter((fund) => fund.holders.includes(person.id)).map((fund) => fund.title);
                  return (
                    <li key={person.id} className="flex items-center gap-3 rounded-2xl bg-background p-3">
                      <Face name={person.full_name} />
                      <span className="min-w-0 flex-1">
                        <span className="block text-[15px] leading-snug font-semibold [overflow-wrap:anywhere]">{person.full_name}</span>
                        {theirs.length ? <span className="block text-[13px] leading-snug text-muted-foreground [overflow-wrap:anywhere]">{theirs.join(", ")}</span> : null}
                      </span>
                      <Pill tone={theirs.length ? "good" : "none"}>{theirs.length ? w.fundCount(theirs.length) : w.noFund}</Pill>
                    </li>
                  );
                })}
              </Lines>
            ) : <Nothing icon={Users}>{w.peopleNone}</Nothing>}
          </GlanceCard>
          {rows.map((fund) => (
            <GlanceCard key={fund.id} icon={Landmark} title={fund.title} hint={w.amount} value={formatPHPBig(fund.amount)} width="split">
              <div><FundRule amount={Number(fund.amount)} limit={Number(fund.per_txn_limit)} w={words.rule} /></div>
              <Lines>
                <Part title={w.custodians} warn={fund.missing} button={<FundAssignments fundId={fund.id} name={fund.name} selected={fund.holders} custodians={people} strong={fund.missing} />}>
                  {fund.holders.length ? <Names names={fund.holders.map((id) => custodianNames.get(id) ?? w.inactiveCustodian)} /> : <Say>{w.noCustodians}</Say>}
                </Part>
                <Part title={w.approver} button={admin ? <FundAssignments kind="approver" fundId={fund.id} name={fund.name} selected={fund.reviewers} custodians={approvers.data ?? []} /> : null}>
                  {fund.reviewers.length ? <Names names={fund.reviewers.map((id) => approverNames.get(id) ?? w.inactiveApprover)} /> : <Say>{w.noApprover}</Say>}
                </Part>
                {/* a person in Accounting reviews the replenishments, so they cannot be the approver too */}
                <Part title={w.both} button={admin && fund.is_active ? <FundAssignments kind="both" fundId={fund.id} name={fund.name} selected={fund.both} custodians={people.filter((person) => person.role === "custodian" && fund.holders.includes(person.id))} /> : null}>
                  {fund.both.length ? <><Names names={fund.both.map((id) => custodianNames.get(id) ?? w.inactiveCustodian)} /><Say>{w.bothOn}</Say></> : <Say>{w.bothOff}</Say>}
                </Part>
                {/* when every custodian is the approver too, there is nobody left this setting is about */}
                {fund.holders.length && fund.holders.every((id) => fund.both.includes(id)) ? null : (
                  <Part title={w.own} button={admin ? <FundSelfApproval fundId={fund.id} name={fund.name} allowed={selfAllowed.has(fund.id)} /> : null}>
                    <Say>{selfAllowed.has(fund.id) ? w.ownOn : w.ownOff}</Say>
                  </Part>
                )}
              </Lines>
            </GlanceCard>
          ))}
        </GlanceGrid>
      )}
      <HowItWorks title={w.how}>{w.rules.map(([name, say]) => <p key={name}><b>{name}</b> {say}</p>)}</HowItWorks>
    </div>
  );
}
