import { redirect } from "next/navigation";

import { fromOldList } from "@/lib/advances";
import { requireUser } from "@/lib/auth";

// This list is now part of Cash advances. Links in old messages, emails and Telegram still arrive here.
export default async function OldSettlementsList({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireUser("/settlements");
  redirect(fromOldList("/settlements", await searchParams));
}
