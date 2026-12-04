import { NextResponse } from "next/server";

import { cronAuthorized } from "@/lib/cron/auth";
import { runTick } from "@/lib/cron/tick";

export const dynamic = "force-dynamic";

// Called about once a minute by the server's own timer (src/instrumentation.ts), and every 15 minutes by a GitHub
// schedule as a backup.
async function handle(request: Request) {
  if (!process.env.CRON_SECRET) return NextResponse.json({ ok: false, error: "CRON_SECRET is not set" }, { status: 503 });
  if (!cronAuthorized(request)) return NextResponse.json({ ok: false }, { status: 401 });
  return NextResponse.json({ ok: true, ...(await runTick()) });
}

export { handle as GET, handle as POST };
