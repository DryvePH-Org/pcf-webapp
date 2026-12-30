// Receipts are due 48 hours after the cash goes out.
export const LIQUIDATION_HOURS = 48;

// "3 h", "2 d": how long it has been where it is.
export function ageLabel(since: string, now: Date): string {
  const hours = Math.max(0, Math.floor((now.getTime() - new Date(since).getTime()) / 3600_000));
  if (hours < 1) return "just now";
  if (hours < 48) return `${hours} h`;
  return `${Math.floor(hours / 24)} d`;
}
