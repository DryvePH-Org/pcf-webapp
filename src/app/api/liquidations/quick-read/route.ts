import { readQuickReceipt } from "@/lib/quick-reader";

// Reads one Quick Liquidation photo. A route and not a server action: a browser runs its actions one after the other,
// so a photo waiting in line would hold up the automatic save and Submit.
export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(process.env.APP_URL ?? request.url).origin)
    return Response.json({ error: "Invalid origin." }, { status: 403 });
  if (Number(request.headers.get("content-length")) > 4096) return Response.json({ error: "Too large." }, { status: 413 });
  const input = await request.json().catch(() => null);
  return Response.json(await readQuickReceipt(input), { headers: { "Cache-Control": "no-store" } });
}
