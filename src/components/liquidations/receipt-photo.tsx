import { CircleAlert, Eye, Loader2, Paperclip, Sparkles, X } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { LIQUIDATION_ATTACHMENT_ACCEPT } from "@/lib/liquidation-attachment";
import { cn } from "@/lib/utils";

// The receipt picture of one entry, in one quiet row: nothing attached yet is a single "Add receipt photo" button;
// once attached it shows a tick with View, Replace, Remove and, when the reading service is on, "Read supplier and TIN".
export function ReceiptPhoto({
  id,
  attached,
  uploading,
  reading,
  failed,
  url,
  canRead,
  onChoose,
  onRemove,
  onRead,
  children,
}: {
  id: string;
  attached: boolean;
  uploading?: boolean;
  reading?: boolean;
  failed?: string;
  url?: string;
  // the picture can be read by the reading service (a photo, with the service switched on)
  canRead: boolean;
  onChoose: (file: File) => void;
  onRemove: () => void;
  onRead: () => void;
  children?: ReactNode;
}) {
  const picker = (label: string, primary: boolean) => (
    <label
      htmlFor={id}
      className={cn(
        "relative inline-flex min-h-11 max-w-full cursor-pointer items-center gap-2 rounded-md border px-3 text-sm font-medium focus-within:ring-2 focus-within:ring-ring",
        primary ? "border-dashed bg-muted/40 hover:bg-muted" : "bg-background hover:bg-muted",
      )}
    >
      <Paperclip aria-hidden="true" className="size-4 shrink-0" />
      {label}
      <input
        id={id}
        type="file"
        accept={LIQUIDATION_ATTACHMENT_ACCEPT}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) onChoose(file);
        }}
      />
    </label>
  );
  return (
    <div className="min-w-0 space-y-1.5">
      <div className="flex flex-wrap items-center gap-2" aria-live="polite">
        {uploading ? (
          <span className="inline-flex min-h-11 items-center gap-2 text-sm text-muted-foreground" role="status">
            <Loader2 aria-hidden="true" className="size-4 animate-spin" /> Uploading the photo…
          </span>
        ) : attached ? (
          <>
            <span className="inline-flex items-center gap-1.5 text-sm font-medium text-emerald-700 dark:text-emerald-400" role="status">
              <span aria-hidden="true">✓</span> Photo attached
            </span>
            {url ? (
              <Button type="button" variant="ghost" size="sm" nativeButton={false} render={<a href={url} target="_blank" rel="noreferrer" />}>
                <Eye /> View
              </Button>
            ) : null}
            {picker("Replace", false)}
            <Button type="button" variant="ghost" size="sm" onClick={onRemove}>
              <X /> Remove photo
            </Button>
            {canRead ? (
              <Button type="button" variant="outline" className="min-h-11" onClick={onRead}>
                {reading ? <Loader2 aria-hidden="true" className="animate-spin" /> : <Sparkles aria-hidden="true" />}
                {reading ? "Reading…" : "Read supplier and TIN"}
              </Button>
            ) : null}
          </>
        ) : (
          <>
            {picker(failed ? "Try again" : "Add receipt photo", true)}
            <span className="text-xs text-muted-foreground">Or leave it empty if there is no receipt.</span>
          </>
        )}
      </div>
      {failed ? (
        <p className="flex items-center gap-1.5 text-sm font-medium text-red-700 dark:text-red-300">
          <CircleAlert aria-hidden="true" className="size-4" /> {failed}
        </p>
      ) : null}
      {children}
    </div>
  );
}
