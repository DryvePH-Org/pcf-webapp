// By voice or on the form: how a budget request is started. The last pick is only a marker on the choice, so it stays
// on the device.
export type RequestMode = "voice" | "form";

const KEY = "pcf:request-mode";

export const readRequestMode = (value: unknown): RequestMode | null => (value === "voice" || value === "form" ? value : null);

export function lastRequestMode(): RequestMode | null {
  try {
    return readRequestMode(window.localStorage.getItem(KEY));
  } catch {
    return null;
  }
}

export function rememberRequestMode(mode: RequestMode) {
  try {
    window.localStorage.setItem(KEY, mode);
  } catch {
    // without browser storage nothing is marked
  }
}

export type PastRequest = { fund_id: string; amount: string; purpose: string };

// The newest different requests, for "Ask again". Only funds the person can still request from.
export function pastRequests(rows: { fund_id: string; amount: number; purpose: string }[], fundIds: string[], max = 3): PastRequest[] {
  const seen = new Set<string>();
  const out: PastRequest[] = [];
  for (const row of rows) {
    if (!fundIds.includes(row.fund_id)) continue;
    const amount = row.amount.toFixed(2);
    const key = `${row.fund_id}|${amount}|${row.purpose.trim().toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ fund_id: row.fund_id, amount, purpose: row.purpose });
    if (out.length === max) break;
  }
  return out;
}
