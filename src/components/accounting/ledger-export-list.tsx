"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Download, FileSpreadsheet, Loader2, TriangleAlert, Upload } from "lucide-react";
import { toast } from "sonner";

import { Pill } from "@/components/shared/glance";
import { Button } from "@/components/ui/button";
import { useMessages } from "@/i18n/client";
import { formatDate } from "@/lib/dates";
import { formatPHP } from "@/lib/money";
import { cn } from "@/lib/utils";

export type ExportFund = { id: string; name: string; template: { fileName: string; uploadedAt: string } | null };

type Check = {
  matches: boolean;
  appClosing: number;
  report: { sheet: string; entries: number; capacity: number; totalOut: number; openingBalance: number | null; closingBalance: number | null; warnings: string[] };
};

async function failure(response: Response, fallback: string) {
  const body = await response.json().catch(() => null);
  return new Error(body?.error ?? fallback);
}

function FundExport({ fund, canUpload }: { fund: ExportFund; canUpload: boolean }) {
  const w = useMessages().accounting.ledgers;
  const money = (value: number | null) => (value === null ? w.unknown : formatPHP(value));
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<"upload" | "check" | "download" | null>(null);
  const [check, setCheck] = useState<Check | null>(null);
  const url = `/api/accounting/ledger-export?fund=${fund.id}`;

  async function run<T>(kind: "upload" | "check" | "download", work: () => Promise<T>) {
    setBusy(kind);
    try {
      return await work();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : w.failed);
    } finally {
      setBusy(null);
    }
  }

  const upload = (file: File) =>
    run("upload", async () => {
      const form = new FormData();
      form.set("fund", fund.id);
      form.set("file", file);
      const response = await fetch("/api/accounting/ledger-export", { method: "POST", body: form });
      if (!response.ok) throw await failure(response, w.uploadFailed);
      setCheck(null);
      toast.success(w.saved);
      router.refresh();
    });

  const runCheck = () =>
    run("check", async () => {
      const response = await fetch(`${url}&check=1`, { cache: "no-store", signal: AbortSignal.timeout(60000) });
      if (!response.ok) throw await failure(response, w.checkFailed);
      setCheck(await response.json());
    });

  const download = () =>
    run("download", async () => {
      const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(60000) });
      if (!response.ok) throw await failure(response, w.downloadFailed);
      const name = /filename="([^"]+)"/.exec(response.headers.get("content-disposition") ?? "")?.[1] ?? "pcf-ledger.xlsx";
      const object = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = object;
      link.download = name;
      document.body.append(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(object);
    });

  return (
    <section aria-label={fund.name} className="flex min-w-0 flex-col gap-4 rounded-[1.25rem] bg-card p-4 shadow-[0_1px_2px_#0000000a] ring-1 ring-foreground/[0.03] sm:p-5.5 dark:ring-foreground/10">
      <div className="flex flex-wrap items-center gap-2.5">
        <span aria-hidden className="grid size-8.5 shrink-0 place-items-center rounded-[11px] bg-brand-soft text-brand-text"><FileSpreadsheet className="size-4.5" /></span>
        <h2 className="min-w-0 flex-1 text-[15px] leading-snug font-semibold [overflow-wrap:anywhere]">{fund.name}</h2>
        <Pill tone={fund.template ? "good" : "none"}>{fund.template ? w.ready : w.missing}</Pill>
        <p className="w-full text-[13px] leading-snug text-muted-foreground [overflow-wrap:anywhere]">
          {fund.template ? w.file(fund.template.fileName, formatDate(fund.template.uploadedAt.slice(0, 10))) : canUpload ? w.uploadSay : w.askAdmin}
        </p>
      </div>

      {check ? (
        <div role={check.matches ? "status" : "alert"} className={cn("space-y-2 rounded-2xl px-3.5 py-3 text-[15px] leading-snug", check.matches ? "bg-good-soft text-good" : "bg-late-soft text-late")}>
          <p className="flex items-center gap-2 font-bold">{check.matches ? <CheckCircle2 className="size-4.5 shrink-0" /> : <TriangleAlert className="size-4.5 shrink-0" />}{check.matches ? w.matches : w.differs}</p>
          <dl className="grid grid-cols-2 gap-3">
            <div><dt className="text-[13px]">{w.closes}</dt><dd className="font-bold tabular-nums">{money(check.report.closingBalance)}</dd></div>
            <div><dt className="text-[13px]">{w.expects}</dt><dd className="font-bold tabular-nums">{money(check.appClosing)}</dd></div>
          </dl>
          <p className="text-[13px]">{w.result(check.report.entries, check.report.capacity, check.report.sheet, money(check.report.totalOut))}</p>
          {check.report.warnings.length > 0 ? <ul className="list-disc space-y-1 pl-5 text-[13px]">{check.report.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul> : null}
        </div>
      ) : null}

      <div className="mt-auto flex flex-wrap gap-2 empty:hidden">
        {fund.template ? (
          <>
            <Button type="button" className="h-12 px-5 text-[15px] max-sm:w-full" disabled={busy !== null} onClick={() => void download()}>
              {busy === "download" ? <Loader2 className="animate-spin" /> : <Download />}
              {w.download}
            </Button>
            <Button type="button" variant="outline" className="h-12 px-5 text-[15px] max-sm:flex-1" disabled={busy !== null} onClick={() => void runCheck()}>
              {busy === "check" ? <Loader2 className="animate-spin" /> : null}
              {w.check}
            </Button>
          </>
        ) : null}
        {canUpload ? (
          <>
            <input
              ref={input}
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) void upload(file);
              }}
            />
            <Button type="button" variant="outline" className="h-12 px-5 text-[15px] max-sm:flex-1" disabled={busy !== null} onClick={() => input.current?.click()}>
              {busy === "upload" ? <Loader2 className="animate-spin" /> : <Upload />}
              {fund.template ? w.replace : w.upload}
            </Button>
          </>
        ) : null}
      </div>
    </section>
  );
}

export function LedgerExportList({ funds, canUpload }: { funds: ExportFund[]; canUpload: boolean }) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {funds.map((fund) => (
        <FundExport key={fund.id} fund={fund} canUpload={canUpload} />
      ))}
    </div>
  );
}
