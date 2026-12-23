import type { ChewyMood } from "@/components/chewy/chewy";
import type { Lang } from "@/lib/flow-text";
import type { Role } from "@/lib/permissions";
import type { PetSpecies } from "@/lib/pet";
import { isChristmas } from "@/lib/season";

// What Chewy says on its own, now and then, in a little bubble: chatter, not instructions (what needs doing is in the
// menu a tap opens). A line can come with something to do (a wave, a wink). This file is loaded only when Chewy first
// speaks, so it adds nothing to the first load of a page.
export type Quip = { en: string; tl: string; mood?: ChewyMood };

export type QuipMoment = {
  now: Date;
  role: Role;
  // things only this person can move on (the menu badges)
  waiting: number;
  night: boolean;
  // Chewy was just petted
  petted?: boolean;
  // something was just finished in the app (cash released, a liquidation filed)
  cheered?: boolean;
  // just back on its floor after being carried about
  landed?: boolean;
  // the kind of pet its owner chose (a cat unless they changed it)
  species?: PetSpecies;
};

const CHEERS: Quip[] = [
  { en: "Yay! Nice one.", tl: "Yey! Ang galing.", mood: "happy" },
  { en: "Done! High five.", tl: "Tapos! Apir.", mood: "happy" },
  { en: "That's how it's done.", tl: "Ganyan dapat.", mood: "dance" },
  { en: "One less thing to do!", tl: "Bawas na ang gagawin!", mood: "happy" },
];

const ANY: Quip[] = [
  { en: "Hi there!", tl: "Uy, hello!", mood: "wave" },
  { en: "Meow.", tl: "Meow." },
  { en: "Just checking on you.", tl: "Sinisilip lang kita.", mood: "look" },
  { en: "Every peso has a receipt. That's the dream.", tl: "Bawat piso, may resibo. Pangarap ko 'yan.", mood: "think" },
  { en: "I counted the coins. All here!", tl: "Binilang ko ang barya. Kumpleto!", mood: "play" },
  { en: "Is that a box? I'm getting in.", tl: "Kahon ba 'yan? Papasok ako.", mood: "box" },
  { en: "A butterfly! Hold on…", tl: "May paruparo! Sandali lang…", mood: "butterfly" },
  { en: "Achoo! Dusty receipts.", tl: "Achoo! Maalikabok ang resibo.", mood: "sneeze" },
  { en: "Petty cash, not petty cats.", tl: "Petty cash, hindi petty cat.", mood: "wink" },
  { en: "Nine lives, one fund.", tl: "Siyam ang buhay ko, isa lang ang fund.", mood: "wink" },
  { en: "Paws off the cash box. Mine.", tl: "Bawal hawakan ang cash box. Akin 'yan.", mood: "wink" },
  { en: "I'd liquidate too, if I had pockets.", tl: "Magli-liquidate din ako kung may bulsa lang ako.", mood: "think" },
  { en: "Purr-fectly balanced.", tl: "Purr-fectly balanse.", mood: "happy" },
  { en: "Have you had water today?", tl: "Uminom ka na ba ng tubig?", mood: "look" },
  { en: "Stretch break? I just had one.", tl: "Stretch muna? Ako, kakatapos lang.", mood: "yawn" },
  { en: "Tap me if you need me.", tl: "I-tap mo ako kung kailangan mo ako.", mood: "wave" },
  { en: "Pet me. I don't bite. Much.", tl: "Hawakan mo ako. Hindi ako nangangagat. Masyado.", mood: "wink" },
  { en: "Doing my rounds.", tl: "Nag-iikot lang ako.", mood: "walk" },
  { en: "Is it snack time yet?", tl: "Merienda na ba?", mood: "think" },
  { en: "I like it here.", tl: "Gusto ko dito.", mood: "love" },
  { en: "Shiny coin! Mine now.", tl: "Makintab na barya! Akin na 'to.", mood: "play" },
  { en: "La la la ♪", tl: "La la la ♪", mood: "dance" },
  { en: "Thinking about fish.", tl: "Iniisip ko ang isda.", mood: "think" },
  { en: "You're doing great.", tl: "Ang galing mo.", mood: "love" },
  { en: "Small receipts matter too.", tl: "Mahalaga rin ang maliliit na resibo.", mood: "think" },
  { en: "If it fits, I sits.", tl: "Kung kasya, upo.", mood: "box" },
  { en: "No receipt? Write why. I won't tell.", tl: "Walang resibo? Isulat kung bakit. Atin-atin lang.", mood: "wink" },
  { en: "*licks paw thoughtfully*", tl: "*dinidilaan ang paa, nag-iisip*", mood: "groom" },
  { en: "Who moved my coin?", tl: "Sino'ng gumalaw ng barya ko?", mood: "look" },
  { en: "I'm a cat of numbers.", tl: "Pusa ako ng numero.", mood: "think" },
];

