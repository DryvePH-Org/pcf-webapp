import { loadNavIndicators } from "@/lib/nav-indicators";

export const dynamic = "force-dynamic";

// The counts in the menu, for the person signed in. Read with a plain GET and not a server action: actions wait for each
// other, so a count that takes long would hold back the button somebody just pressed.
export async function GET() {
  const headers = { "Cache-Control": "no-store" };
  try {
    return Response.json(await loadNavIndicators(), { headers });
  } catch {
    return Response.json({ error: "Could not count." }, { status: 500, headers });
  }
}
