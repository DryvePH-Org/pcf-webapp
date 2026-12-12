"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import { toast } from "sonner";

import { correctRequestAmount, previewRequestAmountCorrection, type AmountPreview } from "@/actions/admin-corrections";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { formatPHP } from "@/lib/money";
import { usePending } from "@/lib/use-single-flight";

// Administrators only: correct the amount of a request after it was approved or its cash released. The request, its
// voucher and the liquidation's amount received change together. Needs the administrator's own password and a written
// reason, and is logged.
export function RequestAmountCorrection({ id, requestNo, amount }: { id: string; requestNo: string; amount: number }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState<AmountPreview | null>(null);
  const [value, setValue] = useState(amount.toFixed(2));
  const [reason, setReason] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy, isBusy] = usePending();

  async function openDialog() {
    setError("");
    setPassword("");
    setPreview(null);
    setValue(amount.toFixed(2));
    setOpen(true);
    const result = await previewRequestAmountCorrection(id).catch(() => null);
    if (!result) setError("Could not check this request. Close this and try again.");
    else if (!result.ok) setError(result.error);
    else setPreview(result.preview);
  }

  async function confirm() {
    if (isBusy()) return;
    setError("");
    setBusy(true);
    try {
      const result = await correctRequestAmount({ id, amount: value, reason, password });
      if (!result.ok) {
        setError(result.error);
        setPassword("");
        return;
      }
      setOpen(false);
      toast.success(`${result.requestNo}: ${formatPHP(result.before)} is now ${formatPHP(result.after)}${result.pcv ? ` on the request and voucher ${result.pcv}` : ""}.`);
      router.refresh();
    } catch {
      setError("Could not complete it. Check the request before trying again.");
    } finally {
      setBusy(false);
    }
  }

  const blocked = (preview?.blockers.length ?? 0) > 0;
  const ready = Boolean(preview) && !blocked && reason.trim().length >= 5 && password.length > 0 && Number(value) > 0;
  return (
    <Card className="print:hidden border-amber-300 dark:border-amber-800">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <ShieldAlert aria-hidden className="size-4" />
          Administrator correction
        </CardTitle>
        <CardDescription>
          Wrong amount? Correct it on the request, its voucher and the liquidation at once. You confirm with your password and a reason, and it is logged.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Button type="button" variant="outline" onClick={() => void openDialog()}>
          Correct the amount…
        </Button>
      </CardContent>
      <ConfirmDialog
        open={open}
        onOpenChange={(next) => !busy && setOpen(next)}
        title={`Correct the amount of ${requestNo}`}
        description={`It is ${formatPHP(amount)} now.`}
        confirmLabel="Correct the amount"
        pending={busy}
        onConfirm={() => {
          if (!ready) {
            setError(blocked ? "Fix what is stopping it first." : "Enter the amount, write the reason and type your password.");
            return;
          }
          void confirm();
        }}
      >
        <div className="space-y-4">
          {preview ? (
            <div className="space-y-2 text-sm">
              <p>
                {preview.owner}
                {preview.pcv ? ` · voucher ${preview.pcv}${preview.released ? " (cash released)" : ""}` : " · no voucher yet"}
                {preview.liquidation_status ? ` · liquidation ${preview.liquidation_status}, spent ${formatPHP(preview.spent ?? 0)}` : ""}
              </p>
              {preview.released ? <p className="text-muted-foreground">The fund balance follows the new amount. Hand over or take back the cash difference yourself.</p> : null}
              {blocked ? (
                <Alert variant="destructive">
                  <AlertDescription>
                    <ul className="list-disc space-y-1 pl-4">
                      {preview.blockers.map((text) => (
                        <li key={text}>{text}</li>
                      ))}
                    </ul>
                  </AlertDescription>
                </Alert>
              ) : null}
            </div>
          ) : !error ? (
            <p className="text-sm text-muted-foreground">Checking…</p>
          ) : null}
          <div className="space-y-2">
            <Label htmlFor="amount-correction-value">Correct amount (₱)</Label>
            <Input id="amount-correction-value" inputMode="decimal" value={value} onChange={(event) => setValue(event.target.value)} disabled={busy} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="amount-correction-reason">Reason</Label>
            <Textarea id="amount-correction-reason" rows={2} maxLength={300} value={reason} onChange={(event) => setReason(event.target.value)} disabled={busy} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="amount-correction-password">Your password</Label>
            <Input id="amount-correction-password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} disabled={busy} />
          </div>
          {error ? (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}
        </div>
      </ConfirmDialog>
    </Card>
  );
}
