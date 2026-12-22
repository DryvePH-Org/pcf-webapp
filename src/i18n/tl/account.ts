import type { PartialMessages } from "@/i18n";
import type { account as en } from "@/i18n/en/account";

export const account: PartialMessages<typeof en> = {
  language: "Wika",
  chooseLang: "Pumili ng English o Tagalog.",
  languageSaved: "Napalitan na ang wika.",
  followDefault: (name: string) => `Default ng app (${name})`,
  myPet: "Pet ko",
  changePassword: "Palitan ang password",
  signOut: "Mag-sign out",
  installApp: "I-install ang app",
  workAs: "Magtrabaho bilang",
  alsoRole: (role: string) => `(${role} din)`,
  defaultLanguageTitle: "Default na wika",
  defaultLanguageHint: "Ito ang gagamitin ng lahat na hindi pa pumili ng sariling wika. Mapapalitan ng bawat isa sa account menu nila.",
  defaultLanguageSaved: "Na-save ang default na wika.",
  tooMany: "Masyadong maraming palit. Maghintay ng isang minuto.",
  signInFirst: "Mag-sign in muna.",
  onlyAdmin: "Admin lang ang makakapagpalit ng default na wika.",
};
