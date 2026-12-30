"use client";

import { Languages } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { saveDefaultLanguage } from "@/actions/language";
import { GlanceCard } from "@/components/shared/glance";
import { Button } from "@/components/ui/button";
import { LANG_NAMES, LANGS, type Lang } from "@/i18n";
import { useMessages } from "@/i18n/client";
import { useGuardedTransition } from "@/lib/use-single-flight";

// The language everyone sees until they pick their own in the account menu.
export function DefaultLanguage({ value }: { value: Lang }) {
  const router = useRouter();
  const m = useMessages().account;
  const [saving, start] = useGuardedTransition();
  return (
    <GlanceCard icon={Languages} title={m.defaultLanguageTitle} hint={m.defaultLanguageHint} width="side">
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-1" role="radiogroup" aria-label={m.defaultLanguageTitle}>
        {LANGS.map((option) => (
          <Button
            key={option}
            type="button"
            role="radio"
            aria-checked={value === option}
            variant={value === option ? "default" : "outline"}
            className="h-12 text-[15px]"
            disabled={saving}
            onClick={() => {
              if (option === value) return;
              start(async () => {
                const result = await saveDefaultLanguage(option);
                if (!result.ok) {
                  toast.error(result.error);
                  return;
                }
                toast.success(m.defaultLanguageSaved);
                router.refresh();
              });
            }}
          >
            {LANG_NAMES[option]}
          </Button>
        ))}
      </div>
    </GlanceCard>
  );
}
