"use client";

import { useState } from "react";
import Link from "@/components/shared/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, CircleCheck, ClipboardCheck, Eye, Flag, Undo2 } from "lucide-react";
import { toast } from "sonner";

import { approveVoucher, flagVoucher, returnVoucher } from "@/actions/vouchers";
import type { ApprovalItem, WaitingLine } from "@/components/approvals/types";
import { celebrate } from "@/components/chewy/celebrate";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { CashLine, GlanceCard, GlanceGrid, HeroCard, Lines, mainButton, Nothing, onHero, onHeroQuiet, Pill, sideButton } from "@/components/shared/glance";
import { ReasonDialog } from "@/components/shared/reason-dialog";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { ReceiptViewer } from "@/components/vouchers/receipt-viewer";
import { useMessages } from "@/i18n/client";
import type { ActionResult } from "@/lib/action-result";
import { nextAfter } from "@/lib/approvals";
import { formatDate, formatDateTime } from "@/lib/dates";
import { formatPHPBig } from "@/lib/money";
import { useGuardedTransition } from "@/lib/use-single-flight";
import { cn } from "@/lib/utils";

const SHOWN = 8;
type Ask = "approve" | "return" | "flag";

export function ApprovalsBoard({ waiting, vouchers, extra, chips, children }: {
  waiting: WaitingLine[];
  vouchers: ApprovalItem[];
  /** decisions shown in a card of their own (going below zero) */
  extra: number;
  chips: string[];
  /** that card */
  children?: React.ReactNode;
}) {
  const w = useMessages().approvals;
  const router = useRouter();
  const [openId, setOpenId] = useState<string | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [shown, setShown] = useState(SHOWN);
  // decided here, and maybe still in the list until the page is read again
  const [decided, setDecided] = useState<string[]>([]);
  const [pending, startTransition] = useGuardedTransition();

  const left = vouchers.filter((item) => !decided.includes(item.key));
  const gone = new Set(vouchers.filter((item) => decided.includes(item.key)).map((item) => item.id));
  const lines = waiting.filter((line) => !line.voucherId || !gone.has(line.voucherId));
  const released = left.filter((item) => item.kind === "post");
  const open = left.find((item) => item.id === openId) ?? null;
  const group = open ? left.filter((item) => item.kind === open.kind) : [];
  const place = open ? group.indexOf(open) : -1;
  const total = lines.length + extra;
  const first = lines[0];

  function decide(item: ApprovalItem, action: () => Promise<ActionResult>, done: string) {
    startTransition(async () => {
      try {
        const result = await action();
        if (!result.ok) {
          toast.error(result.error);
          return;
        }
        celebrate(done);
        setAsk(null);
        setOpenId(nextAfter(group.map((other) => other.id), item.id));
        setDecided((keys) => [...keys, item.key]);
        router.refresh();
      } catch {
        toast.error(w.failed);
      }
    });
  }

  const start = first?.voucherId ? (
    <Button size="xl" className={cn("max-sm:w-full", onHero)} onClick={() => setOpenId(first.voucherId!)}><ClipboardCheck />{w.start}</Button>
  ) : first ? (
    <Button size="xl" className={cn("max-sm:w-full", onHero)} nativeButton={false} render={<Link href={first.href ?? "/approvals"} />}><ClipboardCheck />{w.start}</Button>
  ) : released.length && !extra ? (
    <Button size="xl" className={cn("max-sm:w-full", onHero)} onClick={() => setOpenId(released[0].id)}><Eye />{w.startReleased}</Button>
  ) : null;

  return (
    <>
      <GlanceGrid>
        <HeroCard width="all" ring={{ percent: total ? 100 : 0, big: String(total), small: w.forYou }} title={total ? w.waiting(total) : w.nothing} say={total ? w.waitingSay : w.nothingSay} chips={chips}>
          {start}
        </HeroCard>
        {children}
        {lines.length ? (
          <GlanceCard icon={ClipboardCheck} title={w.listTitle} hint={w.listHint} width="all" value={String(lines.length)}>
            <Lines>
              {lines.map((line) => (
                <CashLine
                  key={line.key}
                  {...(line.voucherId ? { onOpen: () => setOpenId(line.voucherId!) } : { href: line.href })}
                  face={line.person}
                  title={line.title}
                  note={[w.kinds[line.kind], line.note].filter(Boolean).join(" · ")}
                  amount={formatPHPBig(line.amount)}
                  pill={<Pill tone={line.pill.late ? "late" : "wait"}>{line.pill.text}</Pill>}
                />
              ))}
            </Lines>
          </GlanceCard>
        ) : null}
        {released.length ? (
          <GlanceCard icon={Eye} title={w.releasedTitle} hint={w.releasedHint} width="all" value={String(released.length)}>
            {start && !first ? null : (
              <div><Button size="xl" variant="outline" className="max-sm:w-full" onClick={() => setOpenId(released[0].id)}><Eye />{w.oneByOne}</Button></div>
            )}
            <Lines>
              {released.slice(0, shown).map((item) => (
                <CashLine key={item.key} onOpen={() => setOpenId(item.id)} face={item.payee} title={item.particulars} note={[item.payee, item.fund, item.ref].filter(Boolean).join(" · ")} amount={formatPHPBig(item.amount)} pill={<Pill tone="none">{w.releasedOn(formatDate(item.since))}</Pill>} />
              ))}
            </Lines>
            {released.length > shown ? <Button variant="outline" className="self-center" onClick={() => setShown(shown + 20)}>{w.more(Math.min(20, released.length - shown))}</Button> : null}
          </GlanceCard>
        ) : null}
        {!lines.length && !released.length && !extra ? <GlanceCard icon={ClipboardCheck} title={w.listTitle} hint={w.nothingSay} width="all"><Nothing>{w.nothing}</Nothing></GlanceCard> : null}
      </GlanceGrid>

      <Sheet open={Boolean(open)} onOpenChange={(next) => { if (!next && !pending) { setOpenId(null); setAsk(null); } }}>
        {open ? (
          <SheetContent side="right" className="w-full max-w-none gap-0 p-0 data-[side=right]:w-full sm:max-w-lg sm:data-[side=right]:w-[32rem]">
            <SheetHeader className="gap-1 p-4 pr-14 sm:px-5">
              <SheetTitle className="line-clamp-3 text-xl leading-tight font-bold tracking-[-0.02em] [overflow-wrap:anywhere]">{open.particulars}</SheetTitle>
              <SheetDescription className="text-[15px]">{[open.payee, open.fund, open.ref].filter(Boolean).join(" · ")}</SheetDescription>
            </SheetHeader>
            <div key={open.key} className="flex-1 space-y-4 overflow-y-auto px-4 pb-6 sm:px-5">
              <VoucherDecision item={open} pending={pending} onAsk={setAsk} />
              {group.length > 1 ? (
                <div className="flex items-center justify-between gap-2">
                  <Button variant="outline" disabled={pending || place === 0} onClick={() => setOpenId(group[place - 1].id)}><ChevronLeft />{w.previous}</Button>
                  <span className="text-sm font-semibold text-muted-foreground tabular-nums">{w.place(place + 1, group.length)}</span>
                  <Button variant="outline" disabled={pending || place === group.length - 1} onClick={() => setOpenId(group[place + 1].id)}>{w.next}<ChevronRight /></Button>
                </div>
              ) : null}
              <VoucherFacts item={open} />
            </div>
          </SheetContent>
        ) : null}
      </Sheet>

      {open && ask === "approve" ? (
        <ConfirmDialog
          open
          onOpenChange={(next) => { if (!next) setAsk(null); }}
          title={w.confirmTitle}
          description={(open.kind === "pre" ? w.confirmPre : w.confirmPost)(formatPHPBig(open.amount), open.payee)}
          confirmLabel={w.approve}
          pending={pending}
          onConfirm={() => decide(open, () => approveVoucher(open.id), open.kind === "pre" ? w.donePre : w.donePost)}
        />
      ) : null}
      {open && ask === "return" ? (
        <ReasonDialog open onOpenChange={(next) => { if (!next) setAsk(null); }} title={w.returnTitle} description={w.returnBody} label={w.returnAsk} placeholder={w.returnExample} confirmLabel={w.returnDo} destructive pending={pending}
          onSubmit={(reason) => decide(open, () => returnVoucher({ voucher_id: open.id, reason }), w.returned)} />
      ) : null}
      {open && ask === "flag" ? (
        <ReasonDialog open onOpenChange={(next) => { if (!next) setAsk(null); }} title={w.flagTitle} description={w.flagBody} label={w.flagAsk} placeholder={w.flagExample} confirmLabel={w.flagDo} destructive pending={pending}
          onSubmit={(reason) => decide(open, () => flagVoucher({ voucher_id: open.id, reason }), w.flaggedDone)} />
      ) : null}
    </>
  );
}

