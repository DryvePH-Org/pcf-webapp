"use client";
import { Camera, PencilLine } from "lucide-react";
import { useState } from "react";
import { usePending } from "@/lib/use-single-flight";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { createLiquidation, createLiquidationFor } from "@/actions/liquidations";
import { setEntryMode } from "@/actions/quick-liquidation";
import { ResponsiveDialog } from "@/components/shared/responsive-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useMessages } from "@/i18n/client";
import { cn } from "@/lib/utils";

type Mode = "quick" | "normal";

// forName: a custodian (or administrator) files it for that employee, who cannot use the website.
// Starting asks each time: Quick Liquidation (receipts first) or the Normal form. The last pick is marked.
export function CreateLiquidationButton({ voucherId, fullWidth = false, forName, lastMode = null }: { voucherId: string; fullWidth?: boolean; forName?: string; lastMode?: Mode | null }) {
  const router = useRouter();
  const messages = useMessages();
  const m = messages.quick;
  const s = messages.liquidation.start;
  const [choosing, setChoosing] = useState(false);
  const [pending, setPending, isBusy] = usePending();
  async function start(mode: Mode) {
    if (isBusy()) return;
    setPending(true);
    let leaving = false;
    try {
      const result = forName ? await createLiquidationFor(voucherId) : await createLiquidation(voucherId);
      if (!result.ok) { toast.error(result.error); return; }
      // the form is a convenience: if the pick cannot be saved, the liquidation still opens (in the normal form)
      await setEntryMode(result.id, mode).catch(() => null);
      // Stay disabled while the next page opens, so a second click cannot repeat it.
      leaving = true;
      router.push(`/liquidations/${result.id}`); router.refresh();
    } catch { toast.error(s.failed); }
    finally { if (!leaving) setPending(false); }
  }
  const options: { mode: Mode; name: string; hint: string; Icon: typeof Camera }[] = [
    { mode: "quick", name: m.quickName, hint: m.quickHint, Icon: Camera },
    { mode: "normal", name: m.normalName, hint: m.normalHint, Icon: PencilLine },
  ];
  return <>
    <Button disabled={pending} size="lg" className={fullWidth ? "w-full print:hidden" : "print:hidden"} onClick={() => setChoosing(true)}>
      {pending ? m.opening : forName ? s.fileFor(forName.split(/\s+/)[0]) : s.file}
    </Button>
    <ResponsiveDialog open={choosing} onOpenChange={(open) => !pending && setChoosing(open)} title={m.chooseTitle}>
      <div className="grid gap-3">
        {options.map(({ mode, name, hint, Icon }) => (
          <button
            key={mode}
            type="button"
            disabled={pending}
            onClick={() => void start(mode)}
            className={cn(
              "flex items-start gap-3 rounded-xl border p-4 text-left transition-colors hover:bg-muted/60 disabled:opacity-60",
              lastMode === mode && "border-primary ring-2 ring-primary/20",
            )}
          >
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground"><Icon className="size-5" /></span>
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-2 font-semibold">{name}{lastMode === mode ? <Badge variant="secondary">{m.lastUsed}</Badge> : null}</span>
              <span className="mt-0.5 block text-sm text-muted-foreground">{hint}</span>
            </span>
          </button>
        ))}
        {pending ? <p className="text-center text-sm text-muted-foreground" role="status">{m.opening}</p> : null}
      </div>
    </ResponsiveDialog>
  </>;
}
