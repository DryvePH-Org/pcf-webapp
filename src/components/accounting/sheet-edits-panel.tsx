import { Check, FilePenLine, TriangleAlert } from "lucide-react";

import { GlanceCard } from "@/components/shared/glance";
import type { Messages } from "@/i18n";
import { formatDate } from "@/lib/dates";

export type SheetEdit = {
  id: string;
  kind: string;
  summary: string;
  applied: boolean;
  detected_at: string;
  resolved_at: string | null;
};

// What accounting changed by hand in the Google Sheet, and how the app reacted: a changed tag is copied into the
// app (listed here so nothing changes silently); anything that does not fit waits here until the two agree again.
export function SheetEditsPanel({ edits, w }: { edits: SheetEdit[]; w: Messages["accounting"] }) {
  if (!edits.length) return null;
  const open = edits.filter((edit) => !edit.applied && !edit.resolved_at);
  const followed = edits.filter((edit) => edit.applied);
  return (
    <section id="sheet-edits" className="scroll-mt-20 print:hidden">
      <GlanceCard icon={FilePenLine} title={w.edits} hint={w.editsHint} width="all">
        {open.length ? (
          <div className="space-y-2">
            <h3 className="text-sm font-semibold">{w.editsOpen}</h3>
            <ul className="grid gap-2">
              {open.map((edit) => (
                <li key={edit.id} className="flex items-start gap-2.5 rounded-2xl bg-wait-soft px-3.5 py-3 text-[15px] leading-snug text-wait">
                  <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
                  <span className="min-w-0 [overflow-wrap:anywhere]">{edit.summary}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {followed.length ? (
          <details className="group/done">
            <summary className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-semibold">
              <Check aria-hidden className="size-4 shrink-0 text-good" />
              {w.editsDone} ({followed.length})
            </summary>
            <ul className="mt-1 grid gap-2">
              {followed.map((edit) => (
                <li key={edit.id} className="rounded-2xl bg-background px-3.5 py-3 text-sm leading-snug [overflow-wrap:anywhere]">
                  {edit.summary}
                  <span className="mt-0.5 block text-[13px] text-muted-foreground">{formatDate(edit.detected_at.slice(0, 10))}</span>
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </GlanceCard>
    </section>
  );
}
