import "server-only";

import { driveConfigured, uploadToDrive } from "@/lib/google-drive";
import { createAdminClient } from "@/lib/supabase/admin";

const BUCKET = "liquidation-receipts";
const ROOT = "Petty Cash Receipts";
const MIME: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", pdf: "application/pdf", heic: "image/heic", heif: "image/heif" };

// "Petty Cash Receipts / <fund> / <year-month> / <voucher number>": one folder per liquidation, easy to share.
export function receiptDriveName(voucher: string, position: number | null, folderId: string, fileName: string) {
  const ext = (fileName.split(".").pop() ?? "jpg").toLowerCase();
  const entry = position ? `entry${position}` : folderId.slice(0, 8);
  return `${voucher}-${entry}-${fileName.replace(/\.[^.]+$/, "").slice(0, 8)}.${ext}`;
}

export type CopyResult = { files: number; uploaded: number; existed: number; failed: number };

// Copies every receipt picture of one liquidation to Google Drive. A file already there (same name, same folder) is
// left alone, so running it again, or approving again, never makes a second copy.
export async function copyLiquidationReceipts(liquidationId: string): Promise<CopyResult> {
  const result: CopyResult = { files: 0, uploaded: 0, existed: 0, failed: 0 };
  if (!driveConfigured()) return result;
  const admin = createAdminClient();
  const { data: liquidation } = await admin
    .from("liquidations")
    .select("id, pcv_number, fund_name, filing_date, status")
    .eq("id", liquidationId)
    .maybeSingle();
  if (!liquidation || liquidation.status === "draft") return result;

  // which entry each picture belongs to, for the file name
  const [lines, items] = await Promise.all([
    admin.from("liquidation_receipt_lines").select("id, position").eq("liquidation_id", liquidationId),
    admin.from("liquidation_items").select("id, position").eq("liquidation_id", liquidationId),
  ]);
  const position = new Map<string, number>([...(items.data ?? []), ...(lines.data ?? [])].map((row) => [row.id, row.position + 1]));

  const storage = admin.storage.from(BUCKET);
  const top = await storage.list(liquidationId, { limit: 200 });
  const folders = (top.data ?? []).map((entry) => entry.name);
  for (const folder of folders) {
    const files = await storage.list(`${liquidationId}/${folder}`, { limit: 200 });
    for (const file of files.data ?? []) {
      if (!file.id) continue;
      result.files++;
      try {
        const download = await storage.download(`${liquidationId}/${folder}/${file.name}`);
        if (download.error || !download.data) throw download.error ?? new Error("File not found");
        const ext = (file.name.split(".").pop() ?? "").toLowerCase();
        const uploaded = await uploadToDrive({
          root: ROOT,
          skipIfExists: true,
          folders: [liquidation.fund_name, liquidation.filing_date.slice(0, 7), liquidation.pcv_number],
          fileName: receiptDriveName(liquidation.pcv_number, position.get(folder) ?? null, folder, file.name),
          mimeType: MIME[ext] ?? download.data.type ?? "application/octet-stream",
          bytes: await download.data.arrayBuffer(),
        });
        if (uploaded.existed) result.existed++;
        else result.uploaded++;
      } catch (error) {
        result.failed++;
        console.error("receipt copy to Drive failed", liquidationId, error instanceof Error ? error.message : error);
      }
    }
  }
  return result;
}

// Every liquidation that has been filed (not a draft), oldest first: the ones to copy when backing up what exists.
export async function liquidationsToCopy(): Promise<string[]> {
  const { data } = await createAdminClient().from("liquidations").select("id").neq("status", "draft").order("created_at").limit(5000);
  return (data ?? []).map((row) => row.id);
}
