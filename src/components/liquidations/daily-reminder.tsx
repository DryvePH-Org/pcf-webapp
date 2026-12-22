"use client";

import { useEffect } from "react";
import { toast } from "sonner";
import { useMessages } from "@/i18n/client";

export function DailyLiquidationReminder({ userId, date }: { userId: string; date: string }) {
  const m = useMessages().liquidation.notice;
  useEffect(() => {
    const key = `pcf-liquidation-reminder:${userId}`;
    try {
      if (localStorage.getItem(key) === date) return;
      localStorage.setItem(key, date);
    } catch {
      // The persistent reminder card remains available when browser storage is blocked.
    }
    toast.warning(m.reminderTitle, {
      description: m.reminderBody,
    });
  }, [userId, date, m]);
  return null;
}
