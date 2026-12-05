import type { PisoMood } from "@/components/piso/piso";
import type { Lang } from "@/lib/flow-text";

// What Piso says on the dashboard, from what is waiting for this person right now.
export type PisoState = {
  // things only this person can move on (the same counts as the menu badges), and the page with the most of them
  waiting: number;
  waitingHref: string | null;
  // a requester whose cash is out and whose receipts are not in yet
  receiptsDue: boolean;
  // 9 pm to 7 am in Manila: Piso naps when nothing waits
  night: boolean;
};

export function pisoSays(state: PisoState, lang: Lang): { mood: PisoMood; text: string; link: { href: string; label: string } | null } {
  const en = lang === "en";
  if (state.receiptsDue) {
    return {
      mood: "alert",
      text: en ? "Your cash is out. Send your receipt photos when you can." : "Nasa iyo na ang pera. Ipadala ang litrato ng mga resibo kapag kaya mo na.",
      link: { href: "/liquidations", label: en ? "Send receipts" : "Ipadala ang resibo" },
    };
  }
  if (state.waiting > 0) {
    const things = en ? (state.waiting === 1 ? "1 thing needs you." : `${state.waiting} things need you.`) : `${state.waiting} bagay ang naghihintay sa'yo.`;
    return { mood: "alert", text: things, link: state.waitingHref ? { href: state.waitingHref, label: en ? "Show me" : "Ipakita" } : null };
  }
  if (state.night) {
    return { mood: "sleepy", text: en ? "All quiet. I'm taking a nap. Zzz…" : "Tahimik na. Iidlip muna ako. Zzz…", link: null };
  }
  return { mood: "idle", text: en ? "Hi, I'm Piso! Nothing needs you right now." : "Hi, ako si Piso! Walang naghihintay sa'yo ngayon.", link: null };
}
