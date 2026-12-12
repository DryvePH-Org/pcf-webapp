"use client";

import dynamic from "next/dynamic";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

import { DEFAULT_PET, type PetSettings } from "@/lib/pet";

// The settings panel, loaded the first time someone opens it.
const PetSettingsDialog = dynamic(() => import("./pet-settings").then((m) => m.PetSettingsDialog), { ssr: false });

type PetContextValue = { pet: PetSettings; setPet: (pet: PetSettings) => void; openSettings: () => void };

// The signed-in person's pet, from their profile, for every picture of it in the app. The settings panel changes it
// here at once, so the pet changes while the person is still choosing. The panel lives here, not in the pet, so it
// stays open when the pet is switched off.
const PetContext = createContext<PetContextValue>({ pet: DEFAULT_PET, setPet: () => undefined, openSettings: () => undefined });

// The same, for code outside the page (the toast that hops on a success): kept in step on the device only.
let current: PetSettings = DEFAULT_PET;
export const currentPet = () => current;

export function PetProvider({ initial, children }: { initial: PetSettings; children: ReactNode }) {
  const [pet, setPet] = useState(initial);
  const [open, setOpen] = useState(false);
  // each opening is a new panel, starting from the pet as it is then
  const [opening, setOpening] = useState(0);
  useEffect(() => {
    current = pet;
  }, [pet]);
  const value = useMemo(() => ({ pet, setPet, openSettings: () => { setOpening((n) => n + 1); setOpen(true); } }), [pet]);
  return (
    <PetContext.Provider value={value}>
      {children}
      {opening ? <PetSettingsDialog key={opening} open={open} onOpenChange={setOpen} /> : null}
    </PetContext.Provider>
  );
}

export const usePet = () => useContext(PetContext);
