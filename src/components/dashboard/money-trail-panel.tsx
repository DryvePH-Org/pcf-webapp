import { MoneyText } from "@/components/shared/money-text";
import type { Messages } from "@/i18n";
import { en } from "@/i18n/en";
import { formatDateTime } from "@/lib/dates";
import type { MoneyTrail, TrailItem } from "@/lib/money-trail";
import { cn } from "@/lib/utils";

function Step({
  sign,
  label,
  amount,
  note,
  items,
  strong,
}: {
  sign: "+" | "−" | "=" | "";
  label: string;
  amount: number;
  note?: string;
  items?: TrailItem[];
  strong?: boolean;
}) {
  return (
    <div className={cn("grid grid-cols-[1.25rem_minmax(0,1fr)_auto] items-start gap-x-2 py-1.5", strong && "rounded-md bg-primary/5 px-2 font-semibold")}>
      <span className="text-muted-foreground">{sign}</span>
      <div className="min-w-0">
        <p>{label}</p>
        {note ? <p className="text-xs font-normal text-muted-foreground">{note}</p> : null}
        {items?.length ? (
          <ul className="mt-0.5 space-y-0.5 text-xs font-normal text-muted-foreground">
            {items.map((item) => (
              <li key={`${item.ref}-${item.amount}`}>
                {item.who} · {item.ref} · <MoneyText value={item.amount} />
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      <MoneyText value={amount} className="text-right tabular-nums" />
    </div>
  );
}

// Where the fund's money is, step by step, and why the app and the Google Sheet differ. The words come from the page
// (English when none are given).
export function MoneyTrailPanel({ trail, m = en.dashboard.trail }: { trail: MoneyTrail; m?: Messages["dashboard"]["trail"] }) {
  const sheetNow = trail.sheet?.balance ?? null;
  const expectedSheet = trail.sheetShouldShow + trail.notInSheetTotal + trail.notReadBackTotal;
  const compared = sheetNow ?? expectedSheet;

  return (
    <section aria-labelledby="money-trail-title" className="space-y-4 text-sm">
      <h3 id="money-trail-title" className="font-heading text-base font-medium">{m.title}</h3>
      <div className="space-y-4">
        <div className="divide-y">
          <Step sign="" label={m.fundAmount} amount={trail.fundAmount} />
          <Step sign="−" label={m.spent} amount={trail.spent} note={m.spentNote} />
          {trail.notLiquidatedTotal > 0 ? (
            <Step
              sign="−"
              label={m.notLiquidated}
              amount={trail.notLiquidatedTotal}
              note={m.notLiquidatedNote}
              items={trail.notLiquidated}
            />
          ) : null}
          <Step sign="=" strong label={m.afterSettlements} amount={trail.cashAfterSettlements} />
          {trail.owedTotal > 0 ? (
            <Step
              sign="+"
              label={m.owed}
              amount={trail.owedTotal}
              note={m.owedNote}
              items={trail.owedToEmployees}
            />
          ) : null}
          {trail.changeTotal > 0 ? (
            <Step
              sign="−"
              label={m.change}
              amount={trail.changeTotal}
              note={m.changeNote}
              items={trail.changeToCollect}
            />
          ) : null}
          <Step sign="=" strong label={m.recorded} amount={trail.recordedCash} />
        </div>

        <div className="space-y-1 rounded-lg bg-muted/50 p-3">
          <p className="font-medium">{m.sheet}</p>
          <p>
            {m.shouldShow} <MoneyText value={expectedSheet} className="font-semibold" />
            {trail.notInSheetTotal > 0 ? <> {m.oncePending}<MoneyText value={trail.sheetShouldShow} /> {m.afterIt}</> : null}.
          </p>
          {trail.replenishedAheadTotal > 0 ? (
            <p className="text-muted-foreground">
              {m.includes} <MoneyText value={trail.replenishedAheadTotal} /> {m.includesNote}
            </p>
          ) : null}
          {trail.sheet ? (
            sheetNow === null ? (
              <p className="text-muted-foreground">{m.notReadYet}</p>
            ) : (
              <>
                <p>
                  {m.lastRead} <MoneyText value={sheetNow} className="font-semibold" />
                  {trail.sheet.syncedAt ? <span className="text-muted-foreground"> ({formatDateTime(trail.sheet.syncedAt)})</span> : null}
                </p>
                {trail.sheetUnexplained === 0 ? (
                  <p className="text-emerald-700 dark:text-emerald-400">{m.matches}</p>
                ) : (
                  <p className="font-medium text-destructive">
                    {m.differsBy} <MoneyText value={Math.abs(trail.sheetUnexplained ?? 0)} />{" "}
                    {(trail.sheetUnexplained ?? 0) > 0 ? m.tooHigh : m.tooLow}{m.lookInSheet}
                  </p>
                )}
              </>
            )
          ) : (
            <p className="text-muted-foreground">{m.noSheet}</p>
          )}
        </div>

        <div className="space-y-1">
          <p className="font-medium">{m.whyDiffer}</p>
          {trail.difference === 0 ? (
            <p className="text-muted-foreground">{m.agree}</p>
          ) : (
            <>
              <p>
                {m.appShows} <MoneyText value={trail.recordedCash} className="font-semibold" />{sheetNow === null ? m.sheetShouldShow : m.sheetShows}{" "}
                <MoneyText value={compared} className="font-semibold" />{m.appIs}{" "}
                <MoneyText value={Math.abs(trail.difference)} className="font-semibold" /> {trail.difference > 0 ? m.higherBecause : m.lowerBecause}
              </p>
              <ul className="space-y-1 pl-4">
                {trail.reasons.map((reason) => (
                  <li key={reason.text} className="list-disc">
                    <span className="font-medium">
                      {reason.sign > 0 ? "+" : "−"}
                      <MoneyText value={reason.amount} />
                    </span>{" "}
                    {reason.text}
                  </li>
                ))}
              </ul>
              <p className="text-xs text-muted-foreground">
                {m.clearOnTheirOwn}
              </p>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
