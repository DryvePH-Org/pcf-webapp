"use client";

import { toast } from "sonner";

import { Chewy } from "./chewy";

// Chewy, wherever it is walking, hops when this is sent.
export const CHEWY_HAPPY_EVENT = "chewy:happy";

// A success worth a little hop from Chewy: cash released, a liquidation submitted or approved, an approval done.
export function celebrate(message: string) {
  toast.success(message, {
    icon: <Chewy mood="happy" decorative className="-my-3 -ml-3 size-10" />,
    classNames: { icon: "!size-auto !mr-2" },
  });
  window.dispatchEvent(new Event(CHEWY_HAPPY_EVENT));
}
