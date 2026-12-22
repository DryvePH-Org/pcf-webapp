import { GROKBOT_BUYING_TARGET } from "@/lib/grokbot/contract";
import { createHash } from "node:crypto";
import { beforeEach, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/grokbot/operations/[id]/route";
vi.mock("@/lib/grokbot/delivery", () => ({ dispatchGrokbot: vi.fn() }));
vi.mock("@/lib/grokbot/tabs", async () => {
  const { GROKBOT_TARGETS } = await import("@/lib/grokbot/targets");
  return {
    targetOfOperation: async (operation: { sheet_id: number }) =>
      operation.sheet_id === 555
        ? { ...GROKBOT_TARGETS.buying, sheet_id: 555, sheet_title: "PCF REPLENISHMENT #16 - DECEMBER 2026" }
        : GROKBOT_TARGETS.buying,
  };
});
// work that runs after the answer is sent is not part of these tests
vi.mock("next/server", () => ({ after: vi.fn() }));
const id = "91000000-0000-4000-8000-000000000001";
const token = "test-callback-token-long-enough-for-validation";
const { state, update, rpc } = vi.hoisted(() => ({
  state: { record: null as Record<string, unknown> | null },
  rpc: vi.fn(async () => ({ data: false, error: null })),
  update: vi.fn(() => ({ eq: () => ({ in: async () => ({ error: null }) }) })),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    rpc,
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: state.record, error: null }),
        }),
      }),
      update,
    }),
  }),
}));
beforeEach(() => {
  update.mockClear();
  rpc.mockClear();
  state.record = {
    id,
    kind: "reference_audit",
    status: "queued",
    callback_hash: createHash("sha256").update(token).digest("hex"),
    expires_at: new Date(Date.now() + 60000).toISOString(),
    spreadsheet_id: GROKBOT_BUYING_TARGET.spreadsheet_id,
    sheet_id: GROKBOT_BUYING_TARGET.sheet_id,
    report: null,
    payload: {},
  };
});
const context = { params: Promise.resolve({ id }) };
const request = (body: unknown, secret = token) =>
  new Request("https://pcf.dryveph.io/api/grokbot/operations/" + id, {
    method: "POST",
    headers: {
      authorization: "Bearer " + secret,
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  });
it("requires the scoped token and hides it from operation reads", async () => {
  expect(
    (await POST(request({}, "incorrect-token-with-sufficient-length"), context))
      .status,
  ).toBe(401);
  const response = await GET(
    new Request("https://pcf.dryveph.io/api/grokbot/operations/" + id, {
      headers: { authorization: "Bearer " + token },
    }),
    context,
  );
  expect(response.status).toBe(200);
  expect(await response.text()).not.toContain("callback_hash");
});
it("requires a matching operation and completion report", async () => {
  expect(
    (await POST(request({ operation_id: id, status: "completed" }), context))
      .status,
  ).toBe(400);
  expect(
    (
      await POST(
        request({
          operation_id: "91000000-0000-4000-8000-000000000002",
          status: "completed",
          report: { verified: true },
        }),
        context,
      )
    ).status,
  ).toBe(400);
  expect(
    (
      await POST(
        request({
          operation_id: id,
          status: "completed",
          report: { verified: true },
        }),
        context,
      )
    ).status,
  ).toBe(200);
  expect(update).toHaveBeenCalledOnce();
});
it("acknowledges duplicate completion without rewriting a terminal result", async () => {
  state.record!.status = "completed";
  const response = await POST(
    request({
      operation_id: id,
      status: "completed",
      report: { verified: true },
    }),
    context,
  );
  expect(await response.json()).toMatchObject({
    already_recorded: true,
    status: "completed",
  });
  expect(update).not.toHaveBeenCalled();
});

it("requires a runner claim and rejects another runner or unverified financial completion", async () => {
  const runner = "91000000-0000-4000-8000-000000000003";
  state.record = {
    ...state.record,
    kind: "liquidation_approved",
    status: "running",
    runner_id: runner,
  };
  expect(
    (
      await POST(
        request({ operation_id: id, status: "running", report: {} }),
        context,
      )
    ).status,
  ).toBe(400);
  expect(
    (
      await POST(
        request({
          operation_id: id,
          status: "running",
          runner_id: runner,
          report: {},
        }),
        context,
      )
    ).status,
  ).toBe(409);
  expect(
    (
      await POST(
        request({
          operation_id: id,
          status: "completed",
          runner_id: "91000000-0000-4000-8000-000000000004",
          report: { verified: true },
        }),
        context,
      )
    ).status,
  ).toBe(409);
  expect(
    (
      await POST(
        request({
          operation_id: id,
          status: "completed",
          runner_id: runner,
          report: { verified: true },
        }),
        context,
      )
    ).status,
  ).toBe(422);
  expect(update).not.toHaveBeenCalled();
});

it("serves the complete authenticated payload outside the compact webhook", async () => {
  const lines = Array.from({ length: 40 }, (_, index) => ({
    entry_id: index,
    particulars: "Exact line " + index,
  }));
  state.record!.payload = { event: "pcf.liquidation.approved", lines };
  state.record!.kind = "liquidation_approved";
  const response = await GET(
    new Request(
      "https://pcf.dryveph.io/api/grokbot/operations/" + id + "?part=payload",
      { headers: { authorization: "Bearer " + token } },
    ),
    context,
  );
  expect(response.status).toBe(200);
  const body = await response.json();
  expect(body.payload.lines).toEqual(lines);
  expect(body.operation_id).toBe(id);
  expect(JSON.stringify(body)).not.toContain("callback_hash");
  expect(JSON.stringify(body)).not.toContain(token);
});
it("distinguishes dispatched jobs from owned runner claims without exposing the owner's UUID", async () => {
  const runner = "91000000-0000-4000-8000-000000000003";
  state.record = { ...state.record, status: "running", runner_id: null };
  const read = () =>
    GET(
      new Request("https://pcf.dryveph.io/api/grokbot/operations/" + id, {
        headers: { authorization: "Bearer " + token },
      }),
      context,
    );
  expect(await (await read()).json()).toMatchObject({
    status: "running",
    runner_claimed: false,
    next_action: "claim_runner",
  });
  state.record.runner_id = runner;
  const owned = await (await read()).json();
  expect(owned).toMatchObject({
    runner_claimed: true,
    next_action: "resume_with_saved_runner_or_stop",
  });
  expect(JSON.stringify(owned)).not.toContain(runner);
});

it("accepts a read of a long, below-zero ledger, and still refuses an oversized financial report", async () => {
  const runner = "91000000-0000-4000-8000-000000000003";
  const word = (value: string) => ({ userEnteredValue: { stringValue: value }, effectiveValue: { stringValue: value }, formattedValue: value });
  const amount = (value: number, formula?: string) => ({
    userEnteredValue: formula ? { formulaValue: formula } : { numberValue: value },
    effectiveValue: { numberValue: value },
    formattedValue: value < 0 ? `(${Math.abs(value).toFixed(2)})` : value.toFixed(2),
  });
  const headers = ["#", "TAG", "PCF#", "DATE", "PARTICULAR", "PLATE", "POINT PERSON", "COMPANY / PAYEE", "SI/OR#", "TIN NUMBER", "INPUT VAT", "IN", "OUT", "BALANCE"];
  const grid: object[][] = [[], [], [], [], [{}, ...headers.map(word)]];
  grid.push([{}, word("BEGINNING BALANCE"), ...Array.from({ length: 10 }, () => ({})), amount(40000), {}, amount(40000, "=L6+M6-N6")]);
  let balance = 40000;
  for (let row = 7; row <= 700; row++) {
    balance -= 100;
    grid.push([
      {}, amount(row - 6), word("NCE - MEALS"), word("B-" + String(row).padStart(4, "0")), word("12/22/2026"),
      word("Synthetic expense with a description of ordinary length " + row), word("N/A"), word("SAMPLE PERSON"), word("SAMPLE COMPANY INC."),
      {}, word("000-000-000-000"), {}, {}, amount(100), amount(balance, `=O${row - 1}+L${row}+M${row}-N${row}`),
    ]);
  }
  grid.push([{}, {}, {}, word("PREPARED BY:")]);
  const report = {
    verified: true,
    spreadsheet_id: GROKBOT_BUYING_TARGET.spreadsheet_id,
    sheet_id: GROKBOT_BUYING_TARGET.sheet_id,
    checks: { write_scope: true },
    snapshot: { ...GROKBOT_BUYING_TARGET, grid },
  };
  const body = { operation_id: id, status: "completed", runner_id: runner, report };
  expect(JSON.stringify(body).length).toBeGreaterThan(438_403); // the size the Buying sheet reached on 2026-12-22

  state.record = { ...state.record, kind: "workbook_refresh", status: "running", runner_id: runner, payload: { refresh_token: "91000000-0000-4000-8000-000000000005" } };
  expect((await POST(request(body), context)).status).toBe(200);
  const saved = (rpc.mock.calls as unknown as [string, { p_rows: unknown[]; p_tab: { ledger: { ledger_balance: number } } }][]).find(([name]) => name === "apply_grokbot_book_snapshot");
  expect(saved?.[1].p_rows).toHaveLength(694);
  expect(saved?.[1].p_tab.ledger.ledger_balance).toBe(-29400);
  // the database refuses a report over 262,144 bytes, so the job is recorded without the sheet's content
  const recorded = (rpc.mock.calls as unknown as [string, { p_report: Record<string, unknown> }][]).find(([name]) => name === "record_grokbot_result");
  expect(recorded?.[1].p_report).toMatchObject({ verified: true, checks: { write_scope: true } });
  expect(JSON.stringify(recorded?.[1].p_report).length).toBeLessThan(262_144);

  state.record = { ...state.record, kind: "liquidation_approved" };
  expect((await POST(request(body), context)).status).toBe(413);
});

it("reads a tab a replenishment opened under its own ID and title, though it is shorter than the first tab", async () => {
  const runner = "91000000-0000-4000-8000-000000000003";
  const word = (value: string) => ({ userEnteredValue: { stringValue: value }, effectiveValue: { stringValue: value }, formattedValue: value });
  const amount = (value: number, formula?: string) => ({ userEnteredValue: formula ? { formulaValue: formula } : { numberValue: value }, effectiveValue: { numberValue: value } });
  const headers = ["#", "TAG", "PCF#", "DATE", "PARTICULAR", "PLATE", "POINT PERSON", "COMPANY / PAYEE", "SI/OR#", "TIN NUMBER", "INPUT VAT", "IN", "OUT", "BALANCE"];
  const row = (cells: Record<number, object>) => Array.from({ length: 15 }, (_, index) => cells[index] ?? {});
  // the balance forwarded is below zero, then the replenished cash, then the first expense
  const grid: object[][] = [[], [], [], [], [{}, ...headers.map(word)],
    row({ 5: word("BALANCE FORWARDED"), 12: amount(-18730, "='PCF REPLENISHMENT - BUYING (NOV-DEC 2026)'!O210"), 14: amount(-18730, "=L6+M6-N6") }),
    row({ 4: word("12/22/2026"), 5: word("PCF REPLENISHMENT #16"), 12: amount(40000), 14: amount(21270, "=O6+L7+M7-N7") }),
    row({ 1: amount(1), 2: word("NCE - MEALS"), 3: word("B-0101"), 4: word("12/22/2026"), 5: word("LUNCH"), 7: word("SAMPLE PERSON"), 13: amount(750), 14: amount(20520, "=O7+L8+M8-N8") }),
    ...Array.from({ length: 40 }, (_, index) => row({ 14: amount(20520, `=O${index + 8}+L${index + 9}+M${index + 9}-N${index + 9}`) })),
    row({ 3: word("PREPARED BY:") })];
  const tab = { spreadsheet_id: GROKBOT_BUYING_TARGET.spreadsheet_id, sheet_id: 555, sheet_title: "PCF REPLENISHMENT #16 - DECEMBER 2026" };
  const read = (snapshot: object) => ({ operation_id: id, status: "completed", runner_id: runner, report: { verified: true, spreadsheet_id: tab.spreadsheet_id, sheet_id: 555, checks: { write_scope: true }, snapshot } });
  state.record = { ...state.record, sheet_id: 555, kind: "workbook_refresh", status: "running", runner_id: runner, payload: { refresh_token: "91000000-0000-4000-8000-000000000005" } };
  // the closed tab's content under the open tab's job is refused
  expect((await POST(request(read({ ...GROKBOT_BUYING_TARGET, grid })), context)).status).toBe(422);
  expect((await POST(request(read({ ...tab, grid })), context)).status).toBe(200);
  const saved = (rpc.mock.calls as unknown as [string, { p_rows: { voucher: string }[]; p_tab: { sheetId: number; title: string; replenishmentNumber: number; ledger: object } }][]).find(([name]) => name === "apply_grokbot_book_snapshot")![1];
  expect(saved.p_rows.map((line) => line.voucher)).toEqual(["B-0101"]);
  expect(saved.p_tab).toMatchObject({ sheetId: 555, title: tab.sheet_title, replenishmentNumber: 16, ledger: { opening_balance: -18730, outflows: 750, ledger_balance: 20520, formula_errors: 0 } });
});
