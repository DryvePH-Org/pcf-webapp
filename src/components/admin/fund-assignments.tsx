"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { UserCheck, UserPlus } from "lucide-react";
import { toast } from "sonner";

import { assignFundApprovers, assignFundCustodians } from "@/actions/funds";
import { ResponsiveDialog } from "@/components/shared/responsive-dialog";
import { Button } from "@/components/ui/button";
import { useMessages } from "@/i18n/client";
import { usePending } from "@/lib/use-single-flight";
import { cn } from "@/lib/utils";
import type { CustodianOption } from "./types";

/** The button that opens the list of people for one fund: its custodians, or its approvers. */
export function FundAssignments({ fundId, name, selected, custodians, kind = "custodian", strong = false, className }: {
  fundId: string;
  name: string;
  selected: string[];
  custodians: CustodianOption[];
  kind?: "custodian" | "approver";
  /** the thing to do now: a solid button */
  strong?: boolean;
  className?: string;
}) {
  const w = useMessages().funds.people;
  const approver = kind === "approver";
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [ids, setIds] = useState(selected);
  const [pending, setPending, isBusy] = usePending();

  async function save() {
    if (isBusy()) return;
    setPending(true);
    try {
      const result = approver ? await assignFundApprovers({ fundId, approverIds: ids }) : await assignFundCustodians({ fundId, custodianIds: ids });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(approver ? w.approversSaved : w.custodiansSaved);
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
        {approver ? <UserCheck /> : <UserPlus />}
        {approver ? w.assignApprovers : w.assignCustodians}
      </Button>
      <ResponsiveDialog open={open} onOpenChange={setOpen} title={approver ? w.approversOf(name) : w.custodiansOf(name)} description={approver ? w.approversSay : w.custodiansSay}>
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
          {custodians.length === 0 ? <p className="text-sm">{approver ? w.nobodyApprover : w.nobodyCustodian}</p> : null}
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
