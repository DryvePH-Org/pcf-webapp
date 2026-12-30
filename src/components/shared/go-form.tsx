"use client";

import { usePathname } from "next/navigation";
import type { ComponentProps } from "react";

import { useGo } from "@/lib/going";

/** A search form (method GET) that opens its answer inside the app, with a skeleton, and not by loading everything again. */
export function GoForm({ action, onSubmit, ...props }: Omit<ComponentProps<"form">, "action" | "method"> & { action?: string }) {
  const go = useGo();
  const here = usePathname();
  return (
    <form
      method="get"
      action={action}
      {...props}
      onSubmit={(event) => {
        onSubmit?.(event);
        if (event.defaultPrevented) return;
        event.preventDefault();
        const asked = new URLSearchParams([...new FormData(event.currentTarget)].map(([key, value]) => [key, String(value)]));
        go(`${action ?? here}?${asked}`, { scroll: false });
      }}
    />
  );
}
