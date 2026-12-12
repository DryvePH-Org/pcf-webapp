import type { LucideIcon } from "lucide-react";

import { Chewy } from "@/components/chewy/chewy";
import { Card } from "@/components/ui/card";

// Nothing here yet: Chewy naps where the list would be. The page's own icon is kept for the reader.
export function EmptyState({
  icon: Icon,
  title,
  description,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
}) {
  return (
    <Card className="border border-dashed border-border bg-card/50 ring-0">
      <div className="flex flex-col items-center justify-center gap-3 px-6 py-12 text-center">
        <Chewy mood="sleepy" decorative hideWhenOff className="size-20" />
        <div className="space-y-1">
          <p className="flex items-center justify-center gap-1.5 text-sm font-medium">
            <Icon className="size-4 text-muted-foreground" aria-hidden />
            {title}
          </p>
          <p className="mx-auto max-w-sm text-sm text-pretty text-muted-foreground">
            {description}
          </p>
        </div>
      </div>
    </Card>
  );
}
