// Where a fund's money is, in plain steps, and why the app and the Google Sheet can show
// different balances. Everything is worked from the individual vouchers, liquidations and
// settlements (in centavos), so each peso of a difference can be pointed at.
//
//   The app counts a voucher's cash advance as out when it is released, and corrects it only
//   when a settlement (change returned, or a reimbursement paid) is RECORDED.
//   The sheet subtracts only what was actually spent, once a liquidation is approved.
//
// So, with F the fund, S what approved liquidations spent and U advances not yet liquidated:
//   sheet should show        = F - S + R, with R the replenished cash its tabs already hold and the app does not:
//                              a tab opens when the approver approves, the app waits for the cash handover
//   cash once all is settled = F - S - U
//   cash the app records     = (that) + reimbursements owed - change still to come back
export type TrailVoucher = { id: string; pcv_number: string; payee: string; amount: number };
export type TrailLiquidation = { voucher_id: string; status: string; total_spent: number };
export type TrailSettlement = { voucher_id: string; kind: "return" | "reimbursement"; amount: number };
export type TrailItem = { who: string; ref: string; amount: number };

export type MoneyTrail = {
  fundAmount: number;
  spent: number;
  notLiquidated: TrailItem[];
  notLiquidatedTotal: number;
  owedToEmployees: TrailItem[];
  owedTotal: number;
  changeToCollect: TrailItem[];
  changeTotal: number;
  cashAfterSettlements: number;
  recordedCash: number;
  // Approved liquidations whose sheet update is still waiting or has failed.
  notInSheet: TrailItem[];
  notInSheetTotal: number;
  // Written to the sheet after the app last read it: the sheet has them, the balance the app holds does not yet.
  notReadBack: TrailItem[];
  notReadBackTotal: number;
  // Replenished cash that is on the sheet's tabs and not in the app yet: waiting for the handover, or sent back.
  replenishedAheadTotal: number;
  sheetShouldShow: number;
  sheet: { balance: number | null; syncedAt: string | null } | null;
  // What the sheet last showed minus what it should show; null when it was never read.
  sheetUnexplained: number | null;
  // Recorded cash minus the sheet's balance (the sheet's own, or the expected one).
  difference: number;
  reasons: { sign: 1 | -1; amount: number; text: string }[];
};

const cents = (value: number) => Math.round(value * 100);
const pesos = (value: number) => value / 100;

