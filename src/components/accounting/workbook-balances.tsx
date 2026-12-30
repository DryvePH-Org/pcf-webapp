import { ArrowUpRight, FileSpreadsheet } from "lucide-react";
import Link from "@/components/shared/link";

import { Facts, GlanceCard, Lines, Nothing, OpenLine, Pill, type PillTone, SplitBar } from "@/components/shared/glance";
import { ReadSheetButton } from "@/components/sheets/read-sheet-button";
import { SheetProblem } from "@/components/sheets/sheet-problem";
import { Button } from "@/components/ui/button";
import type { Messages } from "@/i18n";
import { getMessages } from "@/i18n/server";
import type { AccountingReport } from "@/lib/accounting";
import { isGrokbotBook } from "@/lib/grokbot/targets";
import { formatPHP } from "@/lib/money";
import { sheetProblem } from "@/lib/sheets/book-status";
import { isBookOpen } from "@/lib/sheets/open-books";
import { hoursSinceRead, readAge } from "@/lib/sheets/read-age";
import type { SheetTab, Workbook } from "@/lib/sheets/types";

/** The balance of each fund's Google Sheet as of its last read. One that needs a look is already open. */
export async function WorkbookBalances({ books, people, report, w, canRead }: { books: Workbook[]; people: Map<string, string>; report: AccountingReport; w: Messages["accounting"]; /** may ask Grokbot to read a sheet now */ canRead: boolean }) {
  const rows = books
    .map((book) => {
      const tab = (book.catalog as unknown as SheetTab[]).find((item) => item.sheetId === book.active_sheet_id);
      return { book, tab, ledger: tab?.ledger ?? null, isOpen: isBookOpen(book.id), period: report.by_workbook.find((item) => item.book_id === book.id) };
    })
    // the ones with a balance first
    .sort((a, b) => Number(b.isOpen) - Number(a.isOpen) || Number(Boolean(b.ledger)) - Number(Boolean(a.ledger)));
  const state = ({ book, tab, ledger, isOpen }: (typeof rows)[number]): [PillTone, string] => {
    const s = w.state;
    if (!isOpen) return ["none", s.closed];
    if (book.refresh_until) return ["wait", s.reading];
    const problem = sheetProblem(book.sync_error);
    if (problem?.kind === "failed") return ["late", s.failed];
    if (!tab) return ["none", s.noTab];
    if (ledger?.formula_errors) return ["late", s.formula];
    if (ledger?.balanced === false) return ["late", s.subtotal];
    if (!ledger) return ["none", s.unread];
    return problem ? ["wait", s.warning] : ["good", s.ok];
  };
  const amount = (value: number | null | undefined) => (value === null || value === undefined ? <span className="text-muted-foreground">{w.unavailable}</span> : <span className="tabular-nums">{formatPHP(value)}</span>);
  const { problem } = (await getMessages()).sheets;
  return (
    <GlanceCard icon={FileSpreadsheet} title={w.balances} hint={w.balancesHint} width="all">
      {rows.length ? (
        <Lines>
          {rows.map((row) => {
            const { book, tab, ledger, isOpen } = row;
            const [tone, label] = state(row);
            const live = isOpen && book.enabled;
            const { stale } = readAge(book.last_synced_at);
            const hours = hoursSinceRead(book.last_synced_at);
            const cash = ledger?.cash_on_hand, out = ledger?.unliquidated;
            return (
              <OpenLine
                key={book.id}
                face={book.name}
                title={book.name}
                open={tone === "late" || (live && stale)}
                note={
                  <>
                    {people.get(book.custodian_id ?? "") ?? w.noCustodian} · {tab?.title ?? w.noTab}
                    {live ? <span className={stale ? "block font-semibold text-wait" : "block"}>{hours === null ? w.read.none : w.read.ago(hours)}</span> : null}
                  </>
                }
                amount={cash === null || cash === undefined ? undefined : formatPHP(cash)}
                pill={<Pill tone={tone}>{label}</Pill>}
              >
                {!isOpen ? <p className="text-sm text-muted-foreground">{w.opensLater}</p> : (
                  <>
                    {live && stale ? <p className="text-sm font-medium text-wait">{w.read.stale}</p> : null}
                    <SheetProblem syncError={book.sync_error} w={problem} />
                    {cash && out && cash > 0 && out > 0 ? <SplitBar parts={[{ label: w.cash, value: cash, text: formatPHP(cash) }, { label: w.unliquidated, value: out, text: formatPHP(out) }]} /> : null}
                    <Facts
                      facts={[
                        [w.ledger, amount(ledger?.ledger_balance)],
                        [w.cash, amount(cash)],
                        [w.unliquidated, amount(out)],
                        [w.period, <>{amount(row.period?.amount ?? 0)} <span className="text-[13px] font-normal text-muted-foreground">{w.entries(row.period?.count ?? 0)}</span></>],
                      ]}
                    />
                    {ledger ? null : <p className="text-[13px] text-muted-foreground">{w.unavailableSay}</p>}
                    <div className="flex flex-wrap items-start gap-2">
                      <Button variant="outline" className="h-11" nativeButton={false} render={<a target="_blank" rel="noreferrer" href={`https://docs.google.com/spreadsheets/d/${book.spreadsheet_id}/edit${tab ? `#gid=${tab.sheetId}` : ""}`} />}>
                        {w.openWorkbook}
                        <ArrowUpRight />
                      </Button>
                      {live && canRead && isGrokbotBook(book.id) ? <ReadSheetButton book={book.id} /> : null}
                    </div>
                  </>
                )}
              </OpenLine>
            );
          })}
        </Lines>
      ) : <Nothing>{w.balancesNone}</Nothing>}
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" className="h-10" nativeButton={false} render={<Link href="/replenishments/summary" />}>{w.summary}</Button>
        <Button variant="outline" className="h-10" nativeButton={false} render={<Link href="/accounting/workbooks" />}>{w.assignments}</Button>
      </div>
    </GlanceCard>
  );
}
