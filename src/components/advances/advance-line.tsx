import { Check, Clock, Flag, TriangleAlert } from "lucide-react";

import { CashLine, Pill } from "@/components/shared/glance";
import type { Messages } from "@/i18n";
import { advanceHref, differenceOf, type Advance } from "@/lib/advances";
import { formatPHPBig } from "@/lib/money";
import type { Role } from "@/lib/permissions";

type Words = Messages["advances"];
export type Holders = { custodians: Map<string, string[]>; approvers: Map<string, string[]> };

/** "Ana" when the fund has one custodian (or approver), else "the custodian". */
export function holderName(row: Pick<Advance, "holder" | "fundId" | "person">, holders: Holders, w: Words): string {
  if (!row.holder) return "";
  const names = row.holder === "requester" ? [row.person] : (row.holder === "approver" ? holders.approvers : holders.custodians).get(row.fundId) ?? [];
  return names.length === 1 ? names[0].split(/\s+/)[0] : w.roles[row.holder];
}

const icon = "size-3.5";
/** One pill: where this advance is, and whether it needs this person. */
export function AdvancePill({ row, holders, now, w }: { row: Advance; holders: Holders; now: Date; w: Words }) {
  if (row.flagged) return <Pill tone="late"><Flag className={icon} aria-hidden />{w.states.flagged}</Pill>;
  if (row.hoursLeft !== null) {
    if (row.hoursLeft <= 0) return <Pill tone="late"><TriangleAlert className={icon} aria-hidden />{w.lateBy(-row.hoursLeft)}</Pill>;
    if (row.state === "sent_back") return <Pill tone="wait"><TriangleAlert className={icon} aria-hidden />{w.toFix}</Pill>;
    return <Pill tone={row.hoursLeft < 12 || row.own ? "wait" : "none"}><Clock className={icon} aria-hidden />{w.dueIn(row.hoursLeft)}</Pill>;
  }
  const tone = row.mine ? "wait" : "none";
  switch (row.state) {
    case "take_back":
    case "unused": {
      const amount = formatPHPBig(row.state === "unused" ? row.amount : differenceOf(row));
      return <Pill tone={tone}>{row.own && !row.mine ? w.giveBack(amount) : w.takeBack(amount)}</Pill>;
    }
    case "pay":
      return <Pill tone={tone}>{(row.own && !row.mine ? w.getMore : w.payMore)(formatPHPBig(-differenceOf(row)))}</Pill>;
    case "pay_approval":
      return <Pill tone={tone}>{row.mine ? w.you : w.approverFirst}</Pill>;
    case "done":
    case "refilling":
    case "refilled":
      return <Pill tone={row.state === "refilling" ? "none" : "good"}><Check className={icon} aria-hidden />{w.states[row.state]}</Pill>;
    case "rejected":
    case "cancelled":
    case "void":
      return <Pill tone="none">{w.states[row.state]}</Pill>;
    default:
      return <Pill tone={tone}>{row.mine ? w.you : w.with(holderName(row, holders, w))} · {w.age(Math.floor((now.getTime() - new Date(row.since).getTime()) / 3_600_000))}</Pill>;
  }
}

export function AdvanceLine({ row, role, holders, now, w, showFund = true, showTags = false }: { row: Advance; role: Role; holders: Holders; now: Date; w: Words; showFund?: boolean; /** what an approver looks out for */ showTags?: boolean }) {
  const note = [row.person, showFund ? row.fund : "", row.ref, ...(showTags ? [row.large ? w.large : "", row.edited ? w.edited : ""] : [])].filter(Boolean).join(" · ");
  return <CashLine href={advanceHref(row, role)} face={row.person} title={row.what} note={note} amount={formatPHPBig(row.amount)} pill={<AdvancePill row={row} holders={holders} now={now} w={w} />} />;
}
