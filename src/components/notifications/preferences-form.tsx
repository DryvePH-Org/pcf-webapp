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
    <div className="space-y-4">
      {!emailAvailable ? (
        <p className="rounded-lg bg-muted/60 p-3 text-sm text-muted-foreground">
          {m.emailOff}
        </p>
      ) : null}
      <label className="flex min-h-11 items-start gap-3">
        <input type="checkbox" className="mt-1 size-4 shrink-0 accent-primary" checked={emailActions} onChange={(event) => setEmailActions(event.target.checked)} />
        <span>
          <span className="block text-sm font-medium">{m.emailActions}</span>
          <span className="block text-sm text-muted-foreground">{m.emailActionsHint}</span>
        </span>
      </label>
      <label className="flex min-h-11 items-start gap-3">
        <input type="checkbox" className="mt-1 size-4 shrink-0 accent-primary" checked={emailDigest} onChange={(event) => setEmailDigest(event.target.checked)} />
        <span>
          <span className="block text-sm font-medium">{m.emailDigest}</span>
          <span className="block text-sm text-muted-foreground">{m.emailDigestHint}</span>
        </span>
      </label>
      <p className="text-sm text-muted-foreground">{m.bellAlways}</p>
      <Button onClick={() => void save()} disabled={pending || !changed}>
        {pending ? m.saving : m.saveEmail}
      </Button>
    </div>
  );
}
