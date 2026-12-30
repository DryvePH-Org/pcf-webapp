"use client";

import { useState } from "react";
import { toast } from "sonner";

import { resetUserPassword } from "@/actions/users";
import { PasswordPair } from "@/components/admin/password-pair";
import { ResponsiveDialog } from "@/components/shared/responsive-dialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useMessages } from "@/i18n/client";
import { usePending } from "@/lib/use-single-flight";

export function ResetPasswordDialog({ user, open, onOpenChange }: {
  user: { id: string; full_name: string; email: string };
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const words = useMessages().settings;
  const w = words.password;
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving, isBusy] = usePending();

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (isBusy()) return;
    if (password !== confirm) {
      setError(w.noMatch);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const result = await resetUserPassword({ userId: user.id, password });
      if (!result.ok) {
        const wrong = result.fieldErrors?.password?.[0];
        setError(wrong ? (words.errors[wrong] ?? wrong) : result.error);
        return;
      }
      toast.success(w.done(user.full_name));
      onOpenChange(false);
    } catch {
      setError(words.tryAgain);
    } finally {
      setSaving(false);
    }
  }

  return (
    <ResponsiveDialog open={open} onOpenChange={(next) => { if (!saving) onOpenChange(next); }} title={w.title(user.full_name)} description={w.say(user.email)}>
      <form onSubmit={submit} className="space-y-4">
        <PasswordPair
          id="reset-password"
          labels={{ password: w.new, confirm: w.confirm }}
          password={password}
          confirm={confirm}
          onChange={(next) => { if (next.password !== undefined) setPassword(next.password); if (next.confirm !== undefined) setConfirm(next.confirm); }}
          disabled={saving}
        />
        {error ? <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert> : null}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" className="h-12 px-5 text-[15px]" disabled={saving} onClick={() => onOpenChange(false)}>{words.cancel}</Button>
          <Button type="submit" className="h-12 px-6 text-[15px]" disabled={saving || password.length < 8 || password !== confirm}>{saving ? words.saving : w.set}</Button>
        </div>
      </form>
    </ResponsiveDialog>
  );
}
