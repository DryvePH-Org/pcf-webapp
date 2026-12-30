"use client";

import { useOptimistic, useState } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, Plus, Search, ShieldCheck, Trash2, UserCheck, UserMinus, Users, UserX } from "lucide-react";
import { toast } from "sonner";

import { removeUser, setAlsoCustodian, setUserActive, updateUserRole } from "@/actions/users";
import { AssignFundsDialog } from "@/components/admin/assign-funds-dialog";
import { DefaultLanguage } from "@/components/admin/default-language";
import { ResetPasswordDialog } from "@/components/admin/reset-password-dialog";
import type { FundAssignmentOption, UserRow } from "@/components/admin/types";
import { UserFormDialog } from "@/components/admin/user-form-dialog";
import { PageHeader } from "@/components/layout/page-header";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Facts, Fold, GlanceCard, GlanceGrid, HowItWorks, Lines, Nothing, OpenLine, Pill, TurnCard, mainButton } from "@/components/shared/glance";
import { OptionSelect } from "@/components/shared/option-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Lang } from "@/i18n";
import { useMessages } from "@/i18n/client";
import { ALL_ROLES, type Role } from "@/lib/permissions";
import { useGuardedTransition, usePending } from "@/lib/use-single-flight";
import { cn } from "@/lib/utils";

const holdsFunds = (user: UserRow) => user.role === "custodian" || (user.role === "accounting" && user.also_custodian);
const needsFund = (user: UserRow) => user.is_active && holdsFunds(user) && user.funds.length === 0;
// a search box only helps when the list is longer than a screen
const MANY = 8;