// The Christmas party (1 December to 6 January). The box is a gift, the butterfly a snowflake and the coin a bauble then,
// so the lines about those wait until January.
const CHRISTMAS: Quip[] = [
  { en: "Merry Christmas!", tl: "Maligayang Pasko!", mood: "wave" },
  { en: "Do you like my outfit?", tl: "Bagay ba sa'kin ang suot ko?", mood: "happy" },
  { en: "Is it noche buena yet?", tl: "Noche buena na ba?", mood: "think" },
  { en: "A present! I'm getting in.", tl: "May regalo! Papasok ako.", mood: "box" },
  { en: "A snowflake! Hold on…", tl: "May snowflake! Sandali lang…", mood: "butterfly" },
  { en: "Shiny! Is this for the tree?", tl: "Makintab! Para ba 'to sa Christmas tree?", mood: "play" },
  { en: "Gingerbread. Don't tell anyone.", tl: "Gingerbread. Atin-atin lang.", mood: "snack" },
  { en: "Aguinaldo? Keep the receipt!", tl: "Aguinaldo? Itago ang resibo!", mood: "wink" },
  { en: "Jingle all the way ♪", tl: "Sa may bahay ang aming bati ♪", mood: "dance" },
  { en: "Pick me up! I know a ride home.", tl: "Buhatin mo ako! May sundo ako pauwi.", mood: "wave" },
];
const NOT_AT_CHRISTMAS = new Set(["Is that a box? I'm getting in.", "A butterfly! Hold on…", "Shiny coin! Mine now.", "I counted the coins. All here!", "If it fits, I sits."]);

// While someone carries it, and once it is home again.
export const HELD: Quip[] = [
  { en: "Whoa! Where are we going?", tl: "Hala! Saan tayo pupunta?" },
  { en: "I can see everything from here!", tl: "Kita ko ang lahat mula rito!" },
  { en: "Careful! I'm precious cargo.", tl: "Dahan-dahan! Mahalaga ako." },
  { en: "Wheee!", tl: "Wiii!" },
];
const LANDED: Quip[] = [
  { en: "Again! Again!", tl: "Isa pa! Isa pa!" },
  { en: "Best ride ever.", tl: "Ang saya ng sakay ko." },
  { en: "Home again. Back to work.", tl: "Nakauwi na. Balik trabaho." },
  { en: "Can I liquidate that trip?", tl: "Puwede bang i-liquidate ang biyahe?" },
];
const LANDED_CHRISTMAS: Quip[] = [
  { en: "Merry Christmas! Again!", tl: "Maligayang Pasko! Isa pa!" },
  { en: "Home in time for noche buena.", tl: "Umabot ako sa noche buena." },
];

const TIPS: Quip[] = [
  { en: "Tip: snap receipts right away. Ink fades.", tl: "Tip: kunan agad ang resibo. Kumukupas ang tinta.", mood: "think" },
  { en: "Tip: liquidation is due 48 hours after cash.", tl: "Tip: 48 oras ang liquidation mula nang makuha ang pera.", mood: "think" },
  { en: "Tip: you can send receipts on Telegram too.", tl: "Tip: puwede ring ipadala ang resibo sa Telegram.", mood: "think" },
  { en: "Tip: tap me, then \"How it works\".", tl: "Tip: i-tap ako, tapos \"Paano ito gumagana\".", mood: "wave" },
  { en: "Tip: the bell shows what's new for you.", tl: "Tip: nasa kampana ang bago para sa'yo.", mood: "think" },
];

