"use client";

import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, useWatch } from "react-hook-form";

import { createUser } from "@/actions/users";
import { PasswordPair } from "@/components/admin/password-pair";
import { OptionSelect } from "@/components/shared/option-select";
import { ResponsiveDialog } from "@/components/shared/responsive-dialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useMessages } from "@/i18n/client";
import { ALL_ROLES, type Role } from "@/lib/permissions";
import { usePending } from "@/lib/use-single-flight";
import { createUserFormSchema, type CreateUserFormValues, type CreateUserValues } from "@/lib/validators/user";

const emptyValues: CreateUserFormValues = { full_name: "", email: "", password: "", confirm: "", role: "custodian" };

export function UserFormDialog({ open, onOpenChange, onSaved }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: (user: Omit<CreateUserValues, "password">) => void;
}) {
  const m = useMessages();
  const words = m.settings;
  const w = words.userForm;
  const form = useForm<CreateUserFormValues>({ resolver: zodResolver(createUserFormSchema), defaultValues: emptyValues });
  const [password, confirm, role] = useWatch({ control: form.control, name: ["password", "confirm", "role"] });
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitting, setSubmitting, isBusy] = usePending();
  const { errors, isSubmitted } = form.formState;

  async function onSubmit(formValues: CreateUserFormValues) {
    if (isBusy()) return;
    // the confirmation was only for checking; the server gets the password once
    const { confirm: _confirm, ...values } = formValues;
    void _confirm;
    setSubmitting(true);
    setServerError(null);
    let result;
    try {
      result = await createUser(values);
    } catch {
      setServerError(w.failed);
      return;
    } finally {
      setSubmitting(false);
    }
    if (!result.ok) {
      setServerError(result.error);
      for (const [key, messages] of Object.entries(result.fieldErrors ?? {})) form.setError(key as keyof CreateUserFormValues, { message: messages[0] });
      return;
    }
    onOpenChange(false);
    onSaved({ full_name: values.full_name, email: values.email, role: values.role });
  }

  const wrong = (key: keyof CreateUserFormValues) => { const text = errors[key]?.message; return text ? (words.errors[text] ?? text) : undefined; };
  const line = (key: keyof CreateUserFormValues) => (wrong(key) ? <p id={`user-${key}-say`} className="text-[13px] leading-snug text-destructive">{wrong(key)}</p> : null);
  const box = (key: "full_name" | "email") => ({ className: "h-12 text-base md:text-[15px]", autoComplete: "off", "aria-invalid": Boolean(errors[key]), "aria-describedby": `user-${key}-say`, ...form.register(key) });

  return (
    <ResponsiveDialog open={open} onOpenChange={onOpenChange} title={w.title} description={w.say}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <div className="space-y-1.5">
          <Label htmlFor="user-name">{w.name}</Label>
          <Input id="user-name" maxLength={100} {...box("full_name")} />
          {line("full_name")}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="user-email">{w.email}</Label>
          <Input id="user-email" type="email" maxLength={254} {...box("email")} />
          {line("email")}
        </div>
        <div className="space-y-1.5 [&_[data-slot=select-trigger]]:h-12">
          <Label htmlFor="user-role">{w.role}</Label>
          <OptionSelect id="user-role" value={role} onValueChange={(next) => form.setValue("role", next as Role)} options={ALL_ROLES.map((one) => ({ value: one, label: m.common.roles[one] }))} />
          <p className="text-[13px] leading-snug text-muted-foreground">{words.users.roleSay[role]}</p>
          {line("role")}
        </div>
        <PasswordPair
          id="user-password"
          labels={{ password: w.password, confirm: w.confirm }}
          password={password}
          confirm={confirm}
          onChange={(next) => {
            const made = next.password !== undefined && next.confirm !== undefined;
            if (next.password !== undefined) form.setValue("password", next.password, { shouldValidate: isSubmitted || made });
            if (next.confirm !== undefined) form.setValue("confirm", next.confirm, { shouldValidate: isSubmitted || made });
          }}
          wrongPassword={wrong("password")}
          wrongConfirm={wrong("confirm")}
          say={w.passwordSay}
          disabled={submitting}
        />
        {serverError ? <Alert variant="destructive"><AlertDescription>{serverError}</AlertDescription></Alert> : null}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" className="h-12 px-5 text-[15px]" onClick={() => onOpenChange(false)} disabled={submitting}>{words.cancel}</Button>
          <Button type="submit" className="h-12 px-6 text-[15px]" disabled={submitting}>{submitting ? w.creating : w.create}</Button>
        </div>
      </form>
    </ResponsiveDialog>
  );
}
