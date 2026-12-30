"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, Link2, Loader2, Send, Unlink } from "lucide-react";
import { toast } from "sonner";

import { connectTelegramBot, createTelegramLink, unlinkTelegram } from "@/actions/telegram";
import { PageHeader } from "@/components/layout/page-header";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Face, GlanceCard, GlanceGrid, HowItWorks, Nothing, Ring, TurnCard } from "@/components/shared/glance";
import { Button } from "@/components/ui/button";
import { useMessages } from "@/i18n/client";
import { formatDate } from "@/lib/dates";
import type { Role } from "@/lib/permissions";
import { useGuardedTransition } from "@/lib/use-single-flight";

export type TelegramPerson = { id: string; name: string; role: Role; linked: boolean; username: string | null; linkedAt: string | null };
export type TelegramStatus = { configured: boolean; bot: string | null; webhook: string | null; pending: number; error: string | null; expected: string | null };

function PersonRow({ person, usable }: { person: TelegramPerson; /** the bot is set up, so a link can be made */ usable: boolean }) {
  const m = useMessages();
  const w = m.settings.telegram;
  const router = useRouter();
  const [busy, start] = useGuardedTransition();
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [asking, setAsking] = useState(false);

  const makeLink = () => start(async () => {
    const result = await createTelegramLink({ userId: person.id }).catch(() => null);
    if (!result?.ok) return void toast.error(result?.error ?? m.settings.tryAgain);
    setLink(result.link);
    setCopied(false);
  });
  const unlink = () => start(async () => {
    const result = await unlinkTelegram({ userId: person.id }).catch(() => null);
    if (!result?.ok) return void toast.error(result?.error ?? m.settings.tryAgain);
    setAsking(false);
    toast.success(w.removed);
    setLink(null);
    router.refresh();
  });
  async function copy() {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      toast.error(w.copyFailed);
    }
  }

  const about = [m.common.roles[person.role], person.username ? `@${person.username}` : null, person.linkedAt ? w.since(formatDate(person.linkedAt)) : null].filter(Boolean).join(" · ");
  return (
    <li className="space-y-3 rounded-2xl bg-background p-3">
      <div className="flex flex-wrap items-center gap-3">
        <Face name={person.name} />
        <div className="min-w-0 flex-[1_1_9rem]">
          <p className="text-[15px] leading-snug font-semibold [overflow-wrap:anywhere]">{person.name}</p>
          <p className="text-[13px] leading-snug text-muted-foreground [overflow-wrap:anywhere]">{about}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" className="h-11 px-4" variant="outline" disabled={busy || !usable} onClick={makeLink}>{busy ? <Loader2 className="animate-spin" /> : <Link2 />}{person.linked ? w.newLink : w.makeLink}</Button>
          {person.linked ? <Button type="button" className="h-11 px-4" variant="ghost" disabled={busy} onClick={() => setAsking(true)}><Unlink />{w.unlink}</Button> : null}
        </div>
      </div>
      {link ? (
        <div className="space-y-2.5 rounded-xl bg-card p-3.5 text-sm">
          <p>{w.send(person.name.split(" ")[0])}</p>
          <code className="block rounded-lg bg-muted px-3 py-2 text-[13px] break-all">{link}</code>
          <Button type="button" className="h-11 px-5 max-sm:w-full" onClick={() => void copy()}>{copied ? <Check /> : <Copy />}{copied ? w.copied : w.copy}</Button>
        </div>
      ) : null}
      <ConfirmDialog open={asking} onOpenChange={setAsking} title={w.unlinkTitle} description={w.unlinkSay(person.name)} confirmLabel={w.unlink} destructive pending={busy} onConfirm={unlink} />
    </li>
  );
}

export function TelegramManager({ people, status }: { people: TelegramPerson[]; status: TelegramStatus }) {
  const m = useMessages().settings;
  const w = m.telegram;
  const router = useRouter();
  const [busy, start] = useGuardedTransition();
  const connected = status.configured && status.webhook !== null && status.webhook === status.expected;
  const linked = people.filter((person) => person.linked);
  const rest = people.filter((person) => !person.linked);

  const connect = () => start(async () => {
    const result = await connectTelegramBot().catch(() => null);
    if (!result?.ok) return void toast.error(result?.error ?? m.tryAgain);
    toast.success(w.done);
    router.refresh();
  });

  const mine = status.configured && !connected;
  const state = !status.configured ? (
    <TurnCard mine={false} title={w.notSet} body={w.notSetSay} />
  ) : (
    <TurnCard
      mine={mine}
      title={connected ? w.connected : w.notConnected}
      body={
        <>
          <p>{connected ? w.connectedSay : w.notConnectedSay}</p>
          <p className="mt-1.5">{w.bot} {status.bot ? <b>@{status.bot}</b> : w.unreachable}{status.pending > 0 ? ` · ${w.waiting(status.pending)}` : ""}</p>
          {status.error ? <p className={mine ? "mt-1.5 font-semibold" : "mt-1.5 text-late"}>{w.reported(status.error)}</p> : null}
        </>
      }
    >
      {connected ? null : <Button type="button" variant="outline" className="h-auto min-h-13 max-w-full border-transparent bg-white px-6 py-2 text-base font-bold whitespace-normal text-[#121614] hover:bg-white/90 hover:text-[#121614] max-sm:w-full sm:self-start dark:bg-white dark:hover:bg-white/90" disabled={busy} onClick={connect}>{busy ? <Loader2 className="animate-spin" /> : null}{w.connect}</Button>}
    </TurnCard>
  );
  const list = (rows: TelegramPerson[]) => <ul className="grid grid-cols-1 gap-2">{rows.map((person) => <PersonRow key={person.id} person={person} usable={status.configured} />)}</ul>;

  return (
    <div className="space-y-5">
      <PageHeader title={w.title} description={w.description} />
      <GlanceGrid early>
        {state}
        <GlanceCard icon={Send} title={w.linked} hint={w.linkedHint} width="main">
          <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
            <Ring percent={people.length ? (linked.length / people.length) * 100 : 0} big={`${linked.length}/${people.length}`} small={w.linkedShort} />
            <div className="w-full min-w-0 flex-1">{linked.length ? list(linked) : <Nothing icon={Send}>{w.nobody}</Nothing>}</div>
          </div>
        </GlanceCard>
        <GlanceCard icon={Link2} title={w.notLinked} hint={w.notLinkedHint} value={String(rest.length)} width="all">
          {rest.length ? list(rest) : <Nothing>{w.everyone}</Nothing>}
        </GlanceCard>
      </GlanceGrid>
      <HowItWorks title={w.how}>{w.rules.map(([name, say]) => <p key={name}><b>{name}</b> {say}</p>)}</HowItWorks>
    </div>
  );
}