const BY_ROLE: Partial<Record<Role, Quip[]>> = {
  requester: [
    { en: "Got your cash? Keep the receipts!", tl: "Nakuha mo na ang pera? Itago ang resibo!", mood: "alert" },
    { en: "Need a budget? I know the way.", tl: "Kailangan ng budget? Alam ko ang daan.", mood: "wave" },
  ],
  custodian: [
    { en: "The fund is in good paws.", tl: "Nasa mabuting paa ang fund.", mood: "happy" },
    { en: "Counting cash is my cardio.", tl: "Ang pagbilang ng pera ang cardio ko.", mood: "play" },
  ],
  approver: [{ en: "Big decisions. I'll be quiet.", tl: "Malalaking desisyon. Tahimik muna ako.", mood: "look" }],
  accounting: [{ en: "Debits on the left, cats on the right.", tl: "Debit sa kaliwa, pusa sa kanan.", mood: "wink" }],
  admin: [{ en: "Everyone's here. I checked.", tl: "Nandito ang lahat. Tiningnan ko.", mood: "look" }],
};

const WAITING: Quip[] = [
  { en: "Psst. Something's waiting for you.", tl: "Psst. May naghihintay sa'yo.", mood: "alert" },
  { en: "A little something needs you. Tap me.", tl: "May kailangan sa'yo. I-tap mo ako.", mood: "alert" },
];

const NIGHT: Quip[] = [
  { en: "Zzz… one more receipt…", tl: "Zzz… isa pang resibo…", mood: "sleepy" },
  { en: "Zzz… fish… so many fish…", tl: "Zzz… isda… ang daming isda…", mood: "sleepy" },
  { en: "*snores softly*", tl: "*mahinang hilik*", mood: "sleepy" },
  { en: "Still up? Rest soon.", tl: "Gising ka pa? Magpahinga ka na.", mood: "yawn" },
];

const PETTED: Quip[] = [
  { en: "Prrrr…", tl: "Prrrr…", mood: "purr" },
  { en: "More, please.", tl: "Isa pa, please.", mood: "purr" },
  { en: "Right behind the ears. Yes.", tl: "Diyan sa likod ng tenga. Oo.", mood: "purr" },
  { en: "You found the spot!", tl: "Nahanap mo ang tamang puwesto!", mood: "purr" },
  { en: "I'm a happy cat.", tl: "Masayang pusa ako.", mood: "love" },
  { en: "Okay, okay, that's enough. Maybe.", tl: "Sige na, tama na. Siguro.", mood: "wink" },
];

function byTime(now: Date): Quip[] {
  // Manila time, as everywhere else in the app (UTC+8, no daylight saving)
  const manila = new Date(now.getTime() + 8 * 3600_000);
  const hour = manila.getUTCHours();
  const day = manila.getUTCDate();
  const weekday = manila.getUTCDay();
  const lastDay = new Date(Date.UTC(manila.getUTCFullYear(), manila.getUTCMonth() + 1, 0)).getUTCDate();
  const out: Quip[] = [];
  if (hour >= 6 && hour < 10) out.push({ en: "Good morning!", tl: "Magandang umaga!", mood: "wave" }, { en: "Coffee first. Then cash.", tl: "Kape muna. Saka pera.", mood: "yawn" });
  if (hour >= 11 && hour < 13) out.push({ en: "Lunch time? Keep the receipt!", tl: "Tanghalian na? Itago ang resibo!", mood: "wink" }, { en: "I smell lunch.", tl: "Amoy tanghalian.", mood: "look" });
  if (hour >= 14 && hour < 16) out.push({ en: "Afternoon slump. Same.", tl: "Antok ng hapon. Ako rin.", mood: "yawn" });
  if (hour >= 17 && hour < 21) out.push({ en: "Almost home time.", tl: "Malapit na ang uwian.", mood: "happy" }, { en: "Good evening!", tl: "Magandang gabi!", mood: "wave" });
  if (weekday === 5) out.push({ en: "It's Friday! ♪", tl: "Biyernes na! ♪", mood: "dance" });
  if (weekday === 1) out.push({ en: "Monday. We got this.", tl: "Lunes. Kaya natin 'to.", mood: "look" });
  if (day === 15 || day === lastDay) out.push({ en: "Payday! ♪", tl: "Sweldo na! ♪", mood: "dance" });
  return out;
}

