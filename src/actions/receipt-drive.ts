"use server";

import { getAdminUser } from "@/lib/auth";
import { driveConfigured } from "@/lib/google-drive";
import { withinLimit } from "@/lib/rate-limit";
import { copyLiquidationReceipts, liquidationsToCopy } from "@/lib/receipt-drive";

export type CopyBatch =
  | { ok: true; next: number; total: number; uploaded: number; existed: number; failed: number; files: number }
  | { ok: false; error: string };

const PER_CALL = 4;

// An administrator copies the receipts that already exist to Google Drive, a few liquidations per call so the screen
// can show progress. Anything already in Drive is skipped, so it can be run again at any time.
export async function copyReceiptsBatch(from: number): Promise<CopyBatch> {
  const admin = await getAdminUser();
  if (!admin) return { ok: false, error: "Only administrators can copy receipts to Google Drive." };
  if (!driveConfigured()) return { ok: false, error: "Google Drive is not connected yet. Follow the setup steps on this page first." };
  if (!(await withinLimit(`receipt-drive:${admin.id}`, 120, 600))) return { ok: false, error: "Wait a few minutes before copying more." };
  const ids = await liquidationsToCopy();
  const start = Math.max(0, Math.floor(from));
  const total = { files: 0, uploaded: 0, existed: 0, failed: 0 };
  for (const id of ids.slice(start, start + PER_CALL)) {
    const result = await copyLiquidationReceipts(id);
    total.files += result.files;
    total.uploaded += result.uploaded;
    total.existed += result.existed;
    total.failed += result.failed;
  }
  return { ok: true, next: Math.min(start + PER_CALL, ids.length), total: ids.length, ...total };
}
