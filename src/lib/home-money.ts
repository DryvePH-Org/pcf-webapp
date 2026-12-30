import { cashAfterSettlements } from "@/lib/fund-cash";

export type FundRow = {
  fund_id: string;
  name: string;
  fund_amount: number;
  released_vouchers_total: number;
  expected_cash: number;
  is_low: boolean;
  advances_pending_liquidation?: number;
  returns_due?: number;
  reimbursements_due?: number;
};

export type FundMoney = { fund: number; box: number; people: number; spent: number; onTheWay: number };

// Where a fund's money is, in four parts that always add up to the fund. "In the box" is the same figure as "Cash you
// should be holding": what is left once every pending return and reimbursement is recorded. Worked in centavos.
export function fundMoney(fund: FundRow, openReplenishments = 0): FundMoney {
  const c = (value: number) => Math.round(value * 100);
  const total = c(fund.fund_amount);
  const box = c(cashAfterSettlements(fund).afterSettlements);
  const people = c(fund.advances_pending_liquidation ?? 0);
  const used = total - box - people;
  // a request can never hold more than what is spent and not yet refilled
  const onTheWay = Math.min(Math.max(0, c(openReplenishments)), Math.max(0, used));
  return { fund: total / 100, box: box / 100, people: people / 100, spent: (used - onTheWay) / 100, onTheWay: onTheWay / 100 };
}

export function addMoney(list: FundMoney[]): FundMoney {
  const sum = (key: keyof FundMoney) => Math.round(list.reduce((total, item) => total + item[key] * 100, 0)) / 100;
  return { fund: sum("fund"), box: sum("box"), people: sum("people"), spent: sum("spent"), onTheWay: sum("onTheWay") };
}

/** The share of the fund still in the box, as a whole percent. */
export const boxShare = (money: FundMoney): number => (money.fund > 0 ? Math.max(0, Math.round((money.box / money.fund) * 100)) : 0);

/** Hours until the receipts are due; below zero they are late. */
export const hoursLeft = (dueAt: string, now: Date): number => Math.ceil((new Date(dueAt).getTime() - now.getTime()) / 3_600_000);