// Lines only a cat says; a dog, a bunny or a parrot says its own instead.
const CAT_ONLY = new Set([
  "Meow.", "Petty cash, not petty cats.", "Nine lives, one fund.", "Purr-fectly balanced.", "Thinking about fish.",
  "*licks paw thoughtfully*", "I'm a cat of numbers.", "Debits on the left, cats on the right.", "Zzz… fish… so many fish…",
  "Prrrr…", "I'm a happy cat.",
]);

const OWN: Record<Exclude<PetSpecies, "cat">, { any: Quip[]; petted: Quip[] }> = {
  dog: {
    any: [
      { en: "Woof!", tl: "Aw aw!", mood: "wave" },
      { en: "Who's a good fund? You are!", tl: "Sino ang mabait na fund? Ikaw!", mood: "happy" },
      { en: "I fetched the receipts. Mostly.", tl: "Kinuha ko ang mga resibo. Halos lahat.", mood: "wink" },
      { en: "Thinking about treats.", tl: "Iniisip ko ang treats.", mood: "think" },
    ],
    petted: [{ en: "Tail wags intensify.", tl: "Ang lakas ng kawag ng buntot ko.", mood: "purr" }, { en: "Good human!", tl: "Mabait na tao!", mood: "love" }],
  },
  bunny: {
    any: [
      { en: "*twitches nose*", tl: "*kumikibot ang ilong*", mood: "look" },
      { en: "Hop, hop, audit.", tl: "Talon, talon, audit.", mood: "jump" },
      { en: "Thinking about carrots.", tl: "Iniisip ko ang carrots.", mood: "think" },
    ],
    petted: [{ en: "*happy bunny flop*", tl: "*masayang higa ng kuneho*", mood: "love" }, { en: "So soft. Like me.", tl: "Ang lambot. Tulad ko.", mood: "purr" }],
  },
  parrot: {
    any: [
      { en: "Squawk! Receipts! Receipts!", tl: "Squawk! Resibo! Resibo!", mood: "alert" },
      { en: "Polly wants a voucher.", tl: "Gusto ni Polly ng voucher.", mood: "wink" },
      { en: "I repeat: keep the receipt.", tl: "Uulitin ko: itago ang resibo.", mood: "think" },
    ],
    petted: [{ en: "*fluffs feathers*", tl: "*pinapalobo ang balahibo*", mood: "purr" }, { en: "Pretty bird. That's me.", tl: "Magandang ibon. Ako 'yan.", mood: "love" }],
  },
};

// Every line that fits this moment, in this person's language, for this kind of pet.
export function quipsFor(moment: QuipMoment): Quip[] {
  const species = moment.species ?? "cat";
  const own = species === "cat" ? null : OWN[species];
  const party = isChristmas(moment.now);
  const fits = (lines: Quip[]) => (own ? lines.filter((quip) => !CAT_ONLY.has(quip.en)) : lines);
  if (moment.landed) return party ? [...LANDED, ...LANDED_CHRISTMAS] : LANDED;
  if (moment.petted) return [...fits(PETTED), ...(own?.petted ?? [])];
  if (moment.cheered) return CHEERS;
  if (moment.night) return fits(NIGHT);
  const any = party ? [...ANY.filter((quip) => !NOT_AT_CHRISTMAS.has(quip.en)), ...CHRISTMAS] : ANY;
  return [...fits(any), ...(own?.any ?? []), ...TIPS, ...fits(BY_ROLE[moment.role] ?? []), ...byTime(moment.now), ...(moment.waiting > 0 ? WAITING : [])];
}

// A line not said lately. `recent` holds the English text of the last few lines; `roll` is Math.random by default.
export function pickQuip(moment: QuipMoment, recent: readonly string[], roll: () => number = Math.random): Quip {
  const all = quipsFor(moment);
  const fresh = all.filter((quip) => !recent.includes(quip.en));
  const pool = fresh.length ? fresh : all;
  return pool[Math.floor(roll() * pool.length)] ?? all[0];
}

export const quipText = (quip: Quip, lang: Lang) => (lang === "en" ? quip.en : quip.tl);
