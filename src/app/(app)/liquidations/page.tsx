import { redirect } from "next/navigation";

import { fromOldList } from "@/lib/advances";
import { requireUser } from "@/lib/auth";

// This list is now part of Cash advances. Links in old messages, emails and Telegram still arrive here.
export default async function OldLiquidationsList({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireUser("/liquidations");
  redirect(fromOldList("/liquidations", await searchParams));
}
