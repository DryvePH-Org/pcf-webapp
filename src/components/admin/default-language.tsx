"use client";

import { Languages } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { saveDefaultLanguage } from "@/actions/language";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { LANG_NAMES, LANGS, type Lang } from "@/i18n";
import { useMessages } from "@/i18n/client";
import { useGuardedTransition } from "@/lib/use-single-flight";

// The language everyone sees until they pick their own in the account menu.
export function DefaultLanguage({ value }: { value: Lang }) {
  const router = useRouter();
  const m = useMessages().account;
  const [saving, start] = useGuardedTransition();
  return (
    <Card>
      <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex gap-3">
          <Languages className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden />
          <div>
            <p className="font-medium">{m.defaultLanguageTitle}</p>
            <p className="text-sm text-muted-foreground">{m.defaultLanguageHint}</p>
          </div>
        </div>
        <div className="flex shrink-0 gap-2" role="radiogroup" aria-label={m.defaultLanguageTitle}>
          {LANGS.map((option) => (
            <Button
              key={option}
              type="button"
              role="radio"
              aria-checked={value === option}
              variant={value === option ? "default" : "outline"}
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
      </CardContent>
    </Card>
  );
}
