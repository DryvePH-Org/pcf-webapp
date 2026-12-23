// The pets' Christmas party: 1 December to 6 January (Three Kings) in Manila, every year. It starts and ends by itself.
export function isChristmas(now: Date): boolean {
  // Manila time, as everywhere else in the app (UTC+8, no daylight saving)
  const manila = new Date(now.getTime() + 8 * 3600_000);
  const month = manila.getUTCMonth();
  return month === 11 || (month === 0 && manila.getUTCDate() <= 6);
}
