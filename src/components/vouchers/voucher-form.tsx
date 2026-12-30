"use client";
import { useSingleFlight } from "@/lib/use-single-flight";

import { useEffect, useState } from "react";
import Link from "@/components/shared/link";
import { useRouter } from "next/navigation";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Banknote, Hash, ListPlus, Plus, ReceiptText, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  createVoucher,
  updateVoucher,
  releaseVoucher,
  suggestVoucherNumber,
} from "@/actions/vouchers";
import type { FundOption } from "@/components/vouchers/types";
import { OptionSelect } from "@/components/shared/option-select";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { GlanceCard, mainButton, sideButton } from "@/components/shared/glance";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  createVoucherSchema,
  MAX_VOUCHER_LINES,
  type CreateVoucherValues,
} from "@/lib/validators/voucher";
import { useMessages } from "@/i18n/client";
import { todayInAppTz } from "@/lib/dates";
import { formatPHP, parseMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { barPlace, stepAside } from "@/components/shared/action-bar";

type EditVoucher = {
  id: string;
  fund_id: string;
  voucher_date: string;
  payee: string;
  paper_pcv_number?: string | null;
  items: { particulars: string; amount: string; category_id?: string }[];
};
export function VoucherForm({
  funds,
  request,
  edit,
}: {
  funds: FundOption[];
  request?: {
    id: string;
    fund_id: string;
    name: string;
    purpose: string;
    amount: string;
    // An approver already cleared this request at the approval limit, so its voucher needs no second approval.
    approver_cleared?: boolean;
  };
  edit?: EditVoucher;
}) {
  const w = useMessages().vouchers;
  const router = useRouter();
  const { pending, run, hold } = useSingleFlight();
  const [error, setError] = useState("");
  const [suggestion, setSuggestion] = useState({ fund: "", value: "" });
  const [confirm, setConfirm] = useState(false);
  const form = useForm<CreateVoucherValues>({
    resolver: zodResolver(createVoucherSchema),
    defaultValues: {
      fund_id: edit?.fund_id ?? request?.fund_id ?? funds[0]?.id ?? "",
      budget_request_id: request?.id,
      voucher_date: edit?.voucher_date ?? todayInAppTz(),
      payee: edit?.payee ?? request?.name ?? "",
      // the voucher number is made by the database, so the form never sends one
      number_mode: "none",
      number_value: "",
      items: edit?.items ?? [
        { particulars: request?.purpose ?? "", amount: request?.amount ?? "" },
      ],
    },
  });
  const fields = useFieldArray({ control: form.control, name: "items" });
  const fundId = useWatch({ control: form.control, name: "fund_id" });
  const items = useWatch({ control: form.control, name: "items" });
  const total = (items ?? []).reduce(
    (sum, item) => sum + (parseMoney(item.amount) ?? 0),
    0,
  );
  const selectedFund = funds.find((fund) => fund.id === fundId);
  const limit = parseMoney(selectedFund?.per_txn_limit ?? "");
  // The server takes a voucher above the limit only from a request an approver approved, so it is not offered here.
  const tooLarge =
    !request?.approver_cleared &&
    total > (limit ?? Infinity);
  const numberLater = w.numberLater;
  useEffect(() => {
    let active = true;
    if (fundId && !edit)
      void suggestVoucherNumber(fundId)
        .then((result) => {
          if (active)
            setSuggestion({
              fund: fundId,
              value: result.ok ? result.number : result.error,
            });
        })
        .catch(() => {
          if (active)
            setSuggestion({
              fund: fundId,
              value: numberLater,
            });
        });
    return () => {
      active = false;
    };
  }, [fundId, edit, numberLater]);

  async function save(advance: boolean) {
    await run(() => saveNow(advance));
  }

  async function saveNow(advance: boolean) {
    setError("");
    const valid = await form.trigger(undefined, { shouldFocus: true });
    if (!valid || tooLarge) return;
    const values = form.getValues();
    if (advance && !confirm) {
      setConfirm(true);
      return;
    }
    try {
      if (edit) {
        const result = await updateVoucher({ ...values, voucher_id: edit.id });
        if (!result.ok) {
          setError(result.error);
          return;
        }
        toast.success(w.updated);
        hold();
        router.push(`/vouchers/${edit.id}`);
        router.refresh();
        return;
      }
      const created = await createVoucher(values);
      if (!created.ok) {
        setError(created.error);
        return;
      }
      if (advance) {
        const result = await releaseVoucher(created.id);
        if (!result.ok) toast.error(w.onlyDraft(result.error));
        else toast.success(w.released);
      } else toast.success(w.draftSaved);
      hold();
      router.push(`/vouchers/${created.id}`);
      router.refresh();
    } catch {
      setError(w.failed);
    } finally {
      setConfirm(false);
    }
  }
  const errors = form.formState.errors;
  const say = (message?: string) => (message ? <p className="text-[13px] leading-snug text-destructive">{w.errors[message] ?? message}</p> : null);
  const field = "min-w-0 space-y-1.5 [&_input]:h-12 [&_input]:text-base md:[&_input]:text-[15px]";
  const share = limit ? Math.min(100, (total / limit) * 100) : 0;
  return (
    <form
      className="@container"
      onSubmit={(event) => {
        event.preventDefault();
        void save(false);
      }}
      noValidate
    >
      <div className="flex flex-col gap-3 @xl:gap-4 @4xl:grid @4xl:grid-cols-12 @4xl:items-start">
        <fieldset disabled={pending} className="flex min-w-0 flex-col gap-3 @xl:gap-4 @4xl:col-span-7">
          <GlanceCard icon={Hash} title={w.number} hint={edit ? w.numberKept : w.numberSay} width="all">
            <p role="status" className="text-[30px] leading-none font-bold tracking-[-0.03em] tabular-nums [overflow-wrap:anywhere]">
              {edit ? (edit.paper_pcv_number ?? "") : suggestion.fund === fundId ? suggestion.value : w.loading}
            </p>
          </GlanceCard>
          <GlanceCard icon={ReceiptText} title={w.who} hint={request ? w.fromRequest : w.whoSay} width="all">
            <div className="grid grid-cols-1 gap-4 @lg:grid-cols-2">
              <div className={field}>
                <Label htmlFor="voucher-fund">{w.fund}</Label>
                <OptionSelect
                  id="voucher-fund"
                  value={fundId}
                  disabled={pending || Boolean(request) || Boolean(edit)}
                  onValueChange={(value) => form.setValue("fund_id", value)}
                  options={funds.map((fund) => ({ value: fund.id, label: fund.name }))}
                />
                {say(errors.fund_id?.message)}
              </div>
              <div className={field}>
                <Label htmlFor="voucher-date">{w.date}</Label>
                <Input id="voucher-date" type="date" {...form.register("voucher_date")} aria-invalid={Boolean(errors.voucher_date)} />
                {say(errors.voucher_date?.message)}
              </div>
              <div className={cn(field, "@lg:col-span-2")}>
                <Label htmlFor="voucher-payee">{w.payee}</Label>
                <Input id="voucher-payee" maxLength={120} readOnly={Boolean(request)} className="read-only:bg-muted" {...form.register("payee")} aria-invalid={Boolean(errors.payee)} />
                {say(errors.payee?.message)}
              </div>
            </div>
          </GlanceCard>
          <GlanceCard icon={ListPlus} title={w.particulars} hint={w.particularsSay} value={String(fields.fields.length)} unit={w.lines(fields.fields.length)} width="all">
            <ol className="grid gap-2">
              {fields.fields.map((line, index) => (
                <li key={line.id} className="space-y-3 rounded-2xl bg-background p-3.5">
                  <div className="flex min-h-9 items-center justify-between gap-2">
                    <h3 className="text-[15px] font-semibold">{w.line(index + 1)}</h3>
                    {fields.fields.length > 1 ? (
                      <Button type="button" variant="ghost" size="sm" className="pointer-coarse:min-h-11" onClick={() => fields.remove(index)}>
                        <Trash2 />
                        {w.remove}
                      </Button>
                    ) : null}
                  </div>
                  <div className="grid grid-cols-1 gap-3 @lg:grid-cols-[minmax(0,1fr)_11rem]">
                    <div className={field}>
                      <Label htmlFor={`voucher-particulars-${index}`}>{w.particulars}</Label>
                      <Textarea id={`voucher-particulars-${index}`} rows={2} maxLength={300} placeholder={w.example} className="min-h-12 bg-card text-base md:text-[15px]" {...form.register(`items.${index}.particulars`)} aria-invalid={Boolean(errors.items?.[index]?.particulars)} />
                      {say(errors.items?.[index]?.particulars?.message)}
                    </div>
                    <div className={field}>
                      <Label htmlFor={`voucher-amount-${index}`}>{w.amount}</Label>
                      <Input id={`voucher-amount-${index}`} inputMode="decimal" autoComplete="off" placeholder="0.00" maxLength={13} className="text-right font-semibold tabular-nums" {...form.register(`items.${index}.amount`)} aria-invalid={Boolean(errors.items?.[index]?.amount)} />
                      {say(errors.items?.[index]?.amount?.message)}
                    </div>
                  </div>
                </li>
              ))}
            </ol>
            <Button type="button" variant="outline" className="h-12 px-5 text-[15px] sm:self-start" disabled={fields.fields.length >= MAX_VOUCHER_LINES} onClick={() => fields.append({ particulars: "", amount: "" })}>
              <Plus />
              {w.add}
            </Button>
          </GlanceCard>
        </fieldset>

        {/* the total and the buttons: beside the form on a computer, above the bottom menu on a phone; always in sight */}
        <section ref={stepAside} aria-label={w.total} className={cn(barPlace, "flex min-w-0 flex-col gap-2 rounded-[1.25rem] bg-card p-3 shadow-[0_4px_24px_#0000001f] ring-1 ring-foreground/5 sm:gap-3 sm:p-5 @4xl:top-6 @4xl:bottom-auto @4xl:col-span-5 @4xl:gap-4 @4xl:p-6 @4xl:shadow-[0_1px_2px_#0000000a] dark:ring-foreground/10")}>
          <div className="flex items-baseline justify-between gap-3 @4xl:flex-col @4xl:gap-1">
            <p className="flex items-center gap-2 text-[15px] font-semibold"><Banknote className="size-4.5 text-brand-text" aria-hidden />{w.total}</p>
            <p className="text-[22px] leading-none sm:text-[26px] font-bold tracking-[-0.04em] tabular-nums @4xl:text-[40px]">{formatPHP(total / 100)}</p>
          </div>
          {limit !== null ? (
            <div className="space-y-1.5">
              <div aria-hidden className="h-1.5 sm:h-2.5 overflow-hidden rounded-full bg-muted"><span className={cn("block h-full rounded-full transition-[width]", tooLarge ? "bg-[#d99a2b]" : "bg-brand")} style={{ width: `${share}%` }} /></div>
              <p className="text-[13px] text-muted-foreground max-sm:hidden">{w.limit(formatPHP(limit / 100))}</p>
              <p className={cn("text-[13px] leading-snug @4xl:text-[15px]", tooLarge ? "font-semibold text-wait" : "text-muted-foreground max-sm:sr-only")}>{request?.approver_cleared ? w.cleared : tooLarge ? w.above : w.within}</p>
            </div>
          ) : null}
          {/* beside the buttons, so it is seen on a phone too */}
          {error ? (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}
          <div className="flex gap-2 max-sm:flex-row-reverse @4xl:flex-col">
            {tooLarge ? (
              <Button className={cn(mainButton, "max-sm:min-h-12 max-sm:w-auto max-sm:min-w-0 max-sm:flex-1 max-sm:px-3 max-sm:py-1 max-sm:text-[15px] max-sm:leading-tight max-[359px]:px-2 max-[359px]:text-[14px] pointer-coarse:max-sm:min-h-12 @4xl:w-full")} nativeButton={false} render={<Link href="/requests/new" />}>
                {w.requestFirst}
              </Button>
            ) : !edit ? (
              <Button type="button" className={cn(mainButton, "max-sm:min-h-12 max-sm:w-auto max-sm:min-w-0 max-sm:flex-1 max-sm:px-3 max-sm:py-1 max-sm:text-[15px] max-sm:leading-tight max-[359px]:px-2 max-[359px]:text-[14px] pointer-coarse:max-sm:min-h-12 @4xl:w-full")} disabled={pending} onClick={() => void save(true)}>
                {w.saveRelease}
              </Button>
            ) : null}
            <Button type="submit" variant={edit && !tooLarge ? "default" : "outline"} className={edit && !tooLarge ? cn(mainButton, "@4xl:w-full") : cn(sideButton, "h-13 max-sm:h-12 max-sm:flex-none max-sm:max-w-[38%] max-[359px]:max-w-[46%] max-sm:min-w-0 max-sm:shrink-0 max-sm:px-3 max-sm:text-[14px] max-sm:leading-tight max-sm:whitespace-normal max-[359px]:px-2 max-[359px]:text-[13px] @4xl:h-12 @4xl:w-full")} disabled={pending || tooLarge}>
              {pending ? w.saving : edit ? w.saveChanges : w.saveDraft}
            </Button>
          </div>
        </section>
      </div>
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title={w.releaseQ}
        description={w.releaseBody}
        confirmLabel={w.releaseYes}
        pending={pending}
        onConfirm={() => void save(true)}
      >
        <p className="text-[30px] leading-none font-bold tracking-[-0.03em] tabular-nums">{formatPHP(total / 100)}</p>
      </ConfirmDialog>
    </form>
  );
}
