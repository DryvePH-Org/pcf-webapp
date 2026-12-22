import { Badge } from "@/components/ui/badge";
import { formatDateTime } from "@/lib/dates";
import { getMessages } from "@/i18n/server";

function deadline(releasedAt: string) {
  const time = new Date(releasedAt).getTime() + 48 * 60 * 60 * 1000;
  return { value: new Date(time).toISOString(), overdue: time <= Date.now() };
}
export async function LiquidationDeadline({
  releasedAt,
  status,
}: {
  releasedAt: string | null;
  status?: string;
}) {
  if (!releasedAt || status === "approved") return null;
  const m = (await getMessages()).liquidation.deadline;
  const due = deadline(releasedAt);
  const submitted = status === "submitted";
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <Badge
        variant={
          submitted ? "secondary" : due.overdue ? "destructive" : "outline"
        }
      >
        {submitted
          ? m.submitted
          : due.overdue
            ? m.overdue
            : m.due}
      </Badge>
      <span className="text-muted-foreground">
        {m.dueAt(formatDateTime(due.value))}
      </span>
    </div>
  );
}
