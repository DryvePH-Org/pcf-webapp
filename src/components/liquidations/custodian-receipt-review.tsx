"use client";

import { ReceiptGallery } from "./receipt-gallery";
import { ReceiptPhoto } from "./receipt-photo";
import type { ReadNote } from "@/lib/receipt-prefill";
import { canExtractLiquidationAttachment } from "@/lib/liquidation-attachment";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { usePending } from "@/lib/use-single-flight";
import { useRouter } from "next/navigation";
import { ChevronDown, CircleCheck, Loader2, Plus, Sparkles, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  saveCustodianReceipts,
  extractCustodianReceipt,
} from "@/actions/custodian-receipts";
import { uploadLiquidationReceipt } from "@/lib/liquidation-receipts";
import { parseMoney } from "@/lib/money";
import { needsExtraction, runExtractionQueue, type BatchEvent, type BatchSummary, type LineStatus } from "@/lib/receipt-batch";
import { custodianReceiptSchema, type CustodianReceipt } from "@/lib/validators/custodian-receipts";
import { formatDate } from "@/lib/dates";
import { NaButton } from "@/components/shared/na-button";
import { applyShared, deriveShared, fillEmptyNa, ownAfterEdit, type PlateAccess } from "@/lib/plate-sharing";
import { SheetApprovalControl } from "@/components/sheets/approval-control";
import { DatabaseApprovalControl } from "@/components/liquidations/database-approval-control";
import { stepAside } from "@/components/shared/action-bar";
import { MoneyText } from "@/components/shared/money-text";
import { OptionSelect } from "@/components/shared/option-select";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
} from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";

const reviewStorageKey = (id: string, revision: number) => `pcf:receipt-review:${id}:${revision}`;
const subscribeNothing = () => () => undefined;

const plateAccess: PlateAccess<CustodianReceipt> = {
  get: (line) => line.plate,
  set: (line, plate) => ({ ...line, plate }),
};

// How each receipt entry shows where it is in the "Extract all receipts" queue.
const LINE_STATUS: Record<LineStatus, { label: string; tone: string }> = {
  waiting: { label: "Waiting in line", tone: "bg-muted text-muted-foreground" },
  reading: { label: "Reading…", tone: "bg-blue-100 text-blue-900 dark:bg-blue-950 dark:text-blue-100" },
  paused: { label: "Short pause, then it continues", tone: "bg-amber-100 text-amber-950 dark:bg-wait-soft dark:text-wait" },
  filled: { label: "Filled in", tone: "bg-emerald-100 text-emerald-900 dark:bg-good-soft dark:text-good" },
  unclear: { label: "Nothing clear, enter it yourself", tone: "bg-amber-100 text-amber-950 dark:bg-wait-soft dark:text-wait" },
  failed: { label: "Could not be read", tone: "bg-red-100 text-red-900 dark:bg-late-soft dark:text-late" },
  skipped: { label: "Already filled in", tone: "bg-muted text-muted-foreground" },
  stopped: { label: "Not read", tone: "bg-muted text-muted-foreground" },
};

// What an entry still needs before it can be saved, in a few plain words (the same rules the server checks).
const MISSING_LABEL: Record<string, string> = {
  particulars: "description",
  amount: "amount",
  supplier: "supplier",
  tin: "TIN",
  tag: "tag",
  expense_date: "date",
  physical_checked: "your check",
};
function missingOf(line: CustodianReceipt): string[] {
  const parsed = custodianReceiptSchema.safeParse(line);
  if (parsed.success) return [];
  const names = new Set<string>();
  for (const issue of parsed.error.issues) names.add(MISSING_LABEL[String(issue.path[0] ?? "supplier")] ?? "supplier");
  return [...names];
}

type BatchState = {
  running: boolean;
  stopping: boolean;
  statuses: Record<string, LineStatus>;
  errors: Record<string, string>;
  total: number;
  pause: { seconds: number; reason: "limit" | "gap" } | null;
  summary: BatchSummary | null;
};