/** The solid card: the question, and its buttons, before the details. */
function VoucherDecision({ item, pending, onAsk }: { item: ApprovalItem; pending: boolean; onAsk: (ask: Ask) => void }) {
  const w = useMessages().approvals;
  const before = item.kind === "pre";
  return (
    <section className="space-y-4 rounded-[1.25rem] bg-brand-strong p-5 text-white">
      <div className="space-y-1.5">
        <h3 className="text-[22px] leading-tight font-bold tracking-[-0.03em] text-balance tabular-nums [overflow-wrap:anywhere]">{w.approveQ(formatPHPBig(item.amount), item.payee)}</h3>
        <p className="text-[15px] leading-snug">{item.limit !== null ? `${w.aboveLimit(formatPHPBig(item.limit), item.fund)} ` : ""}{before ? w.preBody : w.postBody}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button className={cn(mainButton, "w-full", onHero)} disabled={pending} onClick={() => onAsk("approve")}><CircleCheck />{w.approve}</Button>
        <Button variant="outline" className={cn(sideButton, "flex-1", onHeroQuiet)} disabled={pending} onClick={() => onAsk(before ? "return" : "flag")}>{before ? <Undo2 /> : <Flag />}{before ? w.return : w.flag}</Button>
        <Button variant="outline" className={cn(sideButton, "flex-1", onHeroQuiet)} nativeButton={false} render={<Link href={`/vouchers/${item.id}`} />}>{w.fullPage}</Button>
      </div>
    </section>
  );
}

