"use client";

import { ExternalLink, Printer, SlidersHorizontal } from "lucide-react";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";

import { ReceiptPrintSheets, type LoadedPicture } from "@/components/liquidations/receipt-print-sheets";
import { ResponsiveDialog } from "@/components/shared/responsive-dialog";
import { Button } from "@/components/ui/button";
import { useMessages } from "@/i18n/client";
import { openLiquidationReceipt } from "@/lib/liquidation-receipts";
import { formatPHP } from "@/lib/money";
import { canPlaceOnPaper, fileKind, PRINT_PAPERS, readPaper, receiptSheets, type PrintPaper, type PrintPicture, type ReceiptSize } from "@/lib/receipt-print";
import { createClient } from "@/lib/supabase/client";
import { usePending } from "@/lib/use-single-flight";

const PAPER_KEY = "pcf:print-paper";

type Choice = { form: boolean; receipts: boolean; leftOut: string[]; size: ReceiptSize };
const EVERYTHING: Choice = { form: true, receipts: true, leftOut: [], size: "auto" };

type Job = { form: boolean; size: ReceiptSize; paper: PrintPaper; pictures: LoadedPicture[] };

type Printing = {
  pcv: string;
  name: string;
  placed: PrintPicture[];
  separate: PrintPicture[];
  job: Job | null;
  pending: boolean;
  print: (choice: Choice, paper: PrintPaper) => Promise<"printing" | "failed">;
};
const PrintContext = createContext<Printing | null>(null);
function usePrinting() {
  const value = useContext(PrintContext);
  if (!value) throw new Error("Use this inside LiquidationPrintProvider.");
  return value;
}

function savedPaper(): PrintPaper {
  try { return readPaper(localStorage.getItem(PAPER_KEY)); } catch { return "a4"; }
}

// Links on the page last ten minutes, so printing always asks for new ones. A picture that does not load is named
// instead of being printed as an empty space.
async function loadPictures(pictures: PrintPicture[]) {
  if (!pictures.length) return { loaded: [], missing: [] };
  const { data, error } = await createClient().storage.from("liquidation-receipts").createSignedUrls(pictures.map((picture) => picture.path), 600);
  if (error) return { loaded: [], missing: pictures };
  const urls = new Map((data ?? []).map((row) => [row.path, row.signedUrl]));
  const results = await Promise.all(pictures.map(async (picture): Promise<LoadedPicture | null> => {
    const url = urls.get(picture.path);
    if (!url) return null;
    const image = new Image();
    image.src = url;
    try { await image.decode(); } catch { return null; }
    return { ...picture, url, ratio: image.naturalWidth / image.naturalHeight || 1 };
  }));
  return {
    loaded: results.filter((picture): picture is LoadedPicture => picture !== null),
    missing: pictures.filter((_, index) => results[index] === null),
  };
}

export function LiquidationPrintProvider({ pcv, name, pictures, children }: { pcv: string; name: string; pictures: PrintPicture[]; children: ReactNode }) {
  const m = useMessages().liquidation.print;
  const [job, setJob] = useState<Job | null>(null);
  const [pending, setPending, isBusy] = usePending();
  const { placed, separate } = useMemo(() => ({
    placed: pictures.filter((picture) => canPlaceOnPaper(picture.path)),
    separate: pictures.filter((picture) => !canPlaceOnPaper(picture.path)),
  }), [pictures]);

  // The printer window opens once the sheets of this job are on the page and every picture on them is drawn.
  useEffect(() => {
    if (!job) return;
    let stopped = false;
    void (async () => {
      const images = [...document.querySelectorAll<HTMLImageElement>("[data-receipt-sheet] img")];
      await Promise.all(images.map((image) => image.decode().catch(() => null)));
      // the dialog has to be gone first: while it closes the page cannot scroll, and some browsers then print one page
      await new Promise((resolve) => setTimeout(resolve, 300));
      if (stopped) return;
      setPending(false);
      window.print();
    })();
    return () => { stopped = true; };
  }, [job, setPending]);

  async function print(choice: Choice, paper: PrintPaper) {
    if (isBusy()) return "printing" as const;
    setPending(true);
    let started = false;
    try {
      const wanted = choice.receipts ? placed.filter((picture) => !choice.leftOut.includes(picture.path)) : [];
      const { loaded, missing } = await loadPictures(wanted);
      if (missing.length) {
        toast.error(m.notLoaded(missing.map((picture) => picture.line ?? picture.particulars).join(", ")));
        return "failed" as const;
      }
      started = true;
      setJob({ form: choice.form, size: choice.size, paper, pictures: loaded });
      return "printing" as const;
    } catch {
      toast.error(m.failed);
      return "failed" as const;
    } finally {
      if (!started) setPending(false);
    }
  }

  return <PrintContext.Provider value={{ pcv, name, placed, separate, job, pending, print }}>{children}</PrintContext.Provider>;
}

// What reaches the paper: the form (its own paper), then the receipt paper.
export function LiquidationPrintArea({ children }: { children: ReactNode }) {
  const { pcv, name, separate, job } = usePrinting();
  const form = job?.form ?? true;
  return (
    <>
      {job ? <style>{`@page { size: ${PRINT_PAPERS[job.paper].css}; }`}</style> : null}
      <div className={form ? "hidden print:block" : "hidden"}>{children}</div>
      {job ? <ReceiptPrintSheets pcv={pcv} name={name} pictures={job.pictures} separate={separate} paper={job.paper} size={job.size} afterForm={form} /> : null}
    </>
  );
}

