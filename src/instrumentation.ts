// The server's own timer for scheduled jobs: about once a minute it calls /api/cron/tick on itself, which sends the
// replenishment reminders and the other small jobs (see src/lib/cron/tick.ts). It runs in production when CRON_SECRET
// is set (CRON_INPROCESS=false turns it off), and in development only with CRON_INPROCESS=true. A GitHub schedule
// calls the same address every 15 minutes as a backup.
const EVERY_MS = 60_000;

export function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const secret = process.env.CRON_SECRET;
  const wanted = process.env.CRON_INPROCESS ?? (process.env.NODE_ENV === "production" ? "true" : "false");
  if (!secret || wanted !== "true") return;
  const holder = globalThis as typeof globalThis & { __pcfTick?: ReturnType<typeof setInterval> };
  if (holder.__pcfTick) return;
  const url = `http://127.0.0.1:${process.env.PORT || 3000}/api/cron/tick`;
  holder.__pcfTick = setInterval(() => {
    fetch(url, { method: "POST", headers: { Authorization: `Bearer ${secret}` }, signal: AbortSignal.timeout(50_000) }).catch(() => {
      // the server may still be starting, or busy; the next minute tries again
    });
  }, EVERY_MS);
  holder.__pcfTick.unref?.();
}
