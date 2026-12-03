"use client";

import { useState } from "react";
import { CloudUpload, Loader2 } from "lucide-react";

import { copyReceiptsBatch } from "@/actions/receipt-drive";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

type Progress = { done: number; total: number; uploaded: number; existed: number; failed: number };

// One button: copies every receipt picture to Google Drive, a few liquidations at a time, with a bar.
export function ReceiptBackup({ configured }: { configured: boolean }) {
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [error, setError] = useState("");
  const [finished, setFinished] = useState(false);

  async function run() {
    setRunning(true);
    setError("");
    setFinished(false);
    const sum = { uploaded: 0, existed: 0, failed: 0 };
    let next = 0;
    try {
      for (;;) {
        const batch = await copyReceiptsBatch(next);
        if (!batch.ok) {
          setError(batch.error);
          return;
        }
        sum.uploaded += batch.uploaded;
        sum.existed += batch.existed;
        sum.failed += batch.failed;
        next = batch.next;
        setProgress({ done: next, total: batch.total, ...sum });
        if (next >= batch.total) break;
      }
      setFinished(true);
    } catch {
      setError("The copy was interrupted. Press the button again; what is already in Drive is skipped.");
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="space-y-4">
      {!configured ? (
        <Alert>
          <AlertDescription>Google Drive is not connected yet. Do the setup steps below, then come back to this page.</AlertDescription>
        </Alert>
      ) : null}
      <div className="space-y-3 rounded-lg border p-4">
        <p className="text-sm text-muted-foreground">
          Copies every receipt picture of every filed liquidation to the Google Drive folder <strong>Petty Cash Receipts</strong>, sorted by fund, month and voucher number. Receipts already in Drive are skipped, so you can press it again at any time. New receipts are copied by themselves when a liquidation is approved.
        </p>
        <Button type="button" className="min-h-11" disabled={running || !configured} onClick={() => void run()}>
          {running ? <Loader2 className="animate-spin" aria-hidden /> : <CloudUpload aria-hidden />}
          {running ? "Copying…" : "Copy all receipts to Google Drive"}
        </Button>
        {progress ? (
          <div className="space-y-1.5" role="status" aria-live="polite">
            <div className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
              <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${(progress.done / Math.max(progress.total, 1)) * 100}%` }} />
            </div>
            <p className="text-sm">
              {progress.done} of {progress.total} liquidations · {progress.uploaded} receipts copied, {progress.existed} already in Drive
              {progress.failed ? `, ${progress.failed} failed (press the button again to retry them)` : ""}
              {finished ? ". Finished." : ""}
            </p>
          </div>
        ) : null}
        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
      </div>
    </div>
  );
}
