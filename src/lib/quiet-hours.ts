// Reminders wait while people sleep: from 9 pm to 7 am in Manila (UTC+8 all year, no daylight saving).
export const QUIET_FROM_HOUR = 21;
export const QUIET_UNTIL_HOUR = 7;

export function manilaHour(now: Date): number {
  return (now.getUTCHours() + 8) % 24;
}

export function isQuiet(now: Date): boolean {
  const hour = manilaHour(now);
  return hour >= QUIET_FROM_HOUR || hour < QUIET_UNTIL_HOUR;
}