export function UsersManager({ users, funds, currentUserId, defaultLanguage }: {
  users: UserRow[];
  funds: FundAssignmentOption[];
  currentUserId: string;
  defaultLanguage: Lang;
}) {
  const m = useMessages();
  const w = m.settings.users;
  const router = useRouter();
  const [formOpen, setFormOpen] = useState(false);
  const [deactivating, setDeactivating] = useState<UserRow | null>(null);
  const [assigning, setAssigning] = useState<UserRow | null>(null);
  const [resetting, setResetting] = useState<UserRow | null>(null);
  const [removing, setRemoving] = useState<UserRow | null>(null);
  const [role, setRole] = useState<Role | "">("");
  const [search, setSearch] = useState("");
  const [pending, setPending, isBusy] = usePending();

  async function setActive(user: UserRow, isActive: boolean) {
    if (isBusy()) return;
    setPending(true);
    try {
      const result = await setUserActive({ userId: user.id, isActive });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      setDeactivating(null);
      toast.success(isActive ? w.activated : w.deactivated);
      router.refresh();
    } catch {
      toast.error(m.settings.tryAgain);
    } finally {
      setPending(false);
    }
  }

  async function remove(user: UserRow) {
    if (isBusy()) return;
    setPending(true);
    try {
      const result = await removeUser({ userId: user.id });
      setRemoving(null);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(w.removed(user.full_name));
      router.refresh();
    } catch {
      toast.error(m.settings.tryAgain);
    } finally {
      setPending(false);
    }
  }

  const active = users.filter((user) => user.is_active);
  const waiting = active.filter(needsFund);
  const typed = search.trim().toLowerCase();
  const matches = (user: UserRow) => (!role || user.role === role) && (!typed || `${user.full_name} ${user.email}`.toLowerCase().includes(typed));
  // who needs something comes first
  const shown = active.filter(matches).sort((a, b) => Number(needsFund(b)) - Number(needsFund(a)));
  const inactive = users.filter((user) => !user.is_active && matches(user));

  const line = (user: UserRow) => {
    const you = user.id === currentUserId;
    const about = [m.common.roles[user.role], user.role === "accounting" && user.also_custodian ? w.alsoCustodian : null, holdsFunds(user) && user.funds.length ? user.funds.join(", ") : null];
    return (
      <OpenLine
        key={user.id}
        face={user.full_name}
        title={user.full_name}
        note={[...about.filter(Boolean), user.email].join(" · ")}
        pill={!user.is_active ? <Pill tone="none">{w.inactive}</Pill> : needsFund(user) ? <Pill tone="wait">{w.noFund}</Pill> : you ? <Pill tone="none">{w.you}</Pill> : undefined}
      >
        {you ? <p className="text-sm text-muted-foreground">{w.youSay}</p> : null}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <RoleSelect user={user} disabled={you} onChanged={() => router.refresh()} />
          {holdsFunds(user) ? (
            <div className="min-w-0 space-y-1.5">
              <p className="text-[13px] text-muted-foreground">{w.funds}</p>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <p className={cn("min-w-0 text-[15px] [overflow-wrap:anywhere]", user.funds.length ? "font-semibold" : "text-wait")}>{user.funds.join(", ") || w.noFund}</p>
                {user.is_active ? <Button variant={user.funds.length ? "outline" : "default"} className="h-11 px-5" onClick={() => setAssigning(user)}>{user.funds.length ? w.change : w.assign}</Button> : null}
              </div>
            </div>
          ) : null}
        </div>
        {user.role === "accounting" && user.is_active ? <AlsoCustodian user={user} onChanged={() => router.refresh()} /> : null}
        <Facts facts={[[w.joined, user.joined]]} />
        {you ? null : (
          <div className="flex flex-wrap gap-2 border-t pt-4">
            <Button variant="outline" className="h-11 px-4 max-sm:w-full" onClick={() => setResetting(user)}><KeyRound />{w.resetPassword}</Button>
            {user.is_active ? (
              <Button variant="outline" className="h-11 px-4 max-sm:flex-1" onClick={() => setDeactivating(user)}><UserX />{w.deactivate}</Button>
            ) : (
              <Button className="h-11 px-4 max-sm:flex-1" disabled={pending} onClick={() => void setActive(user, true)}><UserCheck />{w.activate}</Button>
            )}
            <Button variant="destructive" className="h-11 px-4 max-sm:flex-1" onClick={() => setRemoving(user)}><Trash2 />{w.remove}</Button>
          </div>
        )}
      </OpenLine>
    );
  };

  const tiles: [Role | "", string, number, string?][] = [["", w.everyone, active.length], ...ALL_ROLES.map((one): [Role, string, number, string] => [one, m.common.roles[one], active.filter((user) => user.role === one).length, w.roleSay[one]])];

  return (
    <div className="space-y-5">
      <PageHeader title={w.title} description={w.description} actions={<Button className={mainButton} onClick={() => setFormOpen(true)}><Plus />{w.create}</Button>} />

      <GlanceGrid early>
        {waiting.length ? (
          <TurnCard mine wide title={w.needFund(waiting.length)} body={w.needFundSay(waiting.map((user) => user.full_name).join(", "))}>
            {waiting.length === 1 ? <Button variant="outline" className="h-12 border-transparent bg-white px-6 text-[15px] text-[#121614] hover:bg-white/90 hover:text-[#121614] sm:self-start dark:bg-white dark:hover:bg-white/90" onClick={() => setAssigning(waiting[0])}>{w.assign}</Button> : null}
          </TurnCard>
        ) : null}
        <GlanceCard icon={ShieldCheck} title={w.roles} hint={w.rolesHint} value={String(active.length)} unit={w.active} width="main">
          <div role="group" aria-label={w.roles} className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {tiles.map(([key, label, count, say]) => (
              <button
                key={key || "all"}
                type="button"
                aria-pressed={role === key}
                onClick={() => setRole(role === key ? "" : key)}
                className={cn("flex min-h-12 flex-col rounded-2xl px-3.5 py-3 text-left max-[359px]:px-2.5 outline-none focus-visible:ring-3 focus-visible:ring-ring/50", role === key ? "bg-brand-soft ring-2 ring-brand ring-inset" : "bg-background hover:bg-accent")}
              >
                <span className="flex w-full items-baseline justify-between gap-2 text-[15px] leading-snug font-semibold max-[359px]:gap-1 max-[359px]:text-[13px]"><span className="min-w-0 [overflow-wrap:anywhere]">{label}</span><span className="text-lg font-bold tabular-nums">{count}</span></span>
                {say ? <span className="text-[13px] leading-snug text-muted-foreground max-sm:hidden">{say}</span> : null}
              </button>
            ))}
          </div>
        </GlanceCard>
        <DefaultLanguage value={defaultLanguage} />

        <GlanceCard icon={Users} title={role ? m.common.roles[role] : w.list} hint={role ? w.roleSay[role] : w.listHint} value={String(shown.length)} width="all">
          {users.length > MANY ? (
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4.5 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input type="search" aria-label={w.search} placeholder={w.search} value={search} onChange={(event) => setSearch(event.target.value)} className="h-12 pl-10.5 text-base" />
            </div>
          ) : null}
          {shown.length ? <Lines>{shown.map(line)}</Lines> : <Nothing icon={Users}>{users.length ? w.noMatch : <><b>{w.none}.</b> {w.noneSay}</>}</Nothing>}
        </GlanceCard>
      </GlanceGrid>

      {inactive.length ? <Fold icon={UserMinus} title={w.inactiveTitle(inactive.length)} hint={w.inactiveHint}><Lines>{inactive.map(line)}</Lines></Fold> : null}
      <HowItWorks title={w.how}>
        {w.rules.map(([name, say]) => <p key={name}><b>{name}</b> {say}</p>)}
        <ul className="space-y-1">{ALL_ROLES.map((one) => <li key={one}><b>{m.common.roles[one]}.</b> {w.roleSay[one]}</li>)}</ul>
      </HowItWorks>

      {formOpen ? <UserFormDialog open onOpenChange={setFormOpen} onSaved={(user) => { toast.success(w.created(user.full_name)); router.refresh(); }} /> : null}
      {assigning ? <AssignFundsDialog key={assigning.id} open user={assigning} funds={funds} onOpenChange={(next) => { if (!next) setAssigning(null); }} onSaved={() => { toast.success(w.fundsUpdated); router.refresh(); }} /> : null}
      {resetting ? <ResetPasswordDialog key={resetting.id} open user={resetting} onOpenChange={(next) => { if (!next) setResetting(null); }} /> : null}
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(next) => { if (!next) setRemoving(null); }}
        title={w.removeTitle}
        description={removing ? w.removeSay(removing.full_name, removing.email) : ""}
        confirmLabel={w.removeConfirm}
        destructive
        pending={pending}
        onConfirm={() => { if (removing) void remove(removing); }}
      />
      <ConfirmDialog
        open={deactivating !== null}
        onOpenChange={(next) => { if (!next) setDeactivating(null); }}
        title={w.deactivateTitle}
        description={deactivating ? w.deactivateSay(deactivating.full_name) : ""}
        confirmLabel={w.deactivate}
        destructive
        pending={pending}
        onConfirm={() => { if (deactivating) void setActive(deactivating, false); }}
      />
    </div>
  );
}

