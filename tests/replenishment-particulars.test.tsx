import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { IncludedVouchers } from "@/components/replenishments/included-vouchers";
import { ReplenishmentPrint } from "@/components/replenishments/replenishment-print";
import type { ReplenishmentVoucherRow } from "@/components/replenishments/types";
import { categoryTotals, plateToShow, purposeToShow, sumMoney } from "@/lib/replenishment-lines";

const voucher = (over: Partial<ReplenishmentVoucherRow>): ReplenishmentVoucherRow => ({
  id: "v1", liquidation_id: "l1", pcv_number: "SMP-0001", voucher_date: "2026-12-01", payee: "Sample Payee", particulars: "Repair budget",
  advance_amount: "500", amount: "450.50", receipt_url: null, no_receipt_reason: null,
  lines: [
    { particulars: "Brake pads", amount: "300.25", category_name: "PARTS", plate: "ABC 1234" },
    { particulars: "Brake fluid", amount: "150.25", category_name: "PARTS", plate: null },
  ],
  ...over,
});

describe("what a voucher paid for", () => {
  it("shows the purpose only when the expenses do not already say it", () => {
    expect(purposeToShow("Repair budget", [{ particulars: "Brake pads" }])).toBe("Repair budget");
    expect(purposeToShow("BRAKE PADS.", [{ particulars: "Brake pads" }])).toBeNull();
    expect(purposeToShow("Brake pads; Brake fluid", [{ particulars: "Brake pads" }, { particulars: "Brake fluid" }])).toBeNull();
    expect(purposeToShow("4 pcs tires", [{ particulars: "4 pcs tires 185/65 R15" }])).toBeNull();
    expect(purposeToShow("  ", [{ particulars: "Brake pads" }])).toBeNull();
  });

  it("shows the plate only when there is one and the particulars do not name it", () => {
    expect(plateToShow("ABC 1234", "Brake pads")).toBe("ABC 1234");
    expect(plateToShow("ABC 1234", "Brake pads for abc1234")).toBeNull();
    expect(plateToShow("N/A", "Meals")).toBeNull();
    expect(plateToShow(undefined, "Meals")).toBeNull();
  });

  it("counts every expense in its category and adds money without rounding drift", () => {
    expect(categoryTotals([voucher({})])).toEqual([{ name: "PARTS", count: 2, amount: "450.50" }]);
    expect(sumMoney(["0.1", "0.2"])).toBe("0.30");
  });
});

describe("the included vouchers on the page and on paper", () => {
  const vouchers = [voucher({}), voucher({ id: "v2", pcv_number: "SMP-0002", particulars: "Lunch", amount: "120", advance_amount: "120", lines: [{ particulars: "Lunch", amount: "120", category_name: "MEALS", plate: null }] })];
  const page = renderToStaticMarkup(<IncludedVouchers vouchers={vouchers} total="570.50" />);
  const paper = renderToStaticMarkup(
    <ReplenishmentPrint
      requestNo={'REP-2026-0001"; } body { display: none'} fundName="Sample Fund" createdAt="2026-12-02T02:00:00Z" status="accounting_approved" total="570.50"
      vouchers={vouchers} categoryTotals={categoryTotals(vouchers)} requestedByName="Sample Custodian" reviewedByName="Sample Accountant"
      reviewedAt="2026-12-03T02:00:00Z" reviewNote={null} approvedByName={null} approvedAt={null} handover="Not recorded" scope={["Covers these."]}
    />,
  );

  it("names every expense, its car and what the cash was for", () => {
    for (const html of [page, paper]) for (const text of ["Brake pads", "ABC 1234", "Brake fluid", "₱150.25", "For: Repair budget", "Lunch", "₱620.00", "₱570.50"]) expect(html).toContain(text);
    expect(page).not.toContain("For: Lunch");
  });

  it("prints the total once after the last voucher, with room for every signature", () => {
    expect(paper).not.toContain("<tfoot");
    for (const text of ["Requested by", "Reviewed by Accounting", "Approved by", "Cash received by"]) expect(paper).toContain(text);
  });

  it("keeps the request number harmless inside the page footer style", () => {
    expect(paper).toContain('content: "REP-2026-0001bodydisplaynone"');
  });
});