function ReceiptReviewForm({
  id,
  revision,
  initial,
  tags,
  total,
  advance,
  filingDate,
  urls,
  aiReady,
  reviewSaved,
  companies = [],
  databaseOnly = false,
  requested = [],
  restored = false,
  reviewedByOther = false,
  readNotes = {},
  pictures = {},
}: {
  id: string;
  revision: number;
  initial: CustodianReceipt[];
  tags: string[];
  total: number;
  advance?: number;
  filingDate: string;
  urls: Record<string, string>;
  aiReady: boolean;
  reviewSaved: boolean;
  // Companies an expense can be charged to; empty when the sheet has no COMPANY column.
  companies?: readonly string[];
  // The fund keeps its ledger in the app only: approval needs no sheet update.
  databaseOnly?: boolean;
  // What the requester reported, line by line, to show where the review differs
  requested?: { particulars: string; amount: string }[];
  // the lines came back from this device after a refresh
  restored?: boolean;
  // a review that matches was saved, but by someone else
  reviewedByOther?: boolean;
  // what the background reader found in each entry's photo, and anything that looks off
  readNotes?: Record<string, ReadNote>;
  // every picture of a receipt (main one first), by the receipt's path
  pictures?: Record<string, string[]>;
}) {
  const router = useRouter();
  const [lines, setLines] = useState(initial);
  // One plate number for every entry, typed once; an entry with a different plate keeps its own.
  const [sharedPlate, setSharedPlate] = useState(() => deriveShared(initial, plateAccess).shared);
  const [ownPlate, setOwnPlate] = useState<string[]>(() => deriveShared(initial, plateAccess).own);
  const [customTags, setCustomTags] = useState<Record<string, boolean>>({});
  const [uploading, setUploading] = useState<string | null>(null);
  const [reading, setReading] = useState<string | null>(null);
  const [batch, setBatch] = useState<BatchState | null>(null);
  const stopQueue = useRef(false);
  // leaving the page ends the queue
  useEffect(() => () => void (stopQueue.current = true), []);
  const [busy, setBusy, isBusy] = usePending();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(restored ? "Your unsaved entries were restored from this device. Check them, then save." : "");
  const [extractionWarnings, setExtractionWarnings] = useState<string[]>([]);
  const [dirty, setDirty] = useState(restored);
  // What is typed here survives a refresh: it is kept on this device until the review is saved.
  const storageKey = reviewStorageKey(id, revision);
  useEffect(() => {
    if (!dirty) return;
    try {
      window.localStorage.setItem(storageKey, JSON.stringify({ lines }));
    } catch {
      // not worth stopping the review for
    }
  }, [lines, dirty, storageKey]);
  const sum = lines.reduce(
    (amount, line) => amount + (parseMoney(line.amount) ?? 0),
    0,
  );
  // receipt photos that still lack a supplier or a TIN: what "Extract all receipts" would read
  const readable = lines.filter((line) =>
    needsExtraction({ id: line.id, path: canExtractLiquidationAttachment(line.receipt_path) ? line.receipt_path : "", supplier: line.supplier, tin: line.tin }),
  ).length;
  function update(index: number, patch: Partial<CustodianReceipt>) {
    setLines((current) =>
      current.map((line, i) => (i === index ? { ...line, ...patch } : line)),
    );
    setDirty(true);
    setNotice("");
  }
  function changeSharedPlate(plate: string) {
    setSharedPlate(plate);
    setLines((current) => applyShared(current, plate, ownPlate, plateAccess));
    setDirty(true);
    setNotice("");
  }
  function changeLinePlate(index: number, plate: string) {
    const id = lines[index].id;
    setOwnPlate((current) => ownAfterEdit(current, id, plate, sharedPlate));
    update(index, { plate });
  }
  // N/A in every empty field that can take it (supplier, TIN, plate, receipt number), never over what is typed.
  function fillAllNa() {
    const { lines: next, filled } = fillEmptyNa(lines, ["supplier", "tin", "plate", "receipt_number"] as const);
    if (!filled) {
      setNotice("There is no empty field left to mark N/A.");
      return;
    }
    setLines(next);
    setOwnPlate(deriveShared(next, plateAccess).own);
    setDirty(true);
    setNotice(`N/A filled in ${filled} empty ${filled === 1 ? "field" : "fields"} (supplier, TIN, plate and receipt number). Check them, and type over any that are not N/A.`);
  }
  async function readPhoto(index: number, path: string) {
    setReading(lines[index].id);
    setExtractionWarnings([]);
    setError("");
    setNotice("");
    try {
      const result = await extractCustodianReceipt(id, path);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setExtractionWarnings(result.warnings);
      // only the supplier and the TIN come from the picture; the amount, date and the rest are never touched
      const populated = Object.fromEntries(
        Object.entries(result.suggestion).filter(([key, value]) => (key === "supplier" || key === "tin") && value !== ""),
      );
      if (Object.keys(populated).length === 0) {
        setNotice("The picture did not show a clear supplier or TIN. Enter them yourself. The amount and date were not changed.");
        return;
      }
      update(index, { ...populated, physical_checked: false });
      setNotice(
        "The supplier and TIN were filled in from the picture. The amount, date and other fields were not changed. Check them against the physical receipt.",
      );
    } catch {
      setError(
        "Extraction interrupted. Enter the receipt details manually or try again.",
      );
    } finally {
      setReading(null);
    }
  }
  async function extract(index: number, path: string) {
    if (isBusy()) return;
    setBusy(true);
    try {
      await readPhoto(index, path);
    } finally {
      setBusy(false);
    }
  }
  // Reads every receipt picture one after another (see receipt-batch.ts). Only supplier and TIN are filled in, and only
  // where they are still empty; the amount and the date are never touched.
  async function extractAll() {
    if (isBusy()) return;
    const input = lines.map((line) => ({
      id: line.id,
      path: aiReady && canExtractLiquidationAttachment(line.receipt_path) ? line.receipt_path : "",
      supplier: line.supplier,
      tin: line.tin,
    }));
    const queued = input.filter(needsExtraction).length;
    if (queued === 0) return;
    setBusy(true);
    stopQueue.current = false;
    setError("");
    setNotice("");
    setExtractionWarnings([]);
    setBatch({ running: true, stopping: false, statuses: {}, errors: {}, total: queued, pause: null, summary: null });
    function onEvent(event: BatchEvent) {
      if (event.type === "status") {
        setBatch((current) =>
          current && { ...current, statuses: { ...current.statuses, [event.id]: event.status }, errors: event.error ? { ...current.errors, [event.id]: event.error } : current.errors },
        );
      } else if (event.type === "fill") {
        setLines((current) => current.map((line) => (line.id === event.id ? { ...line, ...event.patch, physical_checked: false } : line)));
        setDirty(true);
      } else {
        setBatch((current) => current && { ...current, pause: event.seconds > 0 ? { seconds: event.seconds, reason: event.reason } : null });
      }
    }
    try {
      const summary = await runExtractionQueue(input, {
        extract: async (line) => {
          const result = await extractCustodianReceipt(id, line.path);
          if (!result.ok) return { ok: false, error: result.error, retryAfter: "retryAfter" in result ? result.retryAfter : undefined };
          return { ok: true, suggestion: result.suggestion, warnings: result.warnings };
        },
        onEvent,
        sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
        shouldStop: () => stopQueue.current,
      });
      setExtractionWarnings(summary.warnings);
      setBatch((current) => current && { ...current, running: false, stopping: false, pause: null, summary });
    } catch {
      setError("Extraction interrupted. Enter the receipt details manually or try again.");
      setBatch((current) => current && { ...current, running: false, stopping: false, pause: null });
    } finally {
      setBusy(false);
    }
  }
  function stopExtractAll() {
    stopQueue.current = true;
    setBatch((current) => current && { ...current, stopping: true });
  }
  async function save() {
    if (isBusy()) return;
    setBusy(true);
    setError("");
    try {
      const result = await saveCustodianReceipts({ id, revision, lines });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      toast.success(
        sum === Math.round(total * 100)
          ? "Receipt review saved. Prepare the Google Sheets preview next."
          : "Review saved. The reviewed total is now the actual spending. Prepare the Google Sheets preview next.",
      );
      try {
        window.localStorage.removeItem(storageKey);
      } catch {
        // nothing to clean up
      }
      setDirty(false);
      router.refresh();
    } catch {
      setError(
        "Could not save the receipt review. Refresh before trying again.",
      );
    } finally {
      setBusy(false);
    }
  }
  const entryState = lines.map((line) => ({ missing: missingOf(line) }));
  const readyCount = entryState.filter((entry) => entry.missing.length === 0).length;
  const matches = sum === Math.round(total * 100);
  const running = Boolean(batch?.running);
  const finished = batch ? Object.values(batch.statuses).filter((status) => ["filled", "unclear", "failed", "stopped"].includes(status)).length : 0;
  const anyPhotos = aiReady && lines.some((line) => canExtractLiquidationAttachment(line.receipt_path));
  const [openByLine, setOpenByLine] = useState<Record<string, boolean>>({});

  // one labelled input; "N/A" sits inside the field for the ones that can take it
  function field(
    index: number,
    key: "particulars" | "amount" | "supplier" | "tin" | "expense_date" | "plate" | "receipt_number",
    label: string,
    options: { type?: string; na?: boolean; max?: number } = {},
  ) {
    const line = lines[index];
    const change = (value: string) => (key === "plate" ? changeLinePlate(index, value) : update(index, { [key]: value }));
    return (
      <div className="space-y-1.5">
        <Label htmlFor={`${key}-${line.id}`}>{label}</Label>
        <div className="relative">
          <Input
            id={`${key}-${line.id}`}
            type={options.type ?? "text"}
            inputMode={key === "amount" ? "decimal" : undefined}
            maxLength={options.max ?? 300}
            className={options.na ? "pr-16" : undefined}
            value={line[key]}
            onChange={(event) => change(event.target.value)}
          />
          {options.na ? <NaButton inline value={line[key]} onChange={change} /> : null}
        </div>
        {key === "plate" && ownPlate.includes(line.id) && sharedPlate.trim() ? (
          <button type="button" className="tap-link text-xs underline underline-offset-4" onClick={() => changeLinePlate(index, sharedPlate)}>
            Use the plate above ({sharedPlate})
          </button>
        ) : null}
      </div>
    );
  }

  // overflow stays visible so the Save / Approve bar at the bottom can stay on screen while the entries scroll
  return (
    <Card id="receipt-review" className="scroll-mt-24 overflow-visible print:hidden">
      <CardHeader>
        <CardTitle>Custodian receipt review</CardTitle>
        <CardDescription>Check each expense against its receipt. Entries turn green when they are ready to save.</CardDescription>
      </CardHeader>
      <CardContent className="min-w-0 space-y-4">
        <div className="grid gap-3 rounded-xl border bg-muted/30 p-4 sm:grid-cols-3">
          <div>
            <p className="text-xs text-muted-foreground">Cash received by employee</p>
            <MoneyText className="text-lg font-semibold" value={advance ?? total} />
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Actual spending reported</p>
            <MoneyText className="text-lg font-semibold" value={total} />
          </div>
          <div>
            <p className="text-xs text-muted-foreground">{(advance ?? total) >= total ? "Employee returns" : "Employee reimbursement due"}</p>
            <MoneyText className="text-lg font-semibold" value={Math.abs((advance ?? total) - total)} />
          </div>
        </div>

        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
        {notice ? (
          <Alert role="status">
            <AlertDescription>{notice}</AlertDescription>
          </Alert>
        ) : null}
        {extractionWarnings.length ? (
          <Alert>
            <AlertDescription>
              <ul className="list-disc space-y-1 pl-4">
                {extractionWarnings.map((warning) => (
                  <li key={warning}>{warning}</li>
                ))}
              </ul>
            </AlertDescription>
          </Alert>
        ) : null}
        {!tags.length ? (
          <Alert>
            <AlertDescription>No workbook tags are available. You can enter a tag now. Accounting can check your workbook assignment for Sheets delivery.</AlertDescription>
          </Alert>
        ) : null}

        <div className="space-y-3 rounded-lg border p-4" aria-live="polite">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 flex-1 space-y-1.5">
              <p className="text-sm font-medium" role="status">
                {running ? (
                  <span className="inline-flex items-center gap-2">
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                    {batch?.stopping ? "Stopping after this receipt…" : `Reading receipt ${Math.min(finished + 1, batch?.total ?? 1)} of ${batch?.total ?? 1}…`}
                  </span>
                ) : (
                  `${readyCount} of ${lines.length} ${lines.length === 1 ? "entry" : "entries"} ready`
                )}
              </p>
              <div className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
                <div
                  className={`h-full rounded-full transition-all ${running ? "bg-primary" : "bg-emerald-600"}`}
                  style={{ width: `${running ? (finished / Math.max(batch?.total ?? 1, 1)) * 100 : (readyCount / Math.max(lines.length, 1)) * 100}%` }}
                />
              </div>
            </div>
            {running ? (
              <Button type="button" variant="outline" disabled={batch?.stopping} onClick={stopExtractAll}>
                Stop
              </Button>
            ) : anyPhotos ? (
              <Button type="button" className="min-h-11 w-full sm:w-auto" disabled={busy || readable === 0} onClick={() => void extractAll()}>
                <Sparkles aria-hidden />
                Extract all receipts ({readable})
              </Button>
            ) : null}
          </div>
          {running ? (
            <p className="text-sm text-muted-foreground">
              {batch?.pause?.reason === "limit"
                ? `The reading service asked for a short pause. Continuing by itself in ${batch.pause.seconds} seconds. `
                : batch?.pause
                  ? `Next receipt in ${batch.pause.seconds} seconds. `
                  : "Please keep this page open. "}
              The pictures are read one at a time so the reading service is not overloaded.
            </p>
          ) : anyPhotos && !batch?.summary ? (
            <p className="text-xs text-muted-foreground">Extract all receipts reads the photos one at a time and fills only the empty supplier and TIN. The amount and date are never changed.</p>
          ) : null}
          {!running && batch?.summary ? (
            <Alert>
              <AlertDescription>
                Finished: {batch.summary.filled} filled in
                {batch.summary.unclear ? `, ${batch.summary.unclear} not clear enough to fill` : ""}
                {batch.summary.failed ? `, ${batch.summary.failed} could not be read` : ""}
                {batch.summary.stopped ? `, ${batch.summary.stopped} not read (stopped)` : ""}
                {batch.summary.skipped ? `, ${batch.summary.skipped} already filled in` : ""}. The amount and date were not changed. Check each supplier and TIN against the physical receipt, then save.
                {batch.summary.firstError ? ` Reason for the ones that failed: ${batch.summary.firstError}` : ""}
              </AlertDescription>
            </Alert>
          ) : null}
          {!aiReady ? <p className="text-xs text-muted-foreground">Automatic reading of receipt photos is unavailable. Enter the supplier and TIN yourself.</p> : null}
          <details className="group rounded-md border bg-muted/20 px-3 py-2 text-sm">
            <summary className="flex min-h-9 cursor-pointer list-none items-center justify-between gap-2 font-medium">
              Shortcuts: one plate for all entries, N/A for empty fields
              <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden />
            </summary>
            <fieldset disabled={busy} className="space-y-3 pt-3">
              <div className="space-y-1.5">
                <Label htmlFor="review-plate">
                  Plate number for all entries <span className="font-normal text-muted-foreground">(optional)</span>
                </Label>
                <div className="relative">
                  <Input id="review-plate" className="pr-16" maxLength={300} value={sharedPlate} onChange={(event) => changeSharedPlate(event.target.value)} />
                  <NaButton inline value={sharedPlate} onChange={changeSharedPlate} />
                </div>
                <p className="text-xs text-muted-foreground" aria-live="polite">
                  {ownPlate.length
                    ? `Filled in on ${lines.length - ownPlate.length} of ${lines.length} entries. ${ownPlate.length === 1 ? "One has its own plate" : `${ownPlate.length} have their own plates`}.`
                    : "Type it once and it is filled in on every entry. An entry with a different plate keeps its own."}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 border-t pt-3">
                <Button type="button" variant="outline" onClick={fillAllNa}>
                  Mark every empty field N/A
                </Button>
                <p className="text-xs text-muted-foreground">Fills supplier, TIN, plate and receipt number on every entry that is still empty. Nothing you typed is changed.</p>
              </div>
            </fieldset>
          </details>
        </div>

        <fieldset disabled={busy} className="min-w-0 space-y-3">
          {lines.map((line, index) => {
            const missing = entryState[index].missing;
            const ready = missing.length === 0;
            const isOpen = openByLine[line.id] ?? !ready;
            const status = batch?.statuses[line.id];
            const photoOk = Boolean(line.receipt_path);
            const customTag = customTags[line.id] ?? (!tags.length || Boolean(line.tag && !tags.includes(line.tag)));
            const gallery = pictures[line.receipt_path] ?? (urls[line.receipt_path] && /\.(jpe?g|png|webp|gif)$/i.test(line.receipt_path) ? [urls[line.receipt_path]] : []);
            const note = readNotes[line.id];
            return (
              <div key={line.id} className={`rounded-lg border ${ready ? "border-emerald-300 dark:border-good/35" : ""}`}>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={`entry-${line.id}`}
                  className="flex w-full items-center gap-3 p-3 text-left sm:p-4"
                  onClick={() => setOpenByLine((current) => ({ ...current, [line.id]: !isOpen }))}
                >
                  <ChevronDown className={`size-4 shrink-0 text-muted-foreground transition-transform ${isOpen ? "" : "-rotate-90"}`} aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">Receipt entry {index + 1}</span>
                    <span className="block truncate text-sm text-muted-foreground">{line.particulars || "No description yet"}</span>
                  </span>
                  {status ? (
                    <span className={`hidden shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium sm:inline-flex ${LINE_STATUS[status].tone}`} title={batch?.errors[line.id]}>
                      {status === "reading" ? <Loader2 className="size-3 animate-spin" aria-hidden /> : null}
                      {LINE_STATUS[status].label}
                    </span>
                  ) : null}
                  <span className="shrink-0 text-right">
                    <MoneyText value={parseMoney(line.amount) ? (parseMoney(line.amount) as number) / 100 : 0} className="block text-sm font-semibold" />
                    {ready ? (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-good">
                        <CircleCheck className="size-3.5" aria-hidden /> Ready
                      </span>
                    ) : (
                      <span className="block text-xs font-medium text-amber-700 dark:text-wait">To do: {missing.join(", ")}</span>
                    )}
                  </span>
                </button>
                <div id={`entry-${line.id}`} hidden={!isOpen} className="space-y-4 border-t p-3 sm:p-4">
                  <div className={gallery.length ? "grid gap-4 lg:grid-cols-[minmax(0,17rem)_minmax(0,1fr)]" : ""}>
                  {gallery.length ? <ReceiptGallery urls={gallery} label={`Receipt of entry ${index + 1}`} /> : null}
                  <div className="min-w-0 space-y-4">
                  <ReceiptPhoto
                    id={`physical-upload-${line.id}`}
                    attached={photoOk}
                    uploading={uploading === line.id}
                    reading={reading === line.id}
                    url={urls[line.receipt_path]}
                    canRead={aiReady && canExtractLiquidationAttachment(line.receipt_path)}
                    onRead={() => void extract(index, line.receipt_path)}
                    onRemove={() => update(index, { receipt_path: "", physical_checked: false })}
                    onChoose={async (file) => {
                      if (isBusy()) return;
                      setBusy(true);
                      setUploading(line.id);
                      setError("");
                      try {
                        const path = await uploadLiquidationReceipt(file, id, line.id);
                        update(index, { receipt_path: path, physical_checked: false });
                        if (aiReady && canExtractLiquidationAttachment(path)) await readPhoto(index, path);
                      } catch (problem) {
                        setError(problem instanceof Error ? problem.message : "Receipt upload failed.");
                      } finally {
                        setUploading(null);
                        setBusy(false);
                      }
                    }}
                  >
                    {photoOk && !canExtractLiquidationAttachment(line.receipt_path) ? (
                      <p className="text-xs text-muted-foreground">Enter the supplier and TIN yourself for a PDF, HEIC or HEIF file.</p>
                    ) : null}
                  </ReceiptPhoto>

                  {note ? <ReadNoteView note={note} /> : null}

                  {/* beside a photo the fields are narrower, so they go two to a row only on wide screens */}
                  <div className={`grid gap-4 ${gallery.length ? "sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2" : "sm:grid-cols-2"}`}>
                    {field(index, "supplier", "Supplier", { na: true })}
                    {field(index, "tin", "Supplier TIN or NON VAT", { na: true, max: 100 })}
                    {companies.length > 0 ? (
                      <div className="min-w-0 space-y-1.5">
                        <Label htmlFor={`company-${line.id}`}>Company charged</Label>
                        <OptionSelect
                          id={`company-${line.id}`}
                          value={line.company}
                          onValueChange={(company) => update(index, { company })}
                          options={companies.map((company) => ({ value: company, label: company }))}
                        />
                      </div>
                    ) : null}
                    <div className="min-w-0 space-y-1.5">
                      <Label htmlFor={`tag-${line.id}`}>{companies.length > 0 ? "Expense type" : "Workbook tag"}</Label>
                      {customTag ? (
                        <Input id={`tag-${line.id}`} maxLength={150} value={line.tag} placeholder="Enter a tag" onChange={(event) => update(index, { tag: event.target.value })} />
                      ) : (
                        <OptionSelect
                          id={`tag-${line.id}`}
                          value={line.tag}
                          onValueChange={(tag) => update(index, { tag })}
                          options={[{ value: "", label: "Choose a workbook tag" }, ...tags.map((tag) => ({ value: tag, label: tag }))]}
                        />
                      )}
                      {tags.length > 0 ? (
                        <button
                          type="button"
                          className="tap-link text-xs underline underline-offset-4"
                          onClick={() => {
                            setCustomTags({ ...customTags, [line.id]: !customTag });
                            if (customTag && !tags.includes(line.tag)) update(index, { tag: "" });
                          }}
                        >
                          {customTag ? "Choose from the list instead" : "Type a custom tag instead"}
                        </button>
                      ) : null}
                    </div>
                  </div>

                  </div>
                  </div>

                  <details className="group rounded-md border bg-muted/20 px-3 py-2 text-sm">
                    <summary className="flex min-h-9 cursor-pointer list-none flex-wrap items-center justify-between gap-2">
                      <span className="font-medium">
                        More details <span className="font-normal text-muted-foreground">· {line.expense_date ? formatDate(line.expense_date) : "no date"} · plate, receipt number, amount</span>
                      </span>
                      <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden />
                    </summary>
                    <div className="grid gap-4 pt-3 sm:grid-cols-2">
                      {field(index, "particulars", "Particulars")}
                      {field(index, "amount", "Receipt amount (₱)")}
                      {field(index, "expense_date", "Transaction / liquidation date", { type: "date" })}
                      {field(index, "plate", "Plate number for verification", { na: true })}
                      {field(index, "receipt_number", "Receipt / invoice number (optional)", { na: true, max: 100 })}
                    </div>
                  </details>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Label className="flex min-h-11 flex-1 items-start gap-3">
                      <input
                        type="checkbox"
                        className="mt-1 size-4 shrink-0 accent-primary"
                        checked={line.physical_checked}
                        onChange={(event) => update(index, { physical_checked: event.target.checked })}
                      />
                      {photoOk ? "I verified the receipt and expense details." : "I reviewed this expense without an attached receipt."}
                    </Label>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setLines(lines.filter((_, i) => i !== index));
                        setDirty(true);
                      }}
                    >
                      <Trash2 />
                      Remove entry
                    </Button>
                  </div>
                </div>
              </div>
            );
          })}
          <Button
            type="button"
            variant="outline"
            disabled={lines.length >= 40}
            onClick={() => {
              setLines([
                ...lines,
                {
                  id: crypto.randomUUID(),
                  particulars: "",
                  amount: "",
                  supplier: "",
                  tin: "",
                  tag: "",
                  expense_date: filingDate,
                  plate: sharedPlate,
                  receipt_number: "",
                  company: companies[0] ?? "",
                  receipt_path: "",
                  physical_checked: false,
                },
              ]);
              setDirty(true);
            }}
          >
            <Plus />
            Add receipt entry
          </Button>
        </fieldset>

        {!matches && requested.length > 0 && (
          <div role="status" className="rounded-lg border p-3 text-sm text-muted-foreground">
            <p className="font-medium text-foreground">
              Requester reported <MoneyText value={total} /> in {requested.length} {requested.length === 1 ? "line" : "lines"}.
            </p>
            {lines.length !== requested.length ? (
              <p>
                This review has {lines.length} {lines.length === 1 ? "entry" : "entries"}, the requester reported {requested.length}.
              </p>
            ) : (
              lines.map((line, index) => {
                const mine = parseMoney(line.amount) ?? 0;
                const theirs = parseMoney(requested[index].amount) ?? 0;
                return mine === theirs ? null : (
                  <p key={line.id}>
                    Line {index + 1}: requester reported <MoneyText value={theirs / 100} />, this review has <MoneyText value={mine / 100} />.
                  </p>
                );
              })
            )}
            <p>When you save, the reviewed total <MoneyText value={sum / 100} /> becomes the actual spending, and the change is kept in the history. If the requester’s figures are right instead, fix the entries here first.</p>
          </div>
        )}
        {reviewedByOther && !dirty ? (
          <p role="status" className="text-sm text-muted-foreground">
            A matching review was saved by someone else. Only the person who saved a review can approve it, so save your own review here to get the approval button.
          </p>
        ) : null}
      </CardContent>
      <CardFooter ref={stepAside} className="sticky bottom-0 z-10 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t bg-card max-sm:px-3 max-sm:pt-2 max-sm:pb-[calc(0.5rem+env(safe-area-inset-bottom))]">
        <div className="min-w-0 text-[13px] leading-snug sm:text-sm" role="status">
          <p>
            Reviewed total <MoneyText value={sum / 100} className="font-semibold" />{" "}
            {matches ? <span className="text-emerald-700 dark:text-good">· matches the requester</span> : <span className="text-destructive">· differs by <MoneyText value={Math.abs(sum / 100 - total)} /></span>}
          </p>
          {!matches ? (
            <p className="text-xs text-muted-foreground">
              Saving makes <MoneyText value={sum / 100} /> the actual spending.
            </p>
          ) : null}
          {dirty ? <p className="text-xs text-muted-foreground">Unsaved changes. Save before preparing the approval preview.</p> : null}
        </div>
        <div className="flex flex-wrap justify-end gap-2 max-sm:w-full max-sm:[&>button]:h-12 max-sm:[&>button]:flex-1 sm:gap-3">
          {reviewSaved && !dirty ? (databaseOnly ? <DatabaseApprovalControl id={id} /> : <SheetApprovalControl id={id} />) : null}
          <Button type="button" disabled={busy} onClick={() => void save()}>
            {busy ? "Working…" : "Save receipt review"}
          </Button>
        </div>
      </CardFooter>
    </Card>
  );
}

