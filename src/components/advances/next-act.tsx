import { ReceiptText } from "lucide-react";
import Link from "@/components/shared/link";

import { OpenReceipts, type Paper } from "@/components/advances/advance-frame";
import { CreateLiquidationButton } from "@/components/liquidations/create-liquidation-button";
import { onHero } from "@/components/shared/glance";
import { Button } from "@/components/ui/button";
import type { Messages } from "@/i18n";
import { cn } from "@/lib/utils";
import type { AdvanceStory } from "@/lib/advances-data";

/** When the next step is on another paper of the same advance, the button that goes there. */
export function NextAct({ story, here, lastMode, w, keepGoing }: { story: AdvanceStory; here: Paper; lastMode: "quick" | "normal" | null; w: Messages["advances"]; keepGoing: string }) {
  const { advance: row, papers } = story;
  if (!row.mine) return null;
  if (row.where === "out" && (row.own || !row.flagged)) {
    if (papers.liquidation) return here === "liquidation" ? null : <OpenReceipts href={papers.liquidation} label={keepGoing} solid />;
    return row.own && row.voucherId ? <div><CreateLiquidationButton voucherId={row.voucherId} lastMode={lastMode} className={cn("max-sm:w-full", onHero)} /></div> : null;
  }
  if ((row.flagged || row.where === "ready") && papers.voucher && here !== "voucher")
    return (
      <div>
        <Button size="xl" className={cn("max-sm:w-full", onHero)} nativeButton={false} render={<Link href={papers.voucher} />}>
          <ReceiptText />
          {w.openVoucher}
        </Button>
      </div>
    );
  if ((row.where === "check" || row.where === "settle") && papers.liquidation && here !== "liquidation") return <OpenReceipts href={papers.liquidation} label={w.openReceipts} solid />;
  return null;
}