// An accounting person can also be a custodian: they hold funds and switch roles from their menu.
function AlsoCustodian({ user, onChanged }: { user: UserRow; onChanged: () => void }) {
  const m = useMessages().settings;
  const w = m.users;
  const [pending, startTransition] = useGuardedTransition();
  const on = !user.also_custodian;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <Button
        variant="outline"
        className="h-11 px-4"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const result = await setAlsoCustodian({ userId: user.id, on });
            if (!result.ok) {
              toast.error(result.error);
              return;
            }
            toast.success(on ? w.nowCustodian(user.full_name) : w.onlyAccounting(user.full_name));
            onChanged();
          })
        }
      >
        {pending ? m.saving : on ? w.makeCustodian : w.removeCustodian}
      </Button>
      {on ? <p className="min-w-0 flex-[1_1_14rem] text-[13px] leading-snug text-muted-foreground">{w.makeCustodianSay}</p> : null}
    </div>
  );
}

function RoleSelect({ user, disabled, onChanged }: { user: UserRow; disabled: boolean; onChanged: () => void }) {
  const m = useMessages();
  const w = m.settings.users;
  const [role, setRole] = useOptimistic(user.role);
  const [pending, startTransition] = useGuardedTransition();

  function change(next: Role) {
    if (!next || next === role) return;
    startTransition(async () => {
      setRole(next);
      const result = await updateUserRole({ userId: user.id, role: next });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(w.roleUpdated);
      onChanged();
    });
  }

  return (
    <div className="min-w-0 space-y-1.5 [&_[data-slot=select-trigger]]:h-11 [&_[data-slot=select-trigger]]:bg-card">
      <label htmlFor={`role-${user.id}`} className="text-[13px] text-muted-foreground">{w.role}</label>
      <OptionSelect id={`role-${user.id}`} value={role} onValueChange={(next) => change(next as Role)} options={ALL_ROLES.map((one) => ({ value: one, label: m.common.roles[one] }))} disabled={disabled || pending} />
      <p className="text-[13px] leading-snug text-muted-foreground">{w.roleSay[role]}</p>
    </div>
  );
}
