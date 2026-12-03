import "server-only";

import { driveConfigured, uploadToDrive } from "@/lib/google-drive";
import { createAdminClient } from "@/lib/supabase/admin";

const BUCKET = "liquidation-receipts";
export const RECEIPT_ROOT = "Petty Cash Receipts";
const ROOT = RECEIPT_ROOT;
const MIME: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", pdf: "application/pdf", heic: "image/heic", heif: "image/heif" };

// "Petty Cash Receipts / <fund> / <year-month> / <voucher number>": one folder per liquidation, easy to share.
export function receiptDriveName(voucher: string, position: number | null, folderId: string, fileName: string) {
  const ext = (fileName.split(".").pop() ?? "jpg").toLowerCase();
  const entry = position ? `entry${position}` : folderId.slice(0, 8);
  return `${voucher}-${entry}-${fileName.replace(/\.[^.]+$/, "").slice(0, 8)}.${ext}`;
}

export type CopyResult = { files: number; uploaded: number; existed: number; failed: number };

export type ReceiptFile = { path: string; name: string; ext: string };
export type LiquidationReceipts = { voucher: string; fund: string; month: string; files: ReceiptFile[] };

// A filed liquidation's receipt pictures in storage, with the name each one gets in Drive (or in the ZIP).
export async function listReceiptFiles(liquidationId: string): Promise<LiquidationReceipts | null> {
  const admin = createAdminClient();
  const { data: liquidation } = await admin
    .from("liquidations")
    .select("id, pcv_number, fund_name, filing_date, status")
    .eq("id", liquidationId)
    .maybeSingle();
  if (!liquidation || liquidation.status === "draft") return null;
  // which entry each picture belongs to, for the file name
  const [lines, items] = await Promise.all([
    admin.from("liquidation_receipt_lines").select("id, position").eq("liquidation_id", liquidationId),
    admin.from("liquidation_items").select("id, position").eq("liquidation_id", liquidationId),
  ]);
  const position = new Map<string, number>([...(items.data ?? []), ...(lines.data ?? [])].map((row) => [row.id, row.position + 1]));
  const storage = admin.storage.from(BUCKET);
  const top = await storage.list(liquidationId, { limit: 200 });
  const files: ReceiptFile[] = [];
  for (const folder of (top.data ?? []).map((entry) => entry.name)) {
    const inside = await storage.list(`${liquidationId}/${folder}`, { limit: 200 });
    for (const file of inside.data ?? []) {
      if (!file.id) continue;
      files.push({
        path: `${liquidationId}/${folder}/${file.name}`,
        name: receiptDriveName(liquidation.pcv_number, position.get(folder) ?? null, folder, file.name),
        ext: (file.name.split(".").pop() ?? "").toLowerCase(),
      });
    }
  }
  return { voucher: liquidation.pcv_number, fund: liquidation.fund_name, month: liquidation.filing_date.slice(0, 7), files };
}

// Copies every receipt picture of one liquidation to Google Drive. A file already there (same name, same folder) is
// left alone, so running it again, or approving again, never makes a second copy.
export async function copyLiquidationReceipts(liquidationId: string): Promise<CopyResult> {
  const result: CopyResult = { files: 0, uploaded: 0, existed: 0, failed: 0 };
  if (!driveConfigured()) return result;
  const listing = await listReceiptFiles(liquidationId);
  if (!listing) return result;
  const storage = createAdminClient().storage.from(BUCKET);
  for (const file of listing.files) {
    result.files++;
    try {
      const download = await storage.download(file.path);
      if (download.error || !download.data) throw download.error ?? new Error("File not found");
      const uploaded = await uploadToDrive({
        root: ROOT,
        skipIfExists: true,
        folders: [listing.fund, listing.month, listing.voucher],
        fileName: file.name,
        mimeType: MIME[file.ext] ?? download.data.type ?? "application/octet-stream",
        bytes: await download.data.arrayBuffer(),
      });
      if (uploaded.existed) result.existed++;
      else result.uploaded++;
    } catch (error) {
      result.failed++;
      console.error("receipt copy to Drive failed", liquidationId, error instanceof Error ? error.message : error);
    }
  }
  return result;
}

// Every liquidation that has been filed (not a draft), oldest first: the ones to copy when backing up what exists.
export async function liquidationsToCopy(): Promise<string[]> {
  const { data } = await createAdminClient().from("liquidations").select("id").neq("status", "draft").order("created_at").limit(5000);
  return (data ?? []).map((row) => row.id);
}