// What the background reader did for one entry, in a line or two the custodian can act on.
function ReadNoteView({ note }: { note: ReadNote }) {
  const text =
    note.state === "waiting"
      ? "The photo is still being read. Refresh in a minute, or fill it in yourself."
      : note.state === "failed"
        ? "The photo could not be read. Fill in the supplier and TIN yourself."
        : note.from.includes("memory") && note.from.includes("photo")
          ? "Read from the photo; the TIN or tag is the one confirmed before for this supplier. Check them against the receipt."
          : note.from.includes("memory")
            ? "Filled in from this supplier's earlier receipts. Check it against the receipt."
            : note.from.length
              ? "Read from the photo. Check it against the receipt."
              : "";
  if (!text && !note.warnings.length) return null;
  return (
    <div role="status" className={`rounded-md border px-3 py-2 text-sm ${note.warnings.length ? "border-amber-300 bg-amber-50 text-amber-950 dark:border-wait/35 dark:bg-wait-soft dark:text-wait" : "bg-muted/40 text-muted-foreground"}`}>
      {text ? <p className="flex items-center gap-1.5"><Sparkles className="size-3.5 shrink-0" aria-hidden /> {text}</p> : null}
      {note.warnings.length ? (
        <ul className="mt-1 list-disc space-y-0.5 pl-5">
          {note.warnings.map((warning) => <li key={warning}>{warning}</li>)}
        </ul>
      ) : null}
    </div>
  );
}

// Reads what was typed before a refresh (the server renders without it; the browser puts it back).
export function CustodianReceiptReview(props: React.ComponentProps<typeof ReceiptReviewForm>) {
  const key = reviewStorageKey(props.id, props.revision);
  const raw = useSyncExternalStore(
    subscribeNothing,
    () => {
      try {
        return window.localStorage.getItem(key);
      } catch {
        return null;
      }
    },
    () => null,
  );
  let saved: CustodianReceipt[] | null = null;
  if (raw) {
    try {
      const parsed = (JSON.parse(raw) as { lines?: CustodianReceipt[] }).lines;
      if (Array.isArray(parsed) && parsed.length && JSON.stringify(parsed) !== JSON.stringify(props.initial)) saved = parsed;
    } catch {
      saved = null;
    }
  }
  return <ReceiptReviewForm key={saved ? "restored" : "fresh"} {...props} initial={saved ?? props.initial} restored={Boolean(saved)} />;
}
