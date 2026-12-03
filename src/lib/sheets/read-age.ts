// How long ago the app last read a sheet. A sheet is read after every encoded liquidation or replenishment, so a long
// quiet stretch means hand edits made in the sheet since then (a changed tag, for example) are not in the app yet.
// Pressing "Read the sheet now" brings them in.
export const STALE_AFTER_HOURS = 48;

export function readAge(lastSyncedAt: string | null | undefined, now = Date.now()): { label: string; stale: boolean } {
  if (!lastSyncedAt) return { label: "Not read yet", stale: true };
  const hours = Math.max(0, Math.floor((now - Date.parse(lastSyncedAt)) / 3_600_000));
  if (!Number.isFinite(hours)) return { label: "Not read yet", stale: true };
  const label = hours < 1 ? "Read just now" : hours < 24 ? `Read ${hours} ${hours === 1 ? "hour" : "hours"} ago` : `Read ${Math.floor(hours / 24)} ${Math.floor(hours / 24) === 1 ? "day" : "days"} ago`;
  return { label, stale: hours >= STALE_AFTER_HOURS };
}
