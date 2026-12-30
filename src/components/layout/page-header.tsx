import type { ReactNode } from "react";

// The title is a short statement with a full stop in the accent color; under it, one line saying what this person does here.
export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 print:flex-nowrap print:items-end">
      <div className="min-w-0 flex-[1_1_18rem] space-y-1 print:flex-initial">
        <h1 className="font-heading text-[28px] leading-[1.15] font-bold tracking-[-0.03em] text-balance [overflow-wrap:anywhere] sm:text-[34px] print:text-2xl print:leading-8 print:font-semibold print:tracking-tight">
          {title}
          {/* not after a reference number: there it reads as part of the number */}
          {/[.?!]$|\d/.test(title) ? null : <span aria-hidden className="text-brand print:hidden">.</span>}
        </h1>
        {description ? (
          <p className="max-w-2xl text-[15px] leading-snug text-muted-foreground print:text-sm print:leading-5">
            {description}
          </p>
        ) : null}
      </div>
      {actions ? (
        <div className="flex flex-wrap items-center gap-2 max-sm:w-full sm:justify-end print:shrink-0">{actions}</div>
      ) : null}
    </div>
  );
}
