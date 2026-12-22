"use client";

import { BudgetVoiceInput } from "./voice-input";
import { useState } from "react";
import { usePending } from "@/lib/use-single-flight";
import { useRouter } from "next/navigation";
import { Send } from "lucide-react";
import { toast } from "sonner";

import { createBudgetRequest } from "@/actions/budget-requests";
import { FormModeBanner } from "@/components/shared/form-mode-banner";
import { Callout } from "@/components/shared/callout";
import { OptionSelect } from "@/components/shared/option-select";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { createBudgetRequestSchema } from "@/lib/validators/budget-request";
import { useMessages } from "@/i18n/client";

export type RequestFund = {
  id: string;
  name: string;
  custodian_names: string[];
};

const PURPOSE_MAX = 300;

function Required() {
  return (
    <span className="text-destructive" aria-hidden>
      *
    </span>
  );
}

export function RequestForm({
  funds,
  name,
  approverRoutes = {},
  selfApprovalFunds = [],
}: {
  funds: RequestFund[];
  name: string;
  // fund id -> approvers who review the request, for funds where the requester is a custodian
  approverRoutes?: Record<string, string[]>;
  // funds where the requester is a custodian and the fund lets her approve her own request
  selfApprovalFunds?: string[];
}) {
  const m = useMessages().requests.form;
  const router = useRouter();
  const [pending, setPending, isBusy] = usePending();
  const [error, setError] = useState<string | null>(null);
  const [fundId, setFundId] = useState(funds.length === 1 ? funds[0].id : "");
  const [amount, setAmount] = useState("");
  const [voiceBusy, setVoiceBusy] = useState(false);
  const [purpose, setPurpose] = useState("");
  const fund = funds.find((item) => item.id === fundId);

  async function submit(data: FormData) {
    const parsed = createBudgetRequestSchema.safeParse(
      Object.fromEntries(data),
    );
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? m.checkForm);
      return;
    }
    if (isBusy()) return;
    setPending(true);
    setError(null);
    let leaving = false;
    try {
      const result = await createBudgetRequest(parsed.data);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      toast.success(m.submitted);
      // The form stays disabled while the next page opens, so a late second
      // click cannot send the same request again.
      leaving = true;
      router.push(`/requests/${result.id}`);
      router.refresh();
    } catch {
      setError(m.submitFailed);
    } finally {
      if (!leaving) setPending(false);
    }
  }

  return (
    <div className="space-y-4">
      <FormModeBanner
        title={m.bannerTitle}
        hint={m.bannerHint}
      />
      <Callout tone="info" title={m.howTitle}>
        {m.howBody}
      </Callout>
      <Card>
        <CardContent>
          <form
            // A plain submit handler (not a form action) so the "Submitting..." state
            // shows the instant the button is clicked, not after the server answers.
            onSubmit={(event) => {
              event.preventDefault();
              void submit(new FormData(event.currentTarget));
            }}
            className="space-y-6"
          >
            <BudgetVoiceInput
              disabled={pending}
              onBusy={setVoiceBusy}
              onFill={(values) => {
                if (values.amount) setAmount(values.amount);
                if (values.purpose) setPurpose(values.purpose);
                if (values.fund_id) setFundId(values.fund_id);
              }}
            />
            <div className="space-y-2">
              <Label htmlFor="request-fund">
                {m.fund} <Required />
              </Label>
              <OptionSelect
                id="request-fund"
                name="fund_id"
                required
                disabled={pending || voiceBusy}
                value={fundId}
                onValueChange={setFundId}
                options={[
                  { value: "", label: m.chooseFund },
                  ...funds.map((item) => ({
                    value: item.id,
                    label: selfApprovalFunds.includes(item.id)
                      ? m.optionSelf(item.name)
                      : approverRoutes[item.id]
                      ? m.optionApprover(item.name, approverRoutes[item.id].join(", "))
                      : item.custodian_names.length
                        ? m.optionCustodian(item.name, item.custodian_names.join(", "))
                        : m.optionNoCustodian(item.name),
                  })),
                ]}
              />
              <p className="min-h-5 text-sm text-muted-foreground">
                {fund ? (
                  selfApprovalFunds.includes(fund.id) ? (
                    m.selfHint
                  ) : (
                    <>
                      {approverRoutes[fund.id] ? m.approverReviews : m.reviewedBy}
                      <span className="font-medium text-foreground">
                        {(approverRoutes[fund.id] ?? fund.custodian_names).join(", ") ||
                          m.noCustodian}
                      </span>
                      .
                    </>
                  )
                ) : (
                  m.pickFund
                )}
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="request-amount">
                {m.budgetNeeded} <Required />
              </Label>
              <div className="relative">
                <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-lg text-muted-foreground">
                  ₱
                </span>
                <Input
                  id="request-amount"
                  name="amount"
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                  inputMode="decimal"
                  placeholder="0.00"
                  required
                  disabled={pending || voiceBusy}
                  maxLength={13}
                  className="h-14 pl-9 text-xl font-semibold tabular-nums"
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="request-purpose">
                {m.purpose} <Required />
              </Label>
              <Textarea
                id="request-purpose"
                name="purpose"
                maxLength={PURPOSE_MAX}
                required
                rows={4}
                disabled={pending || voiceBusy}
                value={purpose}
                onChange={(event) => setPurpose(event.target.value)}
                placeholder={m.purposePlaceholder}
              />
              <p className="text-right text-xs text-muted-foreground tabular-nums">
                {purpose.length}/{PURPOSE_MAX}
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="request-name">
                {m.yourName} <Required />
              </Label>
              <Input
                id="request-name"
                name="requester_name"
                value={name}
                readOnly
                maxLength={100}
                required
                disabled={pending || voiceBusy}
              />
            </div>

            {error ? (
              <Alert variant="destructive">
                <AlertDescription>
                  {error}
                  {error === m.submitFailed || error.includes("reload the page") ? (
                    <button type="button" className="tap-link mt-1 block font-medium underline underline-offset-4" onClick={() => window.location.reload()}>
                      {m.reload}
                    </button>
                  ) : null}
                </AlertDescription>
              </Alert>
            ) : null}
            <div className="flex justify-end border-t pt-4">
              <Button type="submit" size="lg" disabled={pending || voiceBusy}>
                <Send />
                {pending ? m.submitting : m.submit}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
