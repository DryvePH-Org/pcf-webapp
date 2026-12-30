"use client";

import { ArrowRight, Camera, Check, ReceiptText, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { saveLiquidation } from "@/actions/liquidations";
import { setEntryMode } from "@/actions/quick-liquidation";
import { celebrate } from "@/components/chewy/celebrate";
import { ActionBar } from "@/components/shared/action-bar";
import { Callout } from "@/components/shared/callout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useMessages } from "@/i18n/client";
import { browserStore, normalizeForm } from "@/lib/liquidation-backup";
import { uploadLiquidationReceipt } from "@/lib/liquidation-receipts";
import type { QuickReadResult } from "@/lib/quick-reader";
import { formatPHP, parseMoney } from "@/lib/money";
import type { QuickRead } from "@/lib/quick-read";
import { cleanPlate, withoutPlate } from "@/lib/plate-in-text";
import { usePending } from "@/lib/use-single-flight";
import { cn } from "@/lib/utils";
import { saveLiquidationSchema, submitLiquidationSchema, type LiquidationFormValues } from "@/lib/validators/liquidation";

import { ConfirmSheet } from "./confirm-sheet";
import { CostDialog } from "./cost-dialog";
import { NoReceiptDialog } from "./no-receipt-dialog";
import {
  applyRead, clearOnes, flagCount, isComplete, lineFromSaved, newPhotoLine, nextToCheck, noReceiptLine, problems, spentCents, toForm,
  type QuickField, type QuickLine,
} from "./quick-state";

const MAX_COSTS = 20;
const BACKUP = "pcf:quick-liquidation:";
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type Saved = { lines: QuickLine[]; department: string; unspent: string; noSpend: boolean; plateAll: string; base: string; at: number };

// Quick Liquidation: the requester uploads every receipt photo at once, the app reads each one, they check each cost
// and submit. A photo that cannot be read, or the reader being down, never stops them: that cost becomes "Type it".
// Only complete costs are saved to the app as they go; the rest are kept on this device until done.
export function QuickLiquidation({
  initial,
  received,
  departments,
  reads,
  photoUrls,
}: {
  initial: LiquidationFormValues;
  received: string;
  departments: string[];
  // what the reader already found for photos of this draft, by line
  reads: Record<string, { read: QuickRead | null; failed: boolean }>;
  // signed links for photos already uploaded
  photoUrls: Record<string, string>;
}) {
  const m = useMessages().quick;
  const router = useRouter();
  const base = normalizeForm(initial);
  const [lines, setLinesState] = useState<QuickLine[]>(() => initial.items.map((item) => lineFromSaved(item, reads[item.id]?.read ?? null, reads[item.id]?.failed ?? false)));
  const linesRef = useRef(lines);
  const setLines = useCallback((next: (current: QuickLine[]) => QuickLine[]) => {
    linesRef.current = next(linesRef.current);
    setLinesState(linesRef.current);
  }, []);
  const [department, setDepartment] = useState(initial.department);
  const [unspent, setUnspent] = useState(initial.unspent_reason);
  const [noSpend, setNoSpend] = useState(initial.items.length === 0 && initial.unspent_reason.trim() !== "");
  const [plateAll, setPlateAll] = useState("");
  const [step, setStep] = useState<"receipts" | "check">(initial.items.length ? "check" : "receipts");
  const [viewing, setViewing] = useState<string | null>(null);
  const [tried, setTried] = useState<string[]>([]);
  const [down, setDown] = useState(false);
  const [waiting, setWaiting] = useState(0);
  const [uploading, setUploading] = useState(0);
  const [lineBusy, setLineBusy] = useState<string | null>(null);
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const [noReceiptOpen, setNoReceiptOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [restored, setRestored] = useState(false);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "kept">("idle");
  const [savedAt, setSavedAt] = useState("");
  const [pending, setPending, isBusy] = usePending();
  const savedRef = useRef(base);

  // ---- kept on this device, so a reload (a phone back from the camera) loses nothing ----
  useEffect(() => {
    // read the copy now, before the effect below overwrites it with what the screen opened with
    let raw: string | null = null;
    try {
      raw = browserStore()?.getItem(BACKUP + initial.id) ?? null;
    } catch {
      // nothing usable on this device
    }
    const opened = JSON.stringify([lines, department, unspent, noSpend, plateAll]);
    const timer = setTimeout(() => {
      try {
        if (!raw) return;
        const saved = JSON.parse(raw) as Saved;
        // only when the app has nothing newer than what this copy was built on
        if (saved.base !== base || Date.now() - saved.at > 14 * 864e5) return;
        // nothing to bring back when the copy is what the screen already shows
        if (JSON.stringify([saved.lines, saved.department, saved.unspent, saved.noSpend, saved.plateAll]) === opened) return;
        setLines(() => saved.lines.map((line) => ({ ...line, reading: false, unread: line.reading ? "blur" : line.unread })));
        setDepartment(saved.department);
        setUnspent(saved.unspent);
        setNoSpend(saved.noSpend);
        setPlateAll(saved.plateAll);
        if (saved.lines.length) setStep("check");
        setRestored(true);
      } catch {
        // nothing usable on this device
      }
    }, 0);
    return () => clearTimeout(timer);
    // only when the screen first opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    try {
      const value: Saved = { lines, department, unspent, noSpend, plateAll, base: savedRef.current, at: Date.now() };
      browserStore()?.setItem(BACKUP + initial.id, JSON.stringify(value));
    } catch {
      // the device copy is a convenience
    }
  }, [lines, department, unspent, noSpend, plateAll, initial.id]);

  // ---- complete costs are saved to the app as the requester goes ----
  useEffect(() => {
    if (uploading || isBusy()) return;
    const form = toForm(initial, department, unspent, lines, true);
    const now = normalizeForm(form);
    if (now === savedRef.current) return;
    const timer = setTimeout(async () => {
      const parsed = saveLiquidationSchema.safeParse(form);
      if (!parsed.success) return setSaveState("kept");
      setSaveState("saving");
      try {
        const result = await saveLiquidation(parsed.data, false, true);
        if (!result.ok) return setSaveState("kept");
        savedRef.current = now;
        setSaveState("saved");
        setSavedAt(new Date().toLocaleTimeString("en-PH", { hour: "numeric", minute: "2-digit" }));
      } catch {
        setSaveState("kept");
      }
    }, 1500);
    return () => clearTimeout(timer);
  }, [lines, department, unspent, uploading, initial, isBusy]);

  // the number shown while waiting in line goes down by itself between answers
  useEffect(() => {
    if (waiting < 2) return;
    const timer = setTimeout(() => setWaiting((seconds) => Math.max(1, seconds - 1)), 1000);
    return () => clearTimeout(timer);
  }, [waiting]);

  // ---- reading, one photo at a time ----
  const queue = useRef<string[]>([]);
  const running = useRef(false);
  const pump = useCallback(async (retryFirst = false) => {
    if (running.current) return;
    running.current = true;
    let retry = retryFirst;
    let dropped = 0;
    try {
      while (queue.current.length) {
        const id = queue.current[0];
        const line = linesRef.current.find((item) => item.id === id);
        if (!line || !line.reading || !line.receipt_path) {
          queue.current.shift();
          continue;
        }
        let result: QuickReadResult;
        try {
          const answer = await fetch("/api/liquidations/quick-read", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ liquidationId: initial.id, itemId: id, path: line.receipt_path, retry }),
          });
          if (!answer.ok) throw new Error();
          result = (await answer.json()) as QuickReadResult;
        } catch {
          // The phone lost its connection for a moment: ask again before giving up on the photo.
          if (++dropped <= 3) {
            await sleep(dropped * 3000);
            continue;
          }
          result = { ok: false, kind: "unreadable" };
        }
        dropped = 0;
        retry = false;
        if (result.ok || result.kind !== "limit") setWaiting(0);
        if (result.ok) {
          const read = result.read;
          setLines((current) => applyRead(current, id, read));
          queue.current.shift();
        } else if (result.kind === "limit") {
          // others are ahead: show about how long, and ask again (the place in line is kept)
          setWaiting(result.seconds);
          await sleep(result.seconds > 60 ? 8000 : 1000);
          continue;
        } else if (result.kind === "paused") {
          // stop asking: every photo still waiting becomes "Type it" right away
          setDown(true);
          const waitingIds = new Set(queue.current);
          setLines((current) => current.map((item) => (waitingIds.has(item.id) && item.reading ? { ...item, reading: false, unread: "down" } : item)));
          queue.current = [];
        } else {
          if (result.kind === "denied") toast.error(result.error);
          setLines((current) => current.map((item) => (item.id === id ? { ...item, reading: false, unread: "blur" } : item)));
          queue.current.shift();
        }
      }
    } finally {
      running.current = false;
      setWaiting(0);
    }
  }, [initial.id, setLines]);

  function read(ids: string[], retryFirst = false) {
    queue.current.push(...ids.filter((id) => !queue.current.includes(id)));
    void pump(retryFirst);
  }

  async function tryAgain() {
    const again = linesRef.current.filter((line) => line.unread === "down" && !line.checked).map((line) => line.id);
    setDown(false);
    setLines((current) => current.map((line) => (again.includes(line.id) ? { ...line, reading: true, unread: null } : line)));
    read(again, true);
    // say how it went once the first one is back
    const first = again[0];
    if (!first) return;
    for (let i = 0; i < 120 && linesRef.current.find((line) => line.id === first)?.reading; i++) await sleep(500);
    const after = linesRef.current.find((line) => line.id === first);
    toast(after?.unread === "down" ? m.stillDown : m.readingBack);
  }

  // ---- adding photos ----
  async function addPhotos(files: File[]) {
    const room = MAX_COSTS - linesRef.current.length;
    const chosen = files.filter((file) => file.type.startsWith("image/") || /\.(heic|heif)$/i.test(file.name)).slice(0, Math.max(room, 0));
    if (files.length > chosen.length) toast.message(m.tooMany(MAX_COSTS));
    if (!chosen.length) return;
    setNoSpend(false);
    setUploading((count) => count + chosen.length);
    for (const file of chosen) {
      const id = crypto.randomUUID();
      try {
        const path = await uploadLiquidationReceipt(file, initial.id, id);
        setPreviews((current) => ({ ...current, [id]: URL.createObjectURL(file) }));
        setLines((current) => [...current, newPhotoLine(id, path, plateAll)]);
        read([id], down);
      } catch (problem) {
        toast.error(problem instanceof Error ? problem.message : m.uploadFailed);
      } finally {
        setUploading((count) => count - 1);
      }
    }
  }

  async function addLinePhotos(id: string, files: File[]) {
    const line = linesRef.current.find((item) => item.id === id);
    if (!line) return;
    setLineBusy(id);
    try {
      for (const file of files.slice(0, 6 - 1 - line.extra_photos.length)) {
        const path = await uploadLiquidationReceipt(file, initial.id, id);
        setPreviews((current) => ({ ...current, [path]: URL.createObjectURL(file) }));
        setLines((current) => current.map((item) => (item.id === id ? { ...item, extra_photos: [...item.extra_photos, path] } : item)));
      }
    } catch (problem) {
      toast.error(problem instanceof Error ? problem.message : m.uploadFailed);
    } finally {
      setLineBusy(null);
    }
  }

  // ---- changing a cost ----
  function change(id: string, field: QuickField, value: string) {
    setLines((current) =>
      current.map((line) =>
        line.id === id
          ? {
              ...line,
              [field]: value,
              typed: line.typed.includes(field) ? line.typed : [...line.typed, field],
              unsure: { ...line.unsure, ...(field === "amount" ? { amount: false } : field === "date" ? { date: false } : field === "particulars" ? { particulars: false } : {}) },
            }
          : line,
      ),
    );
  }
  function changePlateAll(value: string) {
    const before = plateAll;
    setPlateAll(value);
    setLines((current) => current.map((line) => (!line.typed.includes("plate") || line.plate === before ? { ...line, plate: value } : line)));
  }
  function remove(id: string) {
    setLines((current) => current.filter((line) => line.id !== id));
    queue.current = queue.current.filter((other) => other !== id);
    if (viewing === id) setViewing(null);
  }
  function looksRight(id: string) {
    const line = linesRef.current.find((item) => item.id === id);
    if (!line) return;
    if (problems(line).length) {
      setTried((current) => [...current, id]);
      toast.error(m.fillRed);
      return;
    }
    if (line.twice) {
      toast.error(m.answerTwice);
      return;
    }
    setLines((current) => current.map((item) => (item.id === id ? { ...item, checked: true, reading: false, unread: null, unsure: { amount: false, date: false, particulars: false }, notReceipt: false } : item)));
    // straight on to the next one still to check
    const next = nextToCheck(linesRef.current, id);
    setViewing(next?.id ?? null);
  }
  function markClear() {
    const sure = clearOnes(linesRef.current).map((line) => line.id);
    setLines((current) => current.map((line) => (sure.includes(line.id) ? { ...line, checked: true } : line)));
    const left = linesRef.current.filter((line) => !line.checked).length;
    toast(left ? m.markedLeft(sure.length, left) : m.marked(sure.length));
  }

  // ---- the main button ----
  const readingCount = lines.filter((line) => line.reading).length;
  const leftToCheck = lines.filter((line) => !line.checked).length;
  const cents = spentCents(lines);
  const left = (parseMoney(received) ?? 0) - cents;
  function primary() {
    if (step === "receipts") {
      if (noSpend && !lines.length) return openConfirm();
      setStep("check");
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    const next = nextToCheck(linesRef.current);
    if (next) setViewing(next.id);
    // only photos still waiting for the reader are left: they can be typed now instead
    else if (readingCount) setViewing(linesRef.current.find((line) => line.reading)?.id ?? null);
    else openConfirm();
  }
  function openConfirm() {
    const blocked = linesRef.current.find((line) => !isComplete(line));
    if (blocked) {
      setTried((current) => [...current, blocked.id]);
      setStep("check");
      setViewing(blocked.id);
      toast.error(m.fillRed);
      return;
    }
    if (!lines.length && !unspent.trim()) {
      setNoSpend(true);
      return;
    }
    setConfirmOpen(true);
  }
  async function submit() {
    const form = toForm(initial, department, unspent, linesRef.current, false);
    const parsed = submitLiquidationSchema.safeParse(form);
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? m.fillRed);
      return;
    }
    if (isBusy()) return;
    setPending(true);
    try {
      const result = await saveLiquidation(parsed.data, true);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      try {
        browserStore()?.removeItem(BACKUP + initial.id);
      } catch {
        // nothing kept
      }
      celebrate(m.sent);
      setConfirmOpen(false);
      router.refresh();
    } catch {
      toast.error(m.couldNotSave);
    } finally {
      setPending(false);
    }
  }
  async function switchToNormal() {
    const result = await setEntryMode(initial.id, "normal");
    if (!result.ok) return toast.error(result.error);
    toast(m.switched);
    router.refresh();
  }

  const label =
    step === "receipts"
      ? noSpend && !lines.length ? m.review : m.next
      : leftToCheck ? m.checkMore(leftToCheck) : m.review;
  const viewed = lines.find((line) => line.id === viewing) ?? null;
  const photosOf = (line: QuickLine) =>
    [line.receipt_path, ...line.extra_photos]
      .filter(Boolean)
      .map((path, index) => (index === 0 ? previews[line.id] ?? photoUrls[path] : previews[path] ?? photoUrls[path]))
      .filter((url): url is string => Boolean(url));

  return (
    <div className="space-y-4 print:hidden">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <Steps step={step} labels={m.steps} onBack={() => setStep("receipts")} />
        <button type="button" className="tap-link shrink-0 text-sm text-muted-foreground underline underline-offset-4" onClick={() => void switchToNormal()}>
          {m.useNormal}
        </button>
      </div>
      {restored ? (
        <Callout tone="info" title={m.restored}>
          <button
            type="button"
            className="tap-link underline underline-offset-4"
            onClick={() => {
              try {
                browserStore()?.removeItem(BACKUP + initial.id);
              } catch {}
              window.location.reload();
            }}
          >
            {m.startOver}
          </button>
        </Callout>
      ) : null}
      {down ? (
        <Callout tone="warning" title={m.downTitle}>
          <p>{m.downBody}</p>
          <Button size="sm" variant="outline" className="mt-2" onClick={() => void tryAgain()}>{m.tryAgain}</Button>
        </Callout>
      ) : null}

      {step === "receipts" ? (
        <>
          <label
            className={cn(
              "flex cursor-pointer rounded-xl border-2 border-dashed bg-card transition-colors hover:border-ring hover:bg-muted/50",
              lines.length ? "items-center gap-3 p-3" : "flex-col items-center gap-2 px-4 py-8 text-center",
            )}
          >
            <span className={cn("flex shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground", lines.length ? "size-9" : "size-12")}>
              <Camera className={lines.length ? "size-4" : "size-5"} />
            </span>
            <span className={cn("font-semibold", lines.length && "text-sm font-medium")}>{lines.length ? m.addMore : m.add}</span>
            {lines.length ? null : <span className="text-sm text-muted-foreground">{m.addHint}</span>}
            <input type="file" accept="image/*" multiple hidden disabled={uploading > 0} onChange={(event) => { void addPhotos([...(event.target.files ?? [])]); event.target.value = ""; }} />
          </label>
          {lines.length || uploading ? (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(6.5rem,1fr))] gap-2.5">
              {lines.map((line) => (
                <Thumb key={line.id} line={line} photo={photosOf(line)[0]} m={m} onOpen={() => { setStep("check"); setViewing(line.id); }} onRemove={() => remove(line.id)} />
              ))}
              {Array.from({ length: uploading }, (_, index) => (
                <div key={`up-${index}`} className="flex aspect-[3/4] items-center justify-center rounded-lg border bg-muted text-xs text-muted-foreground">{m.uploading}</div>
              ))}
            </div>
          ) : null}
          <NoReceiptButton label={m.noReceipt} onClick={() => setNoReceiptOpen(true)} />
          {lines.length ? null : (
            <div className="text-center">
              <button type="button" className="tap-link text-sm underline underline-offset-4" onClick={() => setNoSpend(true)}>{m.noSpend}</button>
            </div>
          )}
          {noSpend && !lines.length ? (
            <div className="space-y-2 rounded-xl border bg-card p-4">
              <Label htmlFor="quick-unspent">{m.whyUnspent}</Label>
              <Textarea id="quick-unspent" rows={2} maxLength={300} value={unspent} onChange={(event) => setUnspent(event.target.value)} />
              <p className="text-sm text-muted-foreground">{m.returnAll(formatPHP(received))}</p>
            </div>
          ) : null}
        </>
      ) : (
        <>
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-lg font-semibold">{m.yourCosts}</h2>
            <span className="text-sm text-muted-foreground">{leftToCheck ? m.leftToCheck(leftToCheck) : `✓ ${m.allChecked}`}</span>
          </div>
          <div className="-mt-2 flex flex-wrap justify-between gap-2 text-sm">
            <button type="button" className="tap-link underline underline-offset-4" onClick={() => setStep("receipts")}>← {m.back}</button>
            {clearOnes(lines).length ? <button type="button" className="tap-link underline underline-offset-4" onClick={markClear}>{m.markClear}</button> : null}
          </div>
          <ul className="grid gap-2.5">
            {lines.map((line) => (
              <li key={line.id}>
                <CostRow line={line} photo={photosOf(line)[0]} m={m} onOpen={() => setViewing(line.id)} />
              </li>
            ))}
          </ul>
          <NoReceiptButton label={m.noReceipt} onClick={() => setNoReceiptOpen(true)} />
        </>
      )}

      {lines.length || noSpend ? (
        <ActionBar className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <div className="max-w-[55%] min-w-0 text-[13px] leading-snug sm:text-sm" aria-live="polite">
            <p className="text-muted-foreground">
              {waiting && readingCount ? m.waitLimit(waiting) : readingCount && step === "receipts" ? <span className="font-medium text-foreground">{m.reading(readingCount)}</span> : <>{m.spent} <b className="text-foreground tabular-nums">{formatPHP(cents / 100)}</b></>}
            </p>
            <p className={left === 0 ? "text-emerald-700 dark:text-good" : "text-amber-700 dark:text-wait"}>
              {left > 0 ? m.toReturn : left < 0 ? m.toYou : m.balanced} <b className="tabular-nums">{formatPHP(Math.abs(left) / 100)}</b>
            </p>
          </div>
          <Button size="lg" className="h-auto min-h-12 min-w-32 flex-1 px-4 py-1.5 text-base leading-tight font-bold whitespace-normal sm:ml-auto sm:max-w-sm" disabled={pending || uploading > 0 || (!lines.length && !noSpend)} onClick={primary}>
            {label}
            <ArrowRight />
          </Button>
          <p className="w-full text-center text-[11px] leading-tight text-muted-foreground empty:hidden sm:text-xs" role="status">
            {saveState === "saving" ? m.saving : saveState === "saved" ? m.savedAt(savedAt) : saveState === "kept" && lines.some((line) => !isComplete(line)) ? m.keptOnDevice : null}
          </p>
        </ActionBar>
      ) : null}

      <CostDialog
        key={viewed?.id}
        line={viewed}
        position={viewed ? lines.indexOf(viewed) + 1 : 0}
        total={lines.length}
        photos={viewed ? photosOf(viewed) : []}
        tried={Boolean(viewed && tried.includes(viewed.id))}
        busy={lineBusy === viewed?.id}
        onChange={(field, value) => viewed && change(viewed.id, field, value)}
        onMovePlate={(found) => {
          if (!viewed) return;
          if (!viewed.plate.trim() || viewed.plate === "N/A") change(viewed.id, "plate", cleanPlate(found));
          change(viewed.id, "particulars", withoutPlate(viewed.particulars, found));
        }}
        onLooksRight={() => viewed && looksRight(viewed.id)}
        onEdit={() => viewed && setLines((current) => current.map((line) => (line.id === viewed.id ? { ...line, checked: false } : line)))}
        onRemove={() => viewed && remove(viewed.id)}
        onNotTwice={() => viewed && setLines((current) => current.map((line) => (line.id === viewed.id ? { ...line, twice: false } : line)))}
        onAddPhotos={(files) => viewed && void addLinePhotos(viewed.id, files)}
        onClose={() => setViewing(null)}
      />
      <NoReceiptDialog
        open={noReceiptOpen}
        onOpenChange={setNoReceiptOpen}
        filingDate={initial.filing_date}
        onAdd={(values) => {
          if (linesRef.current.length >= MAX_COSTS) return toast.message(m.tooMany(MAX_COSTS));
          setNoSpend(false);
          setLines((current) => [...current, noReceiptLine(crypto.randomUUID(), values, plateAll)]);
          setNoReceiptOpen(false);
          toast.success(m.added(`${values.particulars}, ${formatPHP(values.amount)}`));
        }}
      />
      <ConfirmSheet
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        lines={lines}
        unspent={unspent}
        received={received}
        department={department}
        departments={departments}
        onDepartment={setDepartment}
        plateAll={plateAll}
        onPlateAll={changePlateAll}
        pending={pending}
        onForgot={() => {
          setConfirmOpen(false);
          setStep("check");
          setNoReceiptOpen(true);
        }}
        onSubmit={() => void submit()}
      />
    </div>
  );
}

