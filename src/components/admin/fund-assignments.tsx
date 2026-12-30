"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ShieldCheck, UserCheck, UserPlus } from "lucide-react";
import { toast } from "sonner";

import { assignFundApprovers, assignFundCustodians, setCustodianApprovers } from "@/actions/funds";
import { ResponsiveDialog } from "@/components/shared/responsive-dialog";
import { Button } from "@/components/ui/button";
import { useMessages } from "@/i18n/client";
import { usePending } from "@/lib/use-single-flight";
import { cn } from "@/lib/utils";
import type { CustodianOption } from "./types";

/** The button that opens the list of people for one fund: its custodians, its approvers, or which of its custodians are
 *  its approver too ("both"). */
export function FundAssignments({ fundId, name, selected, custodians, kind = "custodian", strong = false, className }: {
  fundId: string;
  name: string;
  selected: string[];
  custodians: CustodianOption[];
  kind?: "custodian" | "approver" | "both";
  /** the thing to do now: a solid button */
  strong?: boolean;
  className?: string;
}) {
  const w = useMessages().funds.people;
  const t = {
    custodian: { icon: UserPlus, label: w.assignCustodians, title: w.custodiansOf(name), say: w.custodiansSay, nobody: w.nobodyCustodian, saved: w.custodiansSaved },
    approver: { icon: UserCheck, label: w.assignApprovers, title: w.approversOf(name), say: w.approversSay, nobody: w.nobodyApprover, saved: w.approversSaved },
    both: { icon: ShieldCheck, label: w.chooseBoth, title: w.bothOf(name), say: w.bothSay, nobody: w.nobodyBoth, saved: w.bothSaved },
  }[kind];
  const Icon = t.icon;
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [ids, setIds] = useState(selected);
  const [pending, setPending, isBusy] = usePending();

  async function save() {
    if (isBusy()) return;
    setPending(true);
    try {
      const result = kind === "approver" ? await assignFundApprovers({ fundId, approverIds: ids })
        : kind === "both" ? await setCustodianApprovers({ fundId, custodianIds: ids })
        : await assignFundCustodians({ fundId, custodianIds: ids });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(t.saved);
      setOpen(false);
      router.refresh();
    } catch {
      toast.error(w.failed);
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <Button className={cn("h-11 px-4", className)} variant={strong ? "default" : "outline"} onClick={() => { setIds(selected); setOpen(true); }}>
        <Icon />
        {t.label}
      </Button>
      <ResponsiveDialog open={open} onOpenChange={setOpen} title={t.title} description={t.say}>
        <div className="max-h-80 space-y-2 overflow-y-auto">
          {custodians.map((person) => {
            const ticked = ids.includes(person.id);
            return (
              <label key={person.id} className={cn("flex min-h-12 cursor-pointer items-center gap-3 rounded-2xl px-3.5 py-2 text-[15px] font-medium", ticked ? "bg-brand-soft" : "bg-background hover:bg-accent")}>
                <input
                  type="checkbox"
                  className="size-5 shrink-0 accent-primary focus-visible:outline-2 focus-visible:outline-ring"
                  disabled={pending}
                  checked={ticked}
                  onChange={(event) => setIds(event.target.checked ? [...ids, person.id] : ids.filter((id) => id !== person.id))}
                />
                <span className="min-w-0 [overflow-wrap:anywhere]">{person.full_name}</span>
              </label>
            );
          })}
          {custodians.length === 0 ? <p className="text-sm">{t.nobody}</p> : null}
        </div>
        {ids.length > 20 ? <p className="text-sm text-late">{w.tooMany}</p> : null}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" className="h-12 px-5 text-[15px]" disabled={pending} onClick={() => setOpen(false)}>{w.cancel}</Button>
          <Button className="h-12 px-6 text-[15px]" disabled={pending || ids.length > 20} onClick={() => void save()}>{pending ? w.saving : w.save}</Button>
        </div>
      </ResponsiveDialog>
    </>
  );
}