export function buildMoneyTrail(input: {
  fundAmount: number;
  vouchers: TrailVoucher[];
  liquidations: TrailLiquidation[];
  settlements: TrailSettlement[];
  notInSheetVoucherIds?: string[];
  notReadBackVoucherIds?: string[];
  // replenishments with an open tab that are not closed: `sentBack` when they were rejected after the tab opened
  openTabReplenishments?: { amount: number; sentBack: boolean }[];
  sheet?: { balance: number | null; syncedAt: string | null } | null;
}): MoneyTrail {
  const liquidationOf = new Map(input.liquidations.map((row) => [row.voucher_id, row]));
  const settlementOf = new Map(input.settlements.map((row) => [row.voucher_id, row]));
  const waiting = new Set(input.notInSheetVoucherIds ?? []);
  const unread = new Set(input.notReadBackVoucherIds ?? []);

  let spent = 0;
  const notLiquidated: TrailItem[] = [];
  const owed: TrailItem[] = [];
  const change: TrailItem[] = [];
  const notInSheet: TrailItem[] = [];
  const notReadBack: TrailItem[] = [];

  for (const voucher of input.vouchers) {
    const advance = cents(voucher.amount);
    const liquidation = liquidationOf.get(voucher.id);
    const settlement = settlementOf.get(voucher.id);
    const item = (amount: number): TrailItem => ({ who: voucher.payee, ref: voucher.pcv_number, amount: pesos(amount) });
    if (liquidation?.status !== "approved") {
      notLiquidated.push(item(advance));
      continue;
    }
    const actual = cents(liquidation.total_spent);
    spent += actual;
    if (waiting.has(voucher.id)) notInSheet.push(item(actual));
    else if (unread.has(voucher.id)) notReadBack.push(item(actual));
    if (!settlement) {
      const gap = advance - actual;
      if (gap > 0) change.push(item(gap));
      else if (gap < 0) owed.push(item(-gap));
    }
  }

  const sum = (items: TrailItem[]) => items.reduce((total, row) => total + cents(row.amount), 0);
  const fund = cents(input.fundAmount);
  const notLiquidatedTotal = sum(notLiquidated);
  const owedTotal = sum(owed);
  const changeTotal = sum(change);
  const notInSheetTotal = sum(notInSheet);
  const notReadBackTotal = sum(notReadBack);

  const cashAfter = fund - spent - notLiquidatedTotal;
  const recorded = cashAfter + owedTotal - changeTotal;
  const ahead = (sentBack: boolean) =>
    (input.openTabReplenishments ?? []).filter((row) => row.sentBack === sentBack).reduce((total, row) => total + cents(row.amount), 0);
  const waitingHandover = ahead(false);
  const sentBackTotal = ahead(true);
  const sheetShould = fund - spent + waitingHandover + sentBackTotal;
  // the balance the app last read does not include what was written since; it will on the next read
  const sheetExpected = sheetShould + notInSheetTotal + notReadBackTotal;
  const sheetNow = input.sheet?.balance === null || input.sheet?.balance === undefined ? null : cents(input.sheet.balance);

  const reasons: MoneyTrail["reasons"] = [];
  if (owedTotal > 0)
    reasons.push({ sign: 1, amount: pesos(owedTotal), text: "is owed to employees and not recorded as paid yet. The cash is still in the box, but the sheet already counts it as spent." });
  if (notLiquidatedTotal > 0)
    reasons.push({ sign: -1, amount: pesos(notLiquidatedTotal), text: "was handed out and is not liquidated yet. The app counts it as out; the sheet only records it once the liquidation is approved." });
  if (changeTotal > 0)
    reasons.push({ sign: -1, amount: pesos(changeTotal), text: "is change an employee still has to give back. The sheet only counts what was spent." });
  if (notInSheetTotal > 0)
    reasons.push({ sign: -1, amount: pesos(notInSheetTotal), text: "was approved but is not written to the sheet yet (waiting for Grokbot)." });
  if (notReadBackTotal > 0)
    reasons.push({ sign: -1, amount: pesos(notReadBackTotal), text: "was written to the sheet but not read back yet. It shows in the sheet's balance on the next read." });
  if (waitingHandover > 0)
    reasons.push({ sign: -1, amount: pesos(waitingHandover), text: "is replenished cash the sheet already shows. The app adds it when Accounting confirms the cash was handed to the custodian." });
  if (sentBackTotal > 0)
    reasons.push({ sign: -1, amount: pesos(sentBackTotal), text: "belongs to a replenishment that was sent back after its sheet tab was opened. The next approved replenishment corrects that tab." });

  return {
    fundAmount: pesos(fund),
    spent: pesos(spent),
    notLiquidated,
    notLiquidatedTotal: pesos(notLiquidatedTotal),
    owedToEmployees: owed,
    owedTotal: pesos(owedTotal),
    changeToCollect: change,
    changeTotal: pesos(changeTotal),
    cashAfterSettlements: pesos(cashAfter),
    recordedCash: pesos(recorded),
    notInSheet,
    notInSheetTotal: pesos(notInSheetTotal),
    notReadBack,
    notReadBackTotal: pesos(notReadBackTotal),
    replenishedAheadTotal: pesos(waitingHandover + sentBackTotal),
    sheetShouldShow: pesos(sheetShould),
    sheet: input.sheet ?? null,
    sheetUnexplained: sheetNow === null ? null : pesos(sheetNow - sheetExpected),
    difference: pesos(recorded - (sheetNow ?? sheetExpected)),
    reasons,
  };
}