function Steps({ step, labels, onBack }: { step: "receipts" | "check"; labels: { receipts: string; check: string; submit: string }; onBack: () => void }) {
  const items = [labels.receipts, labels.check, labels.submit];
  const current = step === "receipts" ? 0 : 1;
  return (
    <ol className="flex min-w-0 items-center gap-1.5 text-[13px]">
      {items.map((label, index) => (
        <li key={label} className="flex min-w-0 items-center gap-1.5" aria-current={index === current ? "step" : undefined}>
          {index ? <span aria-hidden className={cn("h-px w-3 shrink-0", index <= current ? "bg-emerald-500" : "bg-border")} /> : null}
          <button
            type="button"
            disabled={index !== 0 || current === 0}
            onClick={onBack}
            className={cn(
              "flex size-5.5 shrink-0 items-center justify-center rounded-full border text-xs font-semibold",
              index < current && "border-emerald-700 bg-emerald-700 text-white",
              index === current && "border-primary bg-primary text-primary-foreground ring-3 ring-primary/15",
              index > current && "border-border text-muted-foreground",
            )}
          >
            {index < current ? <Check className="size-3" /> : index + 1}
          </button>
          <span className={cn("whitespace-nowrap", index > current ? "text-muted-foreground" : "font-semibold")}>{label}</span>
        </li>
      ))}
    </ol>
  );
}

