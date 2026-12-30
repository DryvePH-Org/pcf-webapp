"use client";

import { Bell, CircleCheck, ClipboardCheck, TriangleAlert } from "lucide-react";
import Link from "@/components/shared/link";
import { useRouter } from "next/navigation";

import { markNotificationsRead } from "@/actions/notifications";
import { Pill, rowClass } from "@/components/shared/glance";
import type { NotificationRecord } from "@/lib/workflow";
import { cn } from "@/lib/utils";

const LOOK = {
  action: { Icon: ClipboardCheck, color: "bg-wait-soft text-wait" },
  alert: { Icon: TriangleAlert, color: "bg-late-soft text-late" },
  success: { Icon: CircleCheck, color: "bg-good-soft text-good" },
  info: { Icon: Bell, color: "bg-brand-soft text-brand-text" },
};

/** One notification. Opening it marks it as read, as the bell does. */
export function NotificationLine({ item, time, fresh }: { item: Pick<NotificationRecord, "id" | "title" | "body" | "link_path" | "tone" | "read_at">; time: string; /** the word on one not read yet */ fresh: string }) {
  const router = useRouter();
  const { Icon, color } = LOOK[item.tone] ?? LOOK.info;
  return (
    <li>
      <Link
        href={item.link_path ?? "/notifications"}
        className={cn(rowClass, "items-start")}
        onClick={() => {
          // the page being opened does not wait for this
          if (!item.read_at) void markNotificationsRead([item.id]).then(() => (item.link_path ? undefined : router.refresh())).catch(() => undefined);
        }}
      >
        <span aria-hidden className={cn("grid size-9 shrink-0 place-items-center rounded-full", item.read_at ? "bg-muted text-muted-foreground" : color)}><Icon className="size-4.5" /></span>
        <span className="min-w-0 flex-1">
          <span className={cn("block text-[15px] leading-snug [overflow-wrap:anywhere]", item.read_at ? "text-muted-foreground" : "font-semibold")}>{item.title}</span>
          {item.body ? <span className="block text-[13px] leading-snug text-muted-foreground [overflow-wrap:anywhere]">{item.body}</span> : null}
          <span className="block text-[13px] leading-snug text-muted-foreground">{time}</span>
        </span>
        {item.read_at ? null : <Pill tone="wait">{fresh}</Pill>}
      </Link>
    </li>
  );
}
