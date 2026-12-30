"use client";

import { useState } from "react";
import { CloudUpload, Loader2 } from "lucide-react";

import { copyReceiptsBatch } from "@/actions/receipt-drive";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { GlanceCard } from "@/components/shared/glance";
import { Button } from "@/components/ui/button";
import { useMessages } from "@/i18n/client";

type Progress = { done: number; total: number; uploaded: number; existed: number; failed: number };

// One button: copies every receipt picture to Google Drive, a few liquidations at a time, with a bar.
export function ReceiptBackup({ configured }: { configured: boolean }) {
  const w = useMessages().settings.backup;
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
      setError(w.interrupted);
    } finally {
      setRunning(false);
    }
  }

  return (
    <GlanceCard icon={CloudUpload} title={w.drive} hint={configured ? w.driveReady : w.driveNot} width="split">
      <p className="text-[15px] leading-snug">{configured ? w.driveSay : w.driveNotSay}</p>
      {progress ? (
        <div className="space-y-2 rounded-2xl bg-background p-3.5" role="status" aria-live="polite">
          <p className="font-semibold tabular-nums">{w.progress(progress.done, progress.total)}{finished ? ` · ${w.finished}` : ""}</p>
          <div className="h-3 overflow-hidden rounded-full bg-muted" aria-hidden>
            <div className="h-full rounded-full bg-brand transition-all" style={{ width: `${progress.total ? (progress.done / progress.total) * 100 : 100}%` }} />
          </div>
          <p className="text-[13px] leading-snug text-muted-foreground">{w.result(progress.uploaded, progress.existed)}</p>
          {progress.failed ? <p className="text-[13px] leading-snug text-late">{w.failed(progress.failed)}</p> : null}
        </div>
      ) : null}
      {error ? <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert> : null}
      <Button type="button" variant="outline" className="mt-auto h-auto min-h-13 max-w-full px-6 py-2 text-base font-bold whitespace-normal max-sm:w-full sm:self-start" disabled={running || !configured} onClick={() => void run()}>
        {running ? <Loader2 className="animate-spin" aria-hidden /> : <CloudUpload aria-hidden />}
        {running ? w.copying : w.driveButton}
      </Button>
    </GlanceCard>
  );
}
