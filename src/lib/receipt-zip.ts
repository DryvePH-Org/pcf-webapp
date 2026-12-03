import "server-only";

import { listReceiptFiles, liquidationsToCopy, RECEIPT_ROOT } from "@/lib/receipt-drive";
import { createAdminClient } from "@/lib/supabase/admin";
import { buildZip, type ZipEntry } from "@/lib/zip";

const safe = (name: string) => name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "-").replace(/\s+/g, " ").trim().slice(0, 80) || "untitled";

// Runs `work` over the items a few at a time.
async function pool<T>(items: T[], size: number, work: (item: T) => Promise<void>) {
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (next < items.length) await work(items[next++]);
    }),
  );
}

// Every receipt picture of every filed liquidation, in one ZIP: Petty Cash Receipts / fund / year-month / voucher.
export async function receiptsZip(): Promise<{ zip: Buffer; files: number; failed: number }> {
  const ids = await liquidationsToCopy();
  const listings: NonNullable<Awaited<ReturnType<typeof listReceiptFiles>>>[] = [];
  await pool(ids, 6, async (id) => {
    const listing = await listReceiptFiles(id);
    if (listing?.files.length) listings.push(listing);
  });
  listings.sort((a, b) => `${a.fund}/${a.month}/${a.voucher}`.localeCompare(`${b.fund}/${b.month}/${b.voucher}`));

  const storage = createAdminClient().storage.from("liquidation-receipts");
  const jobs = listings.flatMap((listing) => listing.files.map((file) => ({ listing, file })));
  const entries = new Map<string, ZipEntry>();
  let failed = 0;
  await pool(jobs, 6, async ({ listing, file }) => {
    const download = await storage.download(file.path);
    if (download.error || !download.data) {
      failed++;
      return;
    }
    const name = `${RECEIPT_ROOT}/${safe(listing.fund)}/${listing.month}/${safe(listing.voucher)}/${safe(file.name)}`;
    entries.set(name, { name, data: new Uint8Array(await download.data.arrayBuffer()) });
  });
  const ordered = [...entries.values()].sort((a, b) => a.name.localeCompare(b.name));
  return { zip: buildZip(ordered), files: ordered.length, failed };
}
