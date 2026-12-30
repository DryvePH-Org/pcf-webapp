"use client";

import { usePathname } from "next/navigation";
import { useLayoutEffect } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { wasJustOpened } from "@/lib/going";
import { cn } from "@/lib/utils";

// The shape of a page before it arrives: the same frame as the real one, so nothing jumps when it fills in.

const Card = ({ className }: { className?: string }) => <Skeleton className={cn("rounded-[1.25rem] bg-foreground/[0.07]", className)} />;
const Word = ({ className }: { className?: string }) => <Skeleton className={cn("rounded-full bg-foreground/[0.09]", className)} />;

const Title = ({ button }: { button?: boolean }) => (
  <div className="flex flex-wrap items-end justify-between gap-3">
    <div className="space-y-2.5">
      <Word className="h-9 w-56" />
      <Word className="h-4 w-72 max-w-full" />
    </div>
    {button ? <Word className="h-13 w-40 max-sm:w-full" /> : null}
  </div>
);

export const RowsSkeleton = ({ rows = 6 }: { rows?: number }) => (
  <div className="space-y-2.5" aria-hidden>
    {Array.from({ length: rows }, (_, index) => (
      <div key={index} className="flex items-center gap-3 rounded-[1.125rem] bg-card p-3.5">
        <Word className="size-10 shrink-0" />
        <div className="min-w-0 flex-1 space-y-2">
          <Word className={cn("h-4", index % 2 ? "w-2/5" : "w-3/5")} />
          <Word className="h-3 w-1/3" />
        </div>
        <Word className="h-5 w-20 shrink-0" />
      </div>
    ))}
  </div>
);

type Shape = "home" | "paper" | "form" | "report" | "list";

export function shapeOf(path: string): Shape {
  if (path === "/dashboard") return "home";
  if (/\/(new|edit)$/.test(path)) return "form";
  if (/^\/(requests|vouchers|liquidations|replenishments)\/[0-9a-f-]{36}$/i.test(path)) return "paper";
  if (/^\/(accounting|replenishments\/summary)$/.test(path)) return "report";
  return "list";
}

export function PageSkeleton({ path }: { path?: string }) {
  const here = usePathname();
  const shape = shapeOf(path ?? here);
  // the page before it may have been scrolled down: without this the top of the new one is out of sight until it is complete
  useLayoutEffect(() => {
    if (!path && wasJustOpened(here)) window.scrollTo({ top: 0, behavior: "instant" });
  }, [path, here]);
  return (
    <div className="space-y-5" aria-hidden data-page-skeleton={shape}>
      {shape === "paper" || shape === "form" ? <Word className="h-4 w-32" /> : null}
      <Title button={shape === "home" || shape === "list"} />
      {shape === "home" ? (
        <div className="grid gap-4 lg:grid-cols-12">
          <Card className="h-52 lg:col-span-12" />
          <Card className="h-72 lg:col-span-7" />
          <Card className="h-72 lg:col-span-5" />
        </div>
      ) : null}
      {shape === "paper" ? (
        <>
          <Card className="h-20" />
          <Card className="h-40" />
          <div className="grid gap-4 lg:grid-cols-12">
            <Card className="h-64 lg:col-span-7" />
            <Card className="h-64 lg:col-span-5" />
          </div>
        </>
      ) : null}
      {shape === "form" ? (
        <div className="max-w-2xl space-y-4">
          <Card className="h-32" />
          <Card className="h-56" />
          <Card className="h-40" />
        </div>
      ) : null}
      {shape === "report" ? (
        <>
          <Word className="h-11 w-full" />
          <Card className="h-44" />
          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="h-64" />
            <Card className="h-64" />
          </div>
        </>
      ) : null}
      {shape === "list" ? <RowsSkeleton /> : null}
    </div>
  );
}