type QuickWords = ReturnType<typeof useMessages>["quick"];

function statusOf(line: QuickLine, m: QuickWords) {
  if (line.checked) return <Badge className="bg-emerald-100 dark:bg-good-soft text-emerald-800 dark:text-good">✓ {m.tagOk}</Badge>;
  if (line.reading) return <Badge variant="secondary">{m.tagReading}</Badge>;
  if (line.unread) return <Badge variant="destructive">✎ {m.tagTypeIt}</Badge>;
  if (line.twice) return <Badge variant="destructive">{m.tagTwice}</Badge>;
  if (line.noReceipt) return <Badge variant="destructive">{m.tagNoReceipt}</Badge>;
  if (flagCount(line)) return <Badge className="bg-amber-100 dark:bg-wait-soft text-amber-950 dark:text-wait">{m.tagCheck(flagCount(line))}</Badge>;
  return <Badge variant="secondary">{m.tagNotChecked}</Badge>;
}

function CostRow({ line, photo, m, onOpen }: { line: QuickLine; photo?: string; m: QuickWords; onOpen: () => void }) {
  return (
    <div role="button" tabIndex={0} onClick={onOpen} onKeyDown={(event) => (event.key === "Enter" || event.key === " ") && onOpen()} className="flex cursor-pointer items-center gap-3 rounded-xl bg-card p-3 ring-1 ring-foreground/10 hover:bg-muted/40">
      <span className={cn("flex h-14 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-muted text-muted-foreground", !photo && "border-dashed")}>
        {/* eslint-disable-next-line @next/next/no-img-element -- signed or local photo links */}
        {photo ? <img src={photo} alt="" className="size-full object-cover" /> : <ReceiptText className="size-4" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{line.particulars || (line.unread ? m.couldNotRead : line.reading ? m.tagReading : "—")}</span>
        <span className="mt-1 block">{statusOf(line, m)}</span>
      </span>
      <span className="grid shrink-0 justify-items-end gap-1.5">
        <span className="font-semibold tabular-nums">{formatPHP((parseMoney(line.amount) ?? 0) / 100)}</span>
        <Button size="sm" variant="outline" className={cn(!line.checked && "border-foreground font-semibold")} onClick={(event) => { event.stopPropagation(); onOpen(); }}>
          {m.view}
        </Button>
      </span>
    </div>
  );
}

function Thumb({ line, photo, m, onOpen, onRemove }: { line: QuickLine; photo?: string; m: QuickWords; onOpen: () => void; onRemove: () => void }) {
  const state = line.reading
    ? { text: "…", tone: "bg-black/65" }
    : line.unread
      ? { text: `✎ ${m.tagTypeIt}`, tone: "bg-red-700/90" }
      : line.twice
        ? { text: `! ${m.tagTwice}`, tone: "bg-amber-700/90" }
        : flagCount(line)
          ? { text: `! ${formatPHP((parseMoney(line.amount) ?? 0) / 100)}`, tone: "bg-amber-700/90" }
          : { text: `✓ ${formatPHP((parseMoney(line.amount) ?? 0) / 100)}`, tone: "bg-emerald-700/90" };
  return (
    <div className="relative aspect-[3/4] overflow-hidden rounded-lg border bg-muted">
      <button type="button" className="size-full" onClick={onOpen} aria-label={line.particulars || m.view}>
        {/* eslint-disable-next-line @next/next/no-img-element -- signed or local photo links */}
        {photo ? <img src={photo} alt="" className="size-full object-cover" /> : <span className="flex size-full items-center justify-center p-2 text-center text-xs">{m.tagNoReceipt}<br />{line.particulars}</span>}
      </button>
      {line.reading ? <span className="pointer-events-none absolute inset-0 animate-pulse bg-white/30" /> : null}
      <span className={cn("pointer-events-none absolute inset-x-0 bottom-0 truncate px-1.5 py-1 text-xs font-medium text-white", state.tone)}>{state.text}</span>
      <button type="button" onClick={onRemove} aria-label={m.remove} className="absolute top-1 right-1 flex size-6 items-center justify-center rounded-full bg-black/55 text-white">
        <X className="size-3.5" />
      </button>
    </div>
  );
}

function NoReceiptButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <Button type="button" variant="outline" size="lg" className="h-auto min-h-12 w-full whitespace-normal py-2 text-base" onClick={onClick}>
      <ReceiptText />
      {label}
    </Button>
  );
}
