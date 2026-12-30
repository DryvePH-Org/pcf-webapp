"use client";

import { useState } from "react";
import { toast } from "sonner";

import { saveNotificationPreferences } from "@/actions/notifications";
import { Button } from "@/components/ui/button";
import { useMessages } from "@/i18n/client";
import { usePending } from "@/lib/use-single-flight";

export function NotificationPreferencesForm({
  initial,
  emailAvailable,
}: {
  initial: { emailActions: boolean; emailDigest: boolean };
  emailAvailable: boolean;
}) {
  const [emailActions, setEmailActions] = useState(initial.emailActions);
  const [emailDigest, setEmailDigest] = useState(initial.emailDigest);
  const [pending, setPending, isBusy] = usePending();
  const m = useMessages().shell;
  const changed = emailActions !== initial.emailActions || emailDigest !== initial.emailDigest;

  async function save() {
    if (isBusy()) return;
    setPending(true);
    try {
      const result = await saveNotificationPreferences({ emailActions, emailDigest });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(m.emailSaved);
    } catch {
      toast.error(m.couldNotSave);
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-3">
      {!emailAvailable ? (
        <p className="rounded-2xl bg-wait-soft p-3.5 text-[13px] leading-snug text-wait">
          {m.emailOff}
        </p>
      ) : null}
      <label className="flex min-h-13 cursor-pointer items-start gap-3 rounded-2xl bg-background p-3.5 hover:bg-accent">
        <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-primary" checked={emailActions} onChange={(event) => setEmailActions(event.target.checked)} />
        <span>
          <span className="block text-[15px] leading-snug font-semibold">{m.emailActions}</span>
          <span className="block text-[13px] leading-snug text-muted-foreground">{m.emailActionsHint}</span>
        </span>
      </label>
      <label className="flex min-h-13 cursor-pointer items-start gap-3 rounded-2xl bg-background p-3.5 hover:bg-accent">
        <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-primary" checked={emailDigest} onChange={(event) => setEmailDigest(event.target.checked)} />
        <span>
          <span className="block text-[15px] leading-snug font-semibold">{m.emailDigest}</span>
          <span className="block text-[13px] leading-snug text-muted-foreground">{m.emailDigestHint}</span>
        </span>
      </label>
      <p className="text-[13px] text-muted-foreground">{m.bellAlways}</p>
      <Button className="h-12 px-6 text-[15px] max-sm:w-full" onClick={() => void save()} disabled={pending || !changed}>
        {pending ? m.saving : m.saveEmail}
      </Button>
    </div>
  );
}
