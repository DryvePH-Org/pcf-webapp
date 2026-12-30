"use client";

import type { ReactNode } from "react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

export function ResponsiveDialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  className,
  mustAnswer = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: ReactNode;
  children: ReactNode;
  className?: string;
  // no close button, and tapping outside or Escape does nothing: the person has to pick
  mustAnswer?: boolean;
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!mustAnswer) onOpenChange(next); }} disablePointerDismissal={mustAnswer}>
      <DialogContent
        showCloseButton={!mustAnswer}
        className={cn(
          "max-h-[85dvh] overflow-y-auto overscroll-contain pb-[calc(1rem+env(safe-area-inset-bottom))] sm:max-w-lg",
          "max-sm:top-auto max-sm:bottom-0 max-sm:left-0 max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-b-none max-sm:rounded-t-2xl",
          className,
        )}
      >
        <DialogHeader>
          <DialogTitle className={cn("leading-snug", !mustAnswer && "pr-8")}>{title}</DialogTitle>
          {description ? (
            <DialogDescription>{description}</DialogDescription>
          ) : null}
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}
