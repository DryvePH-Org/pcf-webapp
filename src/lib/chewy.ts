import type { ChewyMood } from "@/components/chewy/chewy";
import type { Lang } from "@/lib/flow-text";
import type { Role } from "@/lib/permissions";
import { SPECIES_NOUN, type PetSpecies } from "@/lib/pet";

// What Chewy says: who it is, what is waiting for this person right now, and how it can help.
export type ChewyState = {
  // things only this person can move on (the same counts as the menu badges), and the page with the most of them
  waiting: number;
  waitingHref: string | null;
  // a requester whose cash is out and whose receipts are not in yet
  receiptsDue: boolean;
  // 9 pm to 7 am in Manila: Chewy naps when nothing waits
  night: boolean;
};

// "petty cat" is Chewy's joke; another animal is a petty cash pup, bunny or parrot
const assistant = (species: PetSpecies) => (species === "cat" ? "petty cat" : `petty cash ${SPECIES_NOUN[species]}`);
export const chewyHello = (lang: Lang, name = "Chewy", species: PetSpecies = "cat") =>
  lang === "en" ? `Hi! I'm ${name}, your ${assistant(species)} assistant.` : `Hi! Ako si ${name}, ang ${assistant(species)} assistant mo.`;

export const chewyAsk = (lang: Lang) => (lang === "en" ? "How can I help you?" : "Paano kita matutulungan?");

export function chewySays(state: ChewyState, lang: Lang): { mood: ChewyMood; text: string; link: { href: string; label: string } | null } {
  const en = lang === "en";
  if (state.receiptsDue) {
    return {
      mood: "alert",
      text: en ? "Your cash is out. Send your receipt photos when you can." : "Nasa iyo na ang pera. Ipadala ang litrato ng mga resibo kapag kaya mo na.",
      link: { href: "/advances?stage=out", label: en ? "Send receipts" : "Ipadala ang resibo" },
    };
  }
  if (state.waiting > 0) {
    const things = en ? (state.waiting === 1 ? "1 thing needs you." : `${state.waiting} things need you.`) : `${state.waiting} bagay ang naghihintay sa'yo.`;
    return { mood: "alert", text: things, link: state.waitingHref ? { href: state.waitingHref, label: en ? "Show me" : "Ipakita" } : null };
  }
  if (state.night) {
    return { mood: "sleepy", text: en ? "All quiet. I'm taking a nap. Zzz…" : "Tahimik na. Iidlip muna ako. Zzz…", link: null };
  }
  return { mood: "idle", text: en ? "Nothing needs you right now." : "Walang naghihintay sa'yo ngayon.", link: null };
}

// The shortcuts under "How can I help you?": the things this person does most, in their words.
export function chewyHelps(role: Role, lang: Lang): { href: string; label: string }[] {
  const en = lang === "en";
  const ask = { href: "/requests/new", label: en ? "Request cash" : "Mag-request ng cash" };
  const liquidate = { href: "/advances?stage=out", label: en ? "Liquidate my cash" : "Mag-liquidate" };
  switch (role) {
    case "custodian":
      return [{ href: "/advances?stage=asked", label: en ? "Requests to release" : "Mga request na ibibigay" }, { href: "/advances?stage=check", label: en ? "Liquidations to review" : "Mga liquidation na ire-review" }, { href: "/replenishments", label: en ? "Replenish my fund" : "I-replenish ang fund" }];
    case "approver":
      return [{ href: "/advances", label: en ? "Watch all funds" : "Bantayan ang mga fund" }, { href: "/approvals", label: en ? "Things to review" : "Mga susuriin" }];
    case "accounting":
      return [{ href: "/replenishments", label: en ? "Replenishments" : "Mga replenishment" }, { href: "/accounting", label: en ? "Check the sheets" : "Tingnan ang sheets" }];
    case "admin":
      return [{ href: "/advances", label: en ? "Watch all funds" : "Bantayan ang mga fund" }, { href: "/advances?stage=asked", label: en ? "All requests" : "Lahat ng request" }];
    default:
      return [ask, liquidate];
  }
}
