"use client";

import { toast } from "sonner";

import { Chewy } from "./chewy";
import { currentChristmas, currentPet } from "./pet-context";

// The pet, wherever it is walking, hops when this is sent.
export const CHEWY_HAPPY_EVENT = "chewy:happy";

// A success worth a little hop from the pet: cash released, a liquidation submitted or approved, an approval done.
// Someone who turned their pet off gets the plain message.
export function celebrate(message: string) {
  const pet = currentPet();
  if (!pet.enabled) {
    toast.success(message);
    return;
  }
  toast.success(message, {
    icon: <Chewy mood="happy" pet={pet} christmas={currentChristmas()} decorative className="-my-3 -ml-3 size-10" />,
    classNames: { icon: "!size-auto !mr-2" },
  });
  window.dispatchEvent(new Event(CHEWY_HAPPY_EVENT));
}
