"use client";

import { Plus } from "lucide-react";
import { useState } from "react";

import { Callout } from "@/components/shared/callout";
import { NaButton } from "@/components/shared/na-button";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useMessages } from "@/i18n/client";
import { formatPHP, parseMoney } from "@/lib/money";
import { plateInText } from "@/lib/plate-in-text";
import { cn } from "@/lib/utils";

import { problems, type QuickField, type QuickLine } from "./quick-state";

// One cost in its own dialog: the photo beside the fields the requester checks. Remove, Close and Looks right stay
// pinned at the bottom, so nothing has to be scrolled to on a phone.
export function CostDialog({
  line,
  position,
  total,
  photos,
  tried,
  busy,
  onChange,
  onMovePlate,
  onLooksRight,
  onEdit,
  onRemove,
  onNotTwice,
  onAddPhotos,
  onClose,
}: {
  line: QuickLine | null;
  position: number;
  total: number;
  photos: string[];
  tried: boolean;
  busy: boolean;
  onChange: (field: QuickField, value: string) => void;
  onMovePlate: (found: string) => void;
  onLooksRight: () => void;
  onEdit: () => void;
  onRemove: () => void;
  onNotTwice: () => void;
  onAddPhotos: (files: File[]) => void;
  onClose: () => void;
}) {
  const m = useMessages().quick;
  const [shown, setShown] = useState(0);
  if (!line) return null;
  const missing = tried ? problems(line) : [];
  const amountCents = parseMoney(line.amount);
  const photo = photos[Math.min(shown, Math.max(photos.length - 1, 0))];
  const found = plateInText(line.particulars);
  const field = (key: QuickField, label: React.ReactNode, input: React.ReactNode, note?: string | false, extra?: React.ReactNode) => (
    <div className={cn("space-y-1.5", key === "particulars" && "sm:col-span-2")}>
      <Label htmlFor={`quick-${key}-${line.id}`}>{label}</Label>
      {input}
      {note && !line.checked ? <p className="rounded-md bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-900 dark:bg-amber-950 dark:text-amber-100">⚠ {note}</p> : null}
      {missing.includes(key) ? <p className="text-xs font-medium text-destructive">{m.needed}</p> : null}
      {extra}
    </div>
  );
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex max-h-[92dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl" showCloseButton={false}>
        <div className="flex items-start justify-between gap-3 border-b p-4">
          <div className="min-w-0">
            <p className="text-xs text-muted-foreground">
              {position} / {total}
              {line.noReceipt ? ` · ${m.tagNoReceipt}` : ""}
            </p>
            <DialogTitle className="truncate text-base">{line.particulars || (line.unread ? m.couldNotRead : "—")}</DialogTitle>
          </div>
          <div className="flex items-start gap-2">
            <span className="text-lg font-semibold tabular-nums">{formatPHP((amountCents ?? 0) / 100)}</span>
            <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label={m.close}>
              ✕
            </Button>
          </div>
        </div>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
          {line.twice && !line.checked ? (
            <Callout tone="warning" title={m.twiceTitle}>
              <p>{m.twiceBody}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={onRemove}>{m.removeThis}</Button>
                <Button size="sm" variant="outline" onClick={onNotTwice}>{m.different}</Button>
              </div>
            </Callout>
          ) : null}
          {!line.checked && line.reading ? <Callout tone="info" title={m.stillReadingTitle}>{m.stillReadingBody}</Callout> : null}
          {!line.checked && line.unread === "blur" ? <Callout tone="warning" title={m.blurTitle}>{m.blurBody}</Callout> : null}
          {!line.checked && line.unread === "down" ? <Callout tone="warning" title={m.downTitle}>{m.blurBody}</Callout> : null}
          {!line.checked && line.notReceipt ? <Callout tone="warning" title={m.notReceipt} /> : null}
          <div className={cn("grid gap-4", photos.length && "md:grid-cols-[240px_minmax(0,1fr)]")}>
            {photos.length ? (
              <div className="min-w-0 space-y-2">
                <a href={photo} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-lg border bg-muted">
                  {/* eslint-disable-next-line @next/next/no-img-element -- signed or local photo links */}
                  <img src={photo} alt="" className="max-h-80 w-full object-contain md:max-h-[28rem]" />
                </a>
                <div className="flex flex-wrap gap-2">
                  {photos.map((url, index) => (
                    <button
                      key={url}
                      type="button"
                      onClick={() => setShown(index)}
                      className={cn("size-12 overflow-hidden rounded-md border", index === shown && "ring-2 ring-primary")}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element -- thumbnails of the same photos */}
                      <img src={url} alt="" className="size-full object-cover" />
                    </button>
                  ))}
                  {photos.length < 6 ? (
                    <label className="flex size-12 cursor-pointer items-center justify-center rounded-md border border-dashed text-muted-foreground hover:bg-muted" aria-label={m.morePhotos}>
                      <Plus className="size-4" />
                      <input type="file" accept="image/*" multiple hidden disabled={busy} onChange={(event) => { onAddPhotos([...(event.target.files ?? [])]); event.target.value = ""; }} />
                    </label>
                  ) : null}
                </div>
                <p className="text-xs text-muted-foreground">{m.morePhotos}</p>
              </div>
            ) : null}
            <fieldset disabled={busy} className="grid min-w-0 content-start gap-4 sm:grid-cols-2">
              {field(
                "particulars",
                line.noReceipt ? m.about : m.whatFor,
                <Textarea id={`quick-particulars-${line.id}`} rows={2} maxLength={300} value={line.particulars} aria-invalid={missing.includes("particulars")} onChange={(event) => onChange("particulars", event.target.value)} />,
                line.unsure.particulars && line.particulars.trim() !== "" && m.unsureWhat,
                found ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-amber-100 px-3 py-2 text-sm text-amber-950 dark:bg-amber-950 dark:text-amber-100" role="status">
                    <span>{m.plateIn(found)}</span>
                    <Button type="button" size="sm" variant="outline" onClick={() => onMovePlate(found)}>{m.movePlate}</Button>
                  </div>
                ) : null,
              )}
              {field(
                "amount",
                m.amount,
                <Input id={`quick-amount-${line.id}`} inputMode="decimal" maxLength={13} placeholder="0.00" className="text-right tabular-nums" value={line.amount} aria-invalid={missing.includes("amount")} onChange={(event) => onChange("amount", event.target.value)} />,
                line.unsure.amount && m.unsureAmount,
              )}
              {field(
                "date",
                line.noReceipt ? m.dateSpent : m.receiptDate,
                <Input id={`quick-date-${line.id}`} type="date" value={line.date} aria-invalid={missing.includes("date")} onChange={(event) => onChange("date", event.target.value)} />,
                line.unsure.date && m.unsureDate,
              )}
              {line.noReceipt
                ? field("reason", m.whyNoReceipt, <Input id={`quick-reason-${line.id}`} maxLength={300} value={line.reason} aria-invalid={missing.includes("reason")} onChange={(event) => onChange("reason", event.target.value)} />)
                : (
                  <div className="space-y-1.5 sm:col-span-2">
                    <Label htmlFor={`quick-plate-${line.id}`}>{m.plate} <span className="font-normal text-muted-foreground">{m.optional}</span></Label>
                    <div className="relative">
                      <Input id={`quick-plate-${line.id}`} maxLength={40} className="pr-14" value={line.plate} onChange={(event) => onChange("plate", event.target.value)} />
                      <NaButton inline value={line.plate} onChange={(value) => onChange("plate", value)} />
                    </div>
                  </div>
                )}
            </fieldset>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t bg-muted/50 p-3">
          <Button variant="destructive" onClick={onRemove} disabled={busy}>{m.remove}</Button>
          <span className="flex-1" />
          <Button variant="outline" onClick={onClose}>{m.close}</Button>
          {line.checked ? (
            <Button variant="outline" onClick={onEdit}>{m.edit}</Button>
          ) : (
            <Button onClick={onLooksRight} disabled={busy}>✓ {line.unread || line.reading ? m.save : m.tagOk}</Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
