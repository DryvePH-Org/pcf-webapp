"use client";

import { Callout } from "@/components/shared/callout";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Eye, ListFilter, Loader2, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { previewDeletion, executeDeletion, retryDeletionFiles } from "@/actions/data-deletion";
import { deletionPhrase, type DeletionFilters, type DeletionPreview } from "@/lib/deletion";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { PageHeader } from "@/components/layout/page-header";
import { Fold, GlanceCard, mainButton } from "@/components/shared/glance";
import { OptionSelect } from "@/components/shared/option-select";
import { ResponsiveDialog } from "@/components/shared/responsive-dialog";
import { useMessages } from "@/i18n/client";
import { cn } from "@/lib/utils";

const initial: DeletionFilters = { mode: "receipts", fund: "", custodian: "", from: "", to: "", test: false };
const MODES = ["receipts", "photos", "transactions", "reset"] as const;

export function DataDeletionCenter({ funds, custodians }: { funds: { id: string; name: string }[]; custodians: { id: string; name: string }[] }) {
  const words = useMessages().settings;
  const w = words.data;
  const router = useRouter();
  const [filters, setFilters] = useState(initial);
  const [preview, setPreview] = useState<DeletionPreview | null>(null);
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState<"preview" | "delete" | "cleanup" | null>(null);
  const working = useRef(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const reset = filters.mode === "reset";
  const records = reset || filters.mode === "transactions";

  function change(update: Partial<DeletionFilters>) {
    setFilters({ ...filters, ...update });
    setPreview(null); setConfirmation(""); setError(""); setMessage("");
  }
  async function prepare() {
    if (working.current) return; working.current = true; setBusy("preview"); setError(""); setMessage("");
    try {
      const result = await previewDeletion(filters);
      if (result.ok) { setPreview(result.preview); setConfirmation(""); }
      else setError(result.error);
    } catch { setError(w.previewFailed); }
    finally { working.current = false; setBusy(null); }
  }
  async function remove() {
    if (!preview) return;
    if (working.current) return; working.current = true;
    setBusy("delete"); setError("");
    try {
      const result = await executeDeletion(preview.id, confirmation);
      if (result.ok) {
        setMessage(result.message); toast.success(w.completed);
        setPreview(null); setConfirmation(""); router.refresh();
      } else setError(result.message);
    } catch { setError(w.unsure); }
    finally { working.current = false; setBusy(null); }
  }
  async function cleanup() {
    if (working.current) return; working.current = true;
    setBusy("cleanup"); setError("");
    try {
      const result = await retryDeletionFiles();
      if (result.ok) { setMessage(result.message); toast.success(w.cleaned); }
      else toast.error(result.message);
    } catch { toast.error(w.cleanupFailed); }
    finally { working.current = false; setBusy(null); }
  }

  const phrase = deletionPhrase(filters.mode);
  const counts: [keyof typeof w.counts, number][] = preview
    ? [["files", preview.plan.files.length], ...(records ? ([["vouchers", preview.plan.vouchers.length], ["liquidations", preview.plan.liquidations.length], ["requests", preview.plan.requests.length], ["replenishments", preview.plan.replenishments.length], ["funds", preview.plan.funds], ["categories", preview.plan.categories]] as [keyof typeof w.counts, number][]) : [])]
    : [];
  const field = "min-w-0 space-y-1.5 [&_[data-slot=select-trigger]]:h-12 [&_input]:h-12";

  return (
    <div className="space-y-5">
      <PageHeader title={w.title} description={w.description} />
      <Callout tone="danger" icon={AlertTriangle} title={w.danger}>{w.dangerSay}</Callout>
      {message ? <Alert role="status"><AlertTitle>{w.done}</AlertTitle><AlertDescription>{message}</AlertDescription></Alert> : null}

      <fieldset disabled={busy !== null} className="min-w-0 space-y-4">
        <GlanceCard icon={Trash2} title={w.what} hint={w.whatHint} width="all">
          <div role="radiogroup" aria-label={w.what} className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {MODES.map((mode) => {
              const on = filters.mode === mode;
              const [name, say] = w.modes[mode];
              return (
                <label key={mode} className={cn("flex min-h-12 cursor-pointer gap-3 rounded-2xl p-3.5 has-focus-visible:ring-3 has-focus-visible:ring-ring/50", on ? (mode === "reset" ? "bg-late-soft" : "bg-brand-soft") : "bg-background hover:bg-accent")}>
                  <input type="radio" name="deletion-mode" value={mode} checked={on} onChange={() => change(mode === "reset" ? { ...initial, mode } : { mode })} className="mt-0.5 size-5 shrink-0 accent-primary outline-none" />
                  <span className="min-w-0">
                    <span className={cn("block text-[15px] leading-snug font-semibold", mode === "reset" && "text-late")}>{name}</span>
                    <span className="block text-[13px] leading-snug text-muted-foreground">{say}</span>
                  </span>
                </label>
              );
            })}
          </div>
        </GlanceCard>

        <GlanceCard icon={reset ? AlertTriangle : ListFilter} title={reset ? w.resetTitle : w.which} hint={reset ? w.modes.reset[1] : w.whichHint} width="all">
          {reset ? <p className="text-[15px] leading-relaxed">{w.resetSay}</p> : (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <div className={field}><Label htmlFor="deletion-fund">{w.fund}</Label><OptionSelect id="deletion-fund" options={[{ value: "", label: w.allFunds }, ...funds.map((fund) => ({ value: fund.id, label: fund.name }))]} value={filters.fund} onValueChange={(fund) => change({ fund })} disabled={busy !== null} /></div>
                <div className={field}><Label htmlFor="deletion-custodian">{w.custodian}</Label><OptionSelect id="deletion-custodian" options={[{ value: "", label: w.allCustodians }, ...custodians.map((person) => ({ value: person.id, label: person.name }))]} value={filters.custodian} onValueChange={(custodian) => change({ custodian })} disabled={busy !== null} /></div>
                <div className={field}><Label htmlFor="deletion-from">{w.from}</Label><Input id="deletion-from" type="date" value={filters.from} onChange={(event) => change({ from: event.target.value })} /></div>
                <div className={field}><Label htmlFor="deletion-to">{w.to}</Label><Input id="deletion-to" type="date" value={filters.to} min={filters.from || undefined} onChange={(event) => change({ to: event.target.value })} /></div>
              </div>
              <Label className="flex min-h-11 items-center gap-3 text-[15px] leading-snug font-normal"><input type="checkbox" className="size-5 shrink-0 accent-primary focus-visible:outline-2 focus-visible:outline-ring" checked={filters.test} onChange={(event) => change({ test: event.target.checked })} />{w.test}</Label>
              <p className="text-[13px] leading-snug text-muted-foreground">{w.note}</p>
            </>
          )}
          {/* beside the button that was pressed: at the top of the page a phone would not show it */}
          {error && !preview ? <Alert variant="destructive"><AlertTitle>{w.problem}</AlertTitle><AlertDescription>{error}</AlertDescription></Alert> : null}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <Button type="button" className={mainButton} disabled={busy !== null} onClick={() => void prepare()}>{busy === "preview" ? <Loader2 className="animate-spin" /> : <Eye />}{busy === "preview" ? w.previewing : w.preview}</Button>
            <p className="text-[13px] text-muted-foreground">{w.previewSay}</p>
          </div>
        </GlanceCard>
      </fieldset>

      <Fold icon={RefreshCw} title={w.cleanup} hint={w.cleanupHint}>
        <Button variant="outline" type="button" className="h-12 px-5 text-[15px] max-sm:w-full" disabled={busy !== null} onClick={() => void cleanup()}><RefreshCw className={busy === "cleanup" ? "animate-spin" : undefined} />{busy === "cleanup" ? w.cleaning : w.cleanupButton}</Button>
      </Fold>

      <ResponsiveDialog open={preview !== null} onOpenChange={(open) => { if (!open && busy !== "delete") { setPreview(null); setConfirmation(""); setError(""); } }} title={w.review} description={w.reviewSay}>
        {preview ? (
          <div className="min-w-0 space-y-5">
            {error ? <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert> : null}
            <dl className="grid grid-cols-2 gap-2">
              {counts.map(([key, count]) => <div key={key} className={cn("rounded-2xl p-3", count ? "bg-late-soft" : "bg-background")}><dt className="text-[13px] leading-snug text-muted-foreground">{w.counts[key]}</dt><dd className={cn("text-xl font-bold tabular-nums", count ? "text-late" : "text-muted-foreground")}>{count.toLocaleString("en-PH")}</dd></div>)}
            </dl>
            <p className="text-sm">{records ? w.alsoGone : w.recordsStay}</p>
            <div className="space-y-1.5"><Label htmlFor="deletion-confirmation">{w.type(phrase)}</Label><Input id="deletion-confirmation" className="h-12 text-base" autoComplete="off" spellCheck={false} maxLength={30} value={confirmation} disabled={busy !== null} onChange={(event) => setConfirmation(event.target.value)} /><p className="text-[13px] text-muted-foreground">{w.typeSay}</p></div>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="outline" className="h-12 px-5 text-[15px]" disabled={busy !== null} onClick={() => { setPreview(null); setError(""); }}>{words.cancel}</Button>
              <Button variant="destructive" className="h-auto min-h-12 max-w-full px-5 py-2.5 text-[15px] whitespace-normal" disabled={busy !== null || confirmation !== phrase} onClick={() => void remove()}>{busy === "delete" ? <Loader2 className="animate-spin" /> : <Trash2 />}{busy === "delete" ? w.deleting : reset ? w.deleteAll : w.deleteSelected}</Button>
            </div>
          </div>
        ) : null}
      </ResponsiveDialog>
    </div>
  );
}
