import { getAdminUser } from "@/lib/auth";
import { todayInAppTz } from "@/lib/dates";
import { receiptsZip } from "@/lib/receipt-zip";

export const dynamic = "force-dynamic";

// Administrators only: every receipt picture in one ZIP, ready to drop into Google Drive.
export async function GET() {
  if (!(await getAdminUser())) return new Response("Administrators only.", { status: 403 });
  const { zip, files } = await receiptsZip();
  if (files === 0) return new Response("There are no receipt pictures to download yet.", { status: 404 });
  return new Response(new Uint8Array(zip), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="petty-cash-receipts-${todayInAppTz()}.zip"`,
      "Cache-Control": "no-store",
    },
  });
}