function VoucherFacts({ item }: { item: ApprovalItem }) {
  const { facts } = useMessages().approvals;
  const rows: [string, string][] = [
    [facts.payee, item.payee],
    [facts.fund, item.fund],
    [facts.category, item.category],
    [facts.preparedBy, item.preparedBy],
    [facts.date, formatDate(item.date)],
    [item.kind === "pre" ? facts.submitted : facts.released, item.since ? formatDateTime(item.since) : "—"],
  ];
  return (
    <>
      <dl className="grid grid-cols-2 gap-x-5 gap-y-3.5 rounded-[1.25rem] bg-background p-4">
        {rows.map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className="text-[13px] text-muted-foreground">{label}</dt>
            <dd className="text-[15px] leading-snug font-semibold [overflow-wrap:anywhere]">{value}</dd>
          </div>
        ))}
        <div className="col-span-2 min-w-0">
          <dt className="text-[13px] text-muted-foreground">{facts.particulars}</dt>
          <dd className="text-[15px] leading-snug whitespace-pre-wrap [overflow-wrap:anywhere]">{item.particulars}</dd>
        </div>
      </dl>
      {item.receiptUrl || item.noReceiptReason ? (
        <div className="space-y-2">
          <p className="text-[13px] text-muted-foreground">{facts.receipt}</p>
          <ReceiptViewer url={item.receiptUrl} noReceiptReason={item.noReceiptReason} />
        </div>
      ) : null}
    </>
  );
}
