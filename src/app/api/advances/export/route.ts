import { messagesFor } from "@/i18n";
import { differenceOf, readFilters } from "@/lib/advances";
import { loadForExport } from "@/lib/advances-data";
import { getCurrentUser } from "@/lib/auth";
import { toCsv } from "@/lib/csv";

export const dynamic = "force-dynamic";

// The list as a file: one row for each advance, with the same filters as the page. It joins what used to be three files
// (requests, vouchers, liquidations).
export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Sign in to download the list." }, { status: 403 });
  const rows = await loadForExport(readFilters(Object.fromEntries(new URL(request.url).searchParams))).catch(() => null);
  if (!rows) return Response.json({ error: "Could not download the list." }, { status: 500 });
  const w = messagesFor("en").advances; // the files stay in English, like the sheets
  const csv = toCsv(
    ["Voucher", "Request", "Date", "Name", "Purpose", "Fund", "Amount", "Spent", "Difference (positive = return)", "Step", "Status"],
    rows.map((row) => [
      row.voucherId ? row.ref : "",
      row.requestNo ?? "",
      row.date,
      row.person,
      row.what,
      row.fund,
      row.amount,
      row.spent ?? "",
      row.spent === null ? "" : differenceOf(row),
      w.steps[row.where][0],
      row.flagged ? w.states.flagged : (EXPORT_STATE[row.state] ?? w.states[row.state] ?? row.state),
    ]),
  );
  return new Response("\ufeff" + csv, {
    headers: { "Content-Type": "text/csv;charset=utf-8", "Content-Disposition": 'attachment; filename="cash-advances.csv"', "Cache-Control": "no-store" },
  });
}

const EXPORT_STATE: Record<string, string> = {
  asked: "Waiting for the custodian or approver",
  large: "Waiting for the approver",
  ready: "Approved, cash not given yet",
  voucher_approval: "Voucher waiting for the approver",
  out: "Receipts not started",
  started: "Receipts started",
  sent_back: "Receipts to fix",
  check: "Receipts sent, not checked yet",
  take_back: "Change to take back",
  pay: "Extra to pay",
  pay_approval: "Extra to pay, needs the approver",
  unused: "Not used, cash to take back",
};
