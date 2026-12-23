"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { saveMyLanguage } from "@/actions/language";
import { ChoiceCard } from "@/components/shared/choice-card";
import { ResponsiveDialog } from "@/components/shared/responsive-dialog";
import { LANG_NAMES, LANGS, type Lang } from "@/i18n";
import { usePending } from "@/lib/use-single-flight";

// Shown in both languages at once, because we do not know yet which one the person reads.
const HINTS: Record<Lang, string> = { en: "Use the app in English", tl: "Gamitin ang app sa Tagalog" };

// Everyone who has not picked a language yet (new or existing) is asked once, on whatever page they open.
export function LanguagePrompt() {
  const router = useRouter();
  const [open, setOpen] = useState(true);
  const [pending, setPending, isBusy] = usePending();

  async function choose(lang: Lang) {
    if (isBusy()) return;
    setPending(true);
    try {
      const result = await saveMyLanguage(lang);
      if (!result.ok) toast.error(result.error);
      else router.refresh();
    } catch {
      toast.error("Could not save your language. We will ask again next time. / Hindi na-save ang wika. Itatanong ulit namin sa susunod.");
    }
    // Closed even when it could not be saved, so a bad connection never locks anyone out; the next visit asks again.
    setOpen(false);
    setPending(false);
  }

  return (
    <ResponsiveDialog
      mustAnswer
      open={open}
      onOpenChange={setOpen}
      title="Choose your language"
      description={<span lang="fil" className="text-base text-foreground">Pumili ng wika</span>}
    >
      <div className="grid gap-3">
        {LANGS.map((lang) => (
          <ChoiceCard key={lang} lang={lang === "tl" ? "fil" : "en"} icon={lang.toUpperCase()} name={LANG_NAMES[lang]} hint={HINTS[lang]} disabled={pending} onClick={() => void choose(lang)} />
        ))}
      </div>
      <p className="text-sm text-muted-foreground">
        You can change it anytime in your account menu.
        <span lang="fil" className="block">Mapapalitan mo ito kahit kailan sa account menu.</span>
      </p>
    </ResponsiveDialog>
  );
}
