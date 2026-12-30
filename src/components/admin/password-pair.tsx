"use client";

import { useState } from "react";
import { Check, Copy, Wand2 } from "lucide-react";
import { toast } from "sonner";

import { PasswordInput } from "@/components/account/password-input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useMessages } from "@/i18n/client";
import { generatePassword } from "@/lib/password-generator";

const wrong = "text-[13px] leading-snug text-destructive";

/** A new password typed twice, or made for you. Used for a new user and for a reset. */
export function PasswordPair({ id, labels, password, confirm, onChange, wrongPassword, wrongConfirm, say, disabled }: {
  id: string;
  labels: { password: string; confirm: string };
  password: string;
  confirm: string;
  onChange: (next: { password?: string; confirm?: string }) => void;
  /** what is wrong with a box, after it was checked */
  wrongPassword?: string;
  wrongConfirm?: string;
  say?: string;
  disabled: boolean;
}) {
  const w = useMessages().settings.password;
  const [visible, setVisible] = useState(false);
  const shared = { autoComplete: "new-password" as const, disabled, visible, onVisibleChange: setVisible };
  const differs = confirm !== "" && confirm !== password;

  async function copy() {
    try {
      await navigator.clipboard.writeText(password);
      toast.success(w.copied);
    } catch {
      toast.error(w.copyFailed);
    }
  }

  return (
    <div className="space-y-4 [&_input]:h-12 [&_input]:text-base md:[&_input]:text-[15px]">
      <div className="space-y-1.5">
        <Label htmlFor={id}>{labels.password}</Label>
        <PasswordInput id={id} value={password} onChange={(value) => onChange({ password: value })} invalid={Boolean(wrongPassword)} {...shared} />
        {wrongPassword ? <p className={wrong}>{wrongPassword}</p> : say ? <p className="text-[13px] leading-snug text-muted-foreground">{say}</p> : null}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-confirm`}>{labels.confirm}</Label>
        <PasswordInput id={`${id}-confirm`} value={confirm} onChange={(value) => onChange({ confirm: value })} invalid={Boolean(wrongConfirm) || differs} {...shared} />
        {wrongConfirm ? <p className={wrong}>{wrongConfirm}</p> : differs ? <p className={wrong}>{w.notYet}</p> : confirm !== "" ? <p className="flex items-center gap-1 text-[13px] text-good"><Check className="size-3.5" aria-hidden />{w.match}</p> : null}
        <div className="flex flex-wrap gap-2 pt-1">
          {/* a strong one in both boxes, shown so it can be read out or copied */}
          <Button type="button" variant="outline" className="h-11 px-4" disabled={disabled} onClick={() => { const made = generatePassword(); onChange({ password: made, confirm: made }); setVisible(true); }}><Wand2 />{w.generate}</Button>
          <Button type="button" variant="ghost" className="h-11 px-4" disabled={disabled || !password} onClick={() => void copy()}><Copy />{w.copy}</Button>
        </div>
      </div>
    </div>
  );
}
