"use client";

import { ArrowRight } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { createBudgetRequest } from "@/actions/budget-requests";
import { RequestModeChoice } from "@/components/requests/request-mode-choice";
import { VoiceRecorder, type HeardRequest } from "@/components/requests/voice-recorder";
import { ActionBar } from "@/components/shared/action-bar";
import { mainButton, rowClass } from "@/components/shared/glance";
import { ResponsiveDialog } from "@/components/shared/responsive-dialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useMessages } from "@/i18n/client";
import { formatPHP, isPositiveMoney } from "@/lib/money";
import { rememberRequestMode, type PastRequest, type RequestMode } from "@/lib/request-mode";
import { usePending } from "@/lib/use-single-flight";
import { cn } from "@/lib/utils";

export type RequestFund = { id: string; name: string; custodian_names: string[] };

const PURPOSE_MAX = 300;
const plain = (amount: string) => amount.replace(/[,\s₱]/g, "");

function FieldError({ id, children }: { id: string; children: string }) {
  return <p id={id} className="text-sm text-destructive">{children}</p>;
}

// One request, by voice or on the form. Voice fills the same fields, so switching keeps what is there.
export function RequestFlow({
  initialMode,
  funds,
  name,
  past,
  approverRoutes = {},
  selfApprovalFunds = [],
}: {
  initialMode: RequestMode | null;
  funds: RequestFund[];
  name: string;
  // the person's latest different requests, newest first
  past: PastRequest[];
  // fund id -> approvers who review the request, for funds where the requester is a custodian
  approverRoutes?: Record<string, string[]>;
  // funds where the requester is a custodian and the fund lets them approve their own request
  selfApprovalFunds?: string[];
}) {
  const words = useMessages().requests;
  const m = words.form;
  const router = useRouter();
  const [mode, setMode] = useState(initialMode);
  const [heard, setHeard] = useState<HeardRequest | null>(null);
  const [fundId, setFundId] = useState(funds.length === 1 ? funds[0].id : (past[0]?.fund_id ?? ""));
  const [amount, setAmount] = useState("");
  const [purpose, setPurpose] = useState("");
  const [tried, setTried] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [pickingFund, setPickingFund] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending, isBusy] = usePending();
  const amountRef = useRef<HTMLInputElement>(null);
  const purposeRef = useRef<HTMLTextAreaElement>(null);
  const fundRef = useRef<HTMLDivElement>(null);

  const fund = funds.find((item) => item.id === fundId);
  const amountOk = isPositiveMoney(plain(amount));

  function switchTo(next: RequestMode) {
    rememberRequestMode(next);
    setMode(next);
    setTried(false);
    setError(null);
    window.history.replaceState(null, "", `/requests/new?mode=${next}`);
  }

  if (!mode) {
    return (
      <section className="space-y-4">
        <h2 className="text-lg font-bold tracking-tight">{words.choose.title}</h2>
        <RequestModeChoice onChoose={switchTo} />
      </section>
    );
  }

  function reviewLine(item: RequestFund) {
    if (selfApprovalFunds.includes(item.id)) return m.selfHint;
    if (approverRoutes[item.id]) return m.approverReviews(approverRoutes[item.id].join(", "));
    return m.reviewedBy(item.custodian_names.join(", ") || m.noCustodian);
  }

  async function send() {
    if (isBusy()) return;
    setPending(true);
    setError(null);
    let leaving = false;
    try {
      const result = await createBudgetRequest({ fund_id: fundId, requester_name: name, amount: plain(amount), purpose });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      toast.success(m.submitted);
      // Everything stays disabled while the next page opens, so a late second click cannot send the same request again.
      leaving = true;
      router.push(`/requests/${result.id}`);
      router.refresh();
    } catch {
      setError(m.submitFailed);
    } finally {
      if (!leaving) {
        setPending(false);
        setConfirming(false);
      }
    }
  }

  const byVoice = mode === "voice";

  function next() {
    setTried(true);
    setError(null);
    if (!amountOk) return amountRef.current?.focus();
    if (!purpose.trim()) return purposeRef.current?.focus();
    if (!fund) return fundRef.current?.querySelector("button")?.focus();
    // After speaking, this screen already is the check. On the form a last look comes first.
    if (byVoice) void send();
    else setConfirming(true);
  }

  const heading = (title: string) => (
    <div className="flex items-center justify-between gap-3">
      <h2 className="min-w-0 text-lg leading-snug font-bold tracking-tight">{title}</h2>
      <Button variant="outline" className="h-11 shrink-0 px-4" disabled={pending} onClick={() => switchTo(byVoice ? "form" : "voice")}>
        {byVoice ? words.choose.useForm : words.choose.useVoice}
      </Button>
    </div>
  );

  if (byVoice && !heard) {
    return (
      <div className="space-y-4">
        {heading(words.choose.voiceName)}
        <VoiceRecorder
          fundNames={funds.map((item) => item.name)}
          onUseForm={() => switchTo("form")}
          onHeard={(result) => {
            setHeard(result);
            setAmount(result.amount);
            setPurpose(result.purpose);
            if (result.fund_id) setFundId(result.fund_id);
            setTried(false);
          }}
        />
      </div>
    );
  }

  const missedAmount = byVoice && !heard?.amount && !amountOk;
  const amountError = missedAmount ? words.voice.missedAmount : tried && !amountOk ? m.needAmount : null;
  const purposeError = tried && !purpose.trim() ? m.needPurpose : null;

  const fundList = (
    <div className="grid gap-2">
      {funds.map((item) => (
        <button
          key={item.id}
          type="button"
          disabled={pending}
          aria-pressed={item.id === fundId}
          onClick={() => {
            setFundId(item.id);
            setPickingFund(false);
          }}
          className={cn(
            rowClass,
            "min-h-14 flex-col items-start gap-0 px-4",
            item.id === fundId && "bg-brand-soft ring-2 ring-brand ring-inset hover:bg-brand-soft",
          )}
        >
          <span className="block font-semibold">{item.name}</span>
          <span className="block text-sm text-muted-foreground">{(approverRoutes[item.id] ?? item.custodian_names).join(", ") || m.noCustodian}</span>
        </button>
      ))}
    </div>
  );

  const fundField = fund ? (
    <div className={cn("flex items-center justify-between gap-3", "rounded-2xl bg-background p-3.5")}>
      <div className="min-w-0">
        <p className="text-[13px] text-muted-foreground">{m.from}</p>
        <p className="text-[17px] leading-snug font-bold">{fund.name}</p>
        <p className="text-[13px] leading-snug text-muted-foreground">{reviewLine(fund)}</p>
      </div>
      {funds.length > 1 ? <Button variant="outline" className="h-11 shrink-0 px-4" disabled={pending} onClick={() => setPickingFund(true)}>{m.change}</Button> : null}
    </div>
  ) : (
    <div ref={fundRef} role="group" aria-labelledby="request-fund-label" className="space-y-2">
      <p id="request-fund-label" className="text-base font-semibold">{m.whichFund}</p>
      {fundList}
      {tried ? <FieldError id="request-fund-error">{m.needFund}</FieldError> : null}
    </div>
  );

  return (
    <div className="space-y-5">
      {heading(byVoice ? words.voice.check : words.choose.formName)}

      {byVoice && heard ? (
        <div className="rounded-2xl bg-brand-soft px-4 py-3">
          <p className="text-[13px] text-muted-foreground">{words.voice.heard}</p>
          <p className="text-[17px] leading-snug font-semibold break-words">“{heard.transcript}”</p>
          <Button variant="link" className="px-0 underline" disabled={pending} onClick={() => { setHeard(null); setError(null); }}>{words.voice.again}</Button>
        </div>
      ) : past.length ? (
        <div className="space-y-2">
          <p className="text-[13px] font-semibold text-muted-foreground">{m.again}</p>
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
            {past.map((item) => (
              <button
                key={`${item.fund_id}-${item.amount}-${item.purpose}`}
                type="button"
                disabled={pending}
                onClick={() => {
                  setAmount(item.amount);
                  setPurpose(item.purpose);
                  setFundId(item.fund_id);
                  setTried(false);
                }}
                className="w-40 shrink-0 rounded-2xl bg-card px-3.5 py-3 text-left ring-1 ring-foreground/10 outline-none ring-inset hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <span className="block text-[17px] font-bold tabular-nums">{formatPHP(item.amount)}</span>
                <span className="block truncate text-sm text-muted-foreground">{item.purpose}</span>
              </button>
            ))}
          </div>
        </div>
      ) : null}

      <form
        noValidate
        className="space-y-5 rounded-[1.25rem] bg-card p-4 shadow-[0_1px_2px_#0000000a] ring-1 ring-foreground/[0.03] sm:p-6 dark:ring-foreground/10"
        // A plain submit handler (not a form action) so the "Sending..." state shows the instant the button is clicked.
        onSubmit={(event) => {
          event.preventDefault();
          next();
        }}
      >
        {byVoice ? fundField : null}
        <div className="space-y-2">
          <Label htmlFor="request-amount" className="text-base font-semibold">{m.howMuch}</Label>
          <div className="relative">
            <span aria-hidden className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-[28px] text-muted-foreground">₱</span>
            <Input
              ref={amountRef}
              id="request-amount"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              inputMode="decimal"
              autoComplete="off"
              placeholder="0.00"
              maxLength={16}
              disabled={pending}
              aria-invalid={Boolean(amountError)}
              aria-describedby={amountError ? "request-amount-error" : undefined}
              className="h-18 rounded-2xl pl-12 text-[34px] font-bold tracking-tight tabular-nums md:text-[34px]"
            />
          </div>
          {amountError ? <FieldError id="request-amount-error">{amountError}</FieldError> : null}
        </div>
        <div className="space-y-2">
          <Label htmlFor="request-purpose" className="text-base font-semibold">{m.whatFor}</Label>
          <Textarea
            ref={purposeRef}
            id="request-purpose"
            value={purpose}
            onChange={(event) => setPurpose(event.target.value)}
            maxLength={PURPOSE_MAX}
            rows={3}
            placeholder={m.purposePlaceholder}
            disabled={pending}
            aria-invalid={Boolean(purposeError)}
            aria-describedby={purposeError ? "request-purpose-error" : undefined}
            className="rounded-2xl p-3.5 text-[17px] md:text-[17px]"
          />
          {purposeError ? <FieldError id="request-purpose-error">{purposeError}</FieldError> : null}
        </div>
        {byVoice ? null : fundField}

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

        <ActionBar className="-mx-2 rounded-[2rem] border-0 bg-card p-2 shadow-[0_-8px_16px_var(--card)] backdrop-blur-none sm:p-2">
          <Button type="submit" className={cn(mainButton, "min-h-13 w-full text-lg sm:min-h-15")} disabled={pending}>
            {byVoice ? (pending ? m.sending : m.send) : <>{m.review}<ArrowRight /></>}
          </Button>
        </ActionBar>
      </form>

      <ResponsiveDialog open={pickingFund} onOpenChange={setPickingFund} title={m.whichFund}>
        {fundList}
      </ResponsiveDialog>

      <ResponsiveDialog open={confirming} onOpenChange={(open) => !pending && setConfirming(open)} title={m.confirmTitle}>
        <div className="space-y-2">
          <p className="text-[40px] leading-none font-bold tracking-[-0.04em] tabular-nums">{amountOk ? formatPHP(plain(amount)) : null}</p>
          <p className="text-[17px] leading-snug break-words">{purpose}</p>
          {fund ? <p className="text-sm text-muted-foreground">{m.from} <span className="font-semibold text-foreground">{fund.name}</span> · {reviewLine(fund)}</p> : null}
          <p className="text-sm text-muted-foreground">{m.noCashYet}</p>
        </div>
        <div className="grid grid-cols-[auto_1fr] gap-2">
          <Button variant="outline" className="h-13 px-6 text-base" disabled={pending} onClick={() => setConfirming(false)}>{m.edit}</Button>
          <Button className="h-13 text-base font-bold" disabled={pending} onClick={() => void send()}>{pending ? m.sending : m.send}</Button>
        </div>
      </ResponsiveDialog>
    </div>
  );
}
