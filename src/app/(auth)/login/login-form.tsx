"use client";

import { useState } from "react";
import { useGuardedTransition } from "@/lib/use-single-flight";
import { useRouter } from "next/navigation";
import { KeyRound, Loader2 } from "lucide-react";

import { signIn } from "@/actions/auth";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { mainButton } from "@/components/shared/glance";
import type { Messages } from "@/i18n";
import { cn } from "@/lib/utils";

export function LoginForm({ words: w }: { words: Messages["shell"]["login"] }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useGuardedTransition();

  function onSubmit(formData: FormData) {
    setError(null);
    startTransition(async () => {
      try {
        const result = await signIn({
          email: String(formData.get("email") ?? ""),
          password: String(formData.get("password") ?? ""),
        });
        if (!result.ok) {
          setError(w.errors[result.error]);
          return;
        }
        router.replace("/dashboard");
        router.refresh();
      } catch {
        setError(w.errors.unavailable);
      }
    });
  }

  return (
    <form action={onSubmit} className="space-y-5">
      <div className="space-y-2">
        <Label htmlFor="email">{w.email}</Label>
        <Input
          id="email"
          name="email"
          type="email"
          maxLength={254}
          autoComplete="username"
          placeholder={w.placeholder}
          required
          disabled={pending}
          className="h-14 rounded-2xl bg-card px-4 text-[17px] md:text-[17px]"
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="password">{w.password}</Label>
        <Input
          id="password"
          name="password"
          type="password"
          maxLength={128}
          autoComplete="current-password"
          required
          disabled={pending}
          className="h-14 rounded-2xl bg-card px-4 text-[17px] md:text-[17px]"
        />
      </div>
      {error ? (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      <Button type="submit" className={cn(mainButton, "min-h-14 w-full text-lg")} disabled={pending}>
        {pending ? <Loader2 className="animate-spin" /> : <KeyRound />}
        {pending ? w.signingIn : w.signIn}
      </Button>
    </form>
  );
}
