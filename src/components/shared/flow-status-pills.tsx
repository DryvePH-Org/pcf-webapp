"use client";

import { StatusPill, type Tone } from "@/components/shared/status-pill";
import { LIQUIDATION_LABELS } from "@/lib/liquidation";
import { requestStatusLabel } from "@/lib/request-status";
import { useMessages } from "@/i18n/client";

const REQUEST_TONES: Record<string, Tone> = {
  submitted: "waiting",
  awaiting_approver: "waiting",
  approved: "info",
  voucher_created: "success",
  rejected: "danger",
  cancelled: "neutral",
};

const LIQUIDATION_TONES: Record<string, Tone> = {
  draft: "neutral",
  submitted: "waiting",
  flagged: "danger",
  approved: "success",
};

export function RequestStatusPill({ status, className }: { status: string; className?: string }) {
  const words = useMessages().common.requestStatus as Record<string, string>;
  return (
    <StatusPill tone={REQUEST_TONES[status] ?? "neutral"} className={className}>
      {words[status] ?? requestStatusLabel(status)}
    </StatusPill>
  );
}

export function LiquidationStatusPill({ status, className }: { status: string; className?: string }) {
  const words = useMessages().common.liquidationStatus;
  return (
    <StatusPill tone={LIQUIDATION_TONES[status] ?? "neutral"} className={className}>
      {words[status] ?? LIQUIDATION_LABELS[status] ?? status}
    </StatusPill>
  );
}
