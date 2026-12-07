"use client";

import { toast } from "sonner";

import { Piso } from "./piso";

// Piso, wherever it is walking, hops when this is sent.
export const PISO_HAPPY_EVENT = "piso:happy";

// A success worth a little hop from Piso: cash released, a liquidation submitted or approved, an approval done.
export function celebrate(message: string) {
  toast.success(message, {
    icon: <Piso mood="happy" decorative className="-my-3 -ml-3 size-10" />,
    classNames: { icon: "!size-auto !mr-2" },
  });
  window.dispatchEvent(new Event(PISO_HAPPY_EVENT));
}
