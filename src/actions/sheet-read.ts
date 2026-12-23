"use server";

import { revalidatePath } from "next/cache";

import { actionError, type ActionResult } from "@/lib/action-result";
import { getSheetReaderUser } from "@/lib/auth";
import { isGrokbotBook } from "@/lib/grokbot/targets";
import { withinLimit } from "@/lib/rate-limit";
import { refreshWorkbook } from "@/lib/sheets/refresh";

// An administrator or accounting asks Grokbot to read the sheet now, for example after a hand correction in the sheet.
// The read is also done by itself after every approved liquidation; this is for the times in between.
export async function readSheetNow(book: string): Promise<ActionResult> {
  const admin = await getSheetReaderUser();
  if (!admin) return actionError("Only administrators and accounting can ask for a read.");
  if (!isGrokbotBook(book)) return actionError("This workbook is not read by Grokbot.");
  if (!(await withinLimit(`sheet:read:${admin.id}`, 6, 60))) return actionError("Wait a minute before asking again.");
  try {
    await refreshWorkbook(book);
  } catch (error) {
    return actionError(error instanceof Error ? error.message : "Could not ask Grokbot to read the sheet.");
  }
  revalidatePath("/accounting");
  revalidatePath("/replenishments/summary");
  return { ok: true };
}
