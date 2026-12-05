"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight, Expand, ZoomIn, ZoomOut } from "lucide-react";

import { ResponsiveDialog } from "@/components/shared/responsive-dialog";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// The receipt photo next to the fields the custodian checks: on a computer beside them, on a phone above them.
// Tap to zoom; a receipt with more than one picture shows small previews to switch between them.
export function ReceiptGallery({ urls, label }: { urls: string[]; label: string }) {
  const [index, setIndex] = useState(0);
  const [open, setOpen] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  if (!urls.length) return null;
  const current = urls[Math.min(index, urls.length - 1)];
  const step = (delta: number) => setIndex((value) => (value + delta + urls.length) % urls.length);

  return (
    <div className="min-w-0 space-y-2">
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="group relative block w-full overflow-hidden rounded-lg border bg-muted/30"
        aria-label={`Zoom in on the ${label}`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={current} alt={label} className="max-h-64 w-full object-contain sm:max-h-[26rem] lg:max-h-[30rem]" />
        <span className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-2 bg-gradient-to-t from-black/70 to-transparent p-2 pt-6 text-xs font-medium text-white">
          <Expand className="size-3.5" aria-hidden />
          Tap to zoom
        </span>
      </button>
      {urls.length > 1 ? (
        <div className="flex gap-2 overflow-x-auto pb-1" aria-label="Other pictures of this receipt">
          {urls.map((url, i) => (
            <button
              key={url}
              type="button"
              onClick={() => setIndex(i)}
              className={cn("size-14 shrink-0 overflow-hidden rounded-md border", i === index ? "ring-2 ring-primary" : "opacity-70")}
              aria-label={`Picture ${i + 1} of ${urls.length}`}
              aria-current={i === index}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={url} alt="" className="size-full object-cover" />
            </button>
          ))}
        </div>
      ) : null}

      <ResponsiveDialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setZoomed(false);
        }}
        title={urls.length > 1 ? `${label} · picture ${index + 1} of ${urls.length}` : label}
        description={zoomed ? "Drag to look around. Tap the picture to fit it again." : "Tap the picture to zoom in."}
        className="sm:max-w-4xl"
      >
        <div className={cn("rounded-lg bg-muted/40", zoomed ? "max-h-[70svh] overflow-auto" : "flex justify-center")}>
          <button type="button" onClick={() => setZoomed((value) => !value)} className={cn("block", zoomed ? "cursor-zoom-out" : "cursor-zoom-in")} aria-label={zoomed ? "Zoom out" : "Zoom in"}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={current} alt={label} className={cn("rounded-lg", zoomed ? "max-w-none" : "max-h-[70svh] w-auto max-w-full")} />
          </button>
        </div>
        <div className="flex flex-wrap justify-between gap-2">
          {urls.length > 1 ? (
            <div className="flex gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => step(-1)}>
                <ChevronLeft /> Previous
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={() => step(1)}>
                Next <ChevronRight />
              </Button>
            </div>
          ) : (
            <span />
          )}
          <Button type="button" variant="outline" size="sm" onClick={() => setZoomed((value) => !value)}>
            {zoomed ? <ZoomOut /> : <ZoomIn />}
            {zoomed ? "Fit to screen" : "Zoom in"}
          </Button>
        </div>
      </ResponsiveDialog>
    </div>
  );
}
