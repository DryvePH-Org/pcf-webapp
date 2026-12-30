import {
  CircleAlert,
  CircleCheck,
  Info,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";

import { cn } from "@/lib/utils";

export type CalloutTone = "info" | "warning" | "danger" | "success" | "neutral";

const TONES: Record<CalloutTone, { box: string; icon: string; Icon: LucideIcon }> = {
  info: { box: "border-sky-300 bg-sky-50 dark:border-sky-800 dark:bg-sky-950/40", icon: "text-sky-700 dark:text-sky-300", Icon: Info },
  warning: { box: "border-amber-300 bg-amber-50 dark:border-wait/35 dark:bg-wait-soft", icon: "text-amber-700 dark:text-wait", Icon: TriangleAlert },
  danger: { box: "border-red-300 bg-red-50 dark:border-late/35 dark:bg-late-soft", icon: "text-red-700 dark:text-late", Icon: CircleAlert },
  success: { box: "border-emerald-300 bg-emerald-50 dark:border-good/35 dark:bg-good-soft", icon: "text-emerald-700 dark:text-good", Icon: CircleCheck },
  neutral: { box: "border-border bg-muted/50", icon: "text-muted-foreground", Icon: Info },
};

// A message that has to be seen: what happened or what to do next, up front.
export function Callout({
  tone = "info",
  title,
  children,
  icon,
  className,
}: {
  tone?: CalloutTone;
  title: string;
  children?: React.ReactNode;
  icon?: LucideIcon;
  className?: string;
}) {
  const { box, icon: iconClass, Icon: DefaultIcon } = TONES[tone];
  const Icon = icon ?? DefaultIcon;
  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      className={cn("flex gap-3 rounded-xl border-l-4 border p-4 print:hidden", box, className)}
    >
      <Icon className={cn("mt-0.5 size-5 shrink-0", iconClass)} aria-hidden />
      <div className="min-w-0 space-y-1">
        <p className="text-sm leading-snug font-semibold">{title}</p>
        {children ? (
          <div className="text-sm leading-relaxed text-foreground/80">{children}</div>
        ) : null}
      </div>
    </div>
  );
}