export function LiquidationPrintButtons() {
  const messages = useMessages();
  const m = messages.liquidation.print;
  const { placed, separate, pending, print } = usePrinting();
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState<Choice>(EVERYTHING);
  const [paper, setPaper] = useState<PrintPaper>("a4");

  // Every print starts from everything again, so the liquidation is never left out by accident. Only the paper stays.
  function choose() {
    setChoice(EVERYTHING);
    setPaper(savedPaper());
    setOpen(true);
  }
  async function printAll() {
    // files that cannot be placed on the paper are shown first, so nobody thinks they were printed
    if (separate.length) { choose(); return; }
    if ((await print(EVERYTHING, savedPaper())) === "failed") choose();
  }
  async function printChosen() {
    if ((await print(choice, paper)) === "printing") setOpen(false);
  }

  const picked = choice.receipts ? placed.filter((picture) => !choice.leftOut.includes(picture.path)) : [];
  const sheets = receiptSheets(picked, choice.size).length;
  const nothing = !choice.form && !picked.length;
  const check = "size-5 shrink-0 accent-primary";
  const select = "h-11 w-full rounded-lg border border-input bg-background px-3 text-sm";

  return (
    <>
      <Button variant="outline" disabled={pending} onClick={() => void printAll()}>
        <Printer />
        {pending ? m.preparing : messages.shell.print}
      </Button>
      <Button variant="outline" disabled={pending} onClick={choose}>
        <SlidersHorizontal />
        {m.choose}
      </Button>
      <ResponsiveDialog open={open} onOpenChange={(next) => !pending && setOpen(next)} title={m.choose} description={m.hint} className="print:hidden">
        <div className="space-y-4">
          <label className="flex min-h-11 items-center gap-3 font-medium">
            <input type="checkbox" className={check} checked={choice.form} onChange={(event) => setChoice({ ...choice, form: event.target.checked })} />
            {m.form}
          </label>
          {placed.length ? (
            <div className="space-y-1">
              <label className="flex min-h-11 items-center gap-3 font-medium">
                <input type="checkbox" className={check} checked={choice.receipts} onChange={(event) => setChoice({ ...choice, receipts: event.target.checked, leftOut: [] })} />
                {m.receipts(placed.length)}
              </label>
              {choice.receipts ? (
                <ul className="divide-y rounded-lg border">
                  {placed.map((picture) => (
                    <li key={picture.path}>
                      <label className="flex min-h-11 items-center gap-3 px-3 py-2">
                        <input
                          type="checkbox"
                          className={check}
                          checked={!choice.leftOut.includes(picture.path)}
                          onChange={(event) => setChoice({
                            ...choice,
                            leftOut: event.target.checked ? choice.leftOut.filter((path) => path !== picture.path) : [...choice.leftOut, picture.path],
                          })}
                        />
                        <span className="min-w-0 flex-1 break-words">
                          {picture.line ?? m.custodian} {picture.particulars}
                          {picture.pictures > 1 ? <span className="text-muted-foreground"> · {m.picture(picture.picture, picture.pictures)}</span> : null}
                        </span>
                        <span className="shrink-0 tabular-nums">{formatPHP(picture.amount)}</span>
                      </label>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : (
            <p className="text-muted-foreground">{m.noPictures}</p>
          )}
          {separate.length ? (
            <div className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-50">
              <p className="font-medium">{m.separateTitle}</p>
              <ul>
                {separate.map((file) => (
                  <li key={file.path}>
                    <button
                      type="button"
                      className="flex min-h-11 w-full items-center gap-2 text-left underline underline-offset-4"
                      onClick={() => void openLiquidationReceipt(file.path).catch(() => toast.error(m.notOpened))}
                    >
                      <ExternalLink className="size-4 shrink-0" aria-hidden />
                      <span className="min-w-0 break-words">{file.line ?? m.custodian} {file.particulars} ({fileKind(file.path)})</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1.5">
              <span className="font-medium">{m.paper}</span>
              <select
                className={select}
                value={paper}
                onChange={(event) => {
                  const next = readPaper(event.target.value);
                  setPaper(next);
                  try { localStorage.setItem(PAPER_KEY, next); } catch { /* private browsing: it is asked again next time */ }
                }}
              >
                <option value="a4">{m.a4}</option>
                <option value="short">{m.short}</option>
                <option value="long">{m.long}</option>
              </select>
            </label>
            {placed.length ? (
              <label className="space-y-1.5">
                <span className="font-medium">{m.size}</span>
                <select className={select} value={choice.size} disabled={!choice.receipts} onChange={(event) => setChoice({ ...choice, size: event.target.value === "large" ? "large" : "auto" })}>
                  <option value="auto">{m.auto}</option>
                  <option value="large">{m.large}</option>
                </select>
              </label>
            ) : null}
          </div>
          {/* stays in view under a long list of receipts */}
          <div className="sticky -bottom-4 -mx-4 -mb-4 space-y-2 border-t bg-popover p-4">
            <p role="status" className={nothing ? "text-destructive" : "text-muted-foreground"}>{nothing ? m.nothing : m.sheets(choice.form, sheets)}</p>
            <Button size="lg" className="w-full" disabled={pending || nothing} onClick={() => void printChosen()}>
              <Printer />
              {pending ? m.preparing : messages.shell.print}
            </Button>
          </div>
        </div>
      </ResponsiveDialog>
    </>
  );
}
