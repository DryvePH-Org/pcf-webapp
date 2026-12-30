"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useGuardedTransition } from "@/lib/use-single-flight";
import { ArrowLeftRight, Cat, Check, ChevronDown, KeyRound, Languages, LogOut, MonitorDown } from "lucide-react";
import { toast } from "sonner";

import { signOut } from "@/actions/auth";
import { saveMyLanguage } from "@/actions/language";
import { switchWorkingRole } from "@/actions/working-role";
import { ChangePasswordDialog } from "@/components/account/change-password-dialog";
import { usePet } from "@/components/chewy/pet-context";
import { ThemeMenuGroup } from "@/components/layout/theme-switch";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { LANG_NAMES, LANGS } from "@/i18n";
import { useLang, useMessages } from "@/i18n/client";
import type { Role } from "@/lib/permissions";
import { useInstallPrompt } from "@/lib/pwa";
import { cn } from "@/lib/utils";

function initialsOf(name: string) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
  return initials || "?";
}

export function UserMenu({
  user,
  compact = false,
}: {
  user: { full_name: string; role: Role; otherRole: Role | null };
  compact?: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useGuardedTransition();
  const [switching, startSwitch] = useGuardedTransition();
  const { available: canInstall, promptInstall } = useInstallPrompt();
  const [changingPassword, setChangingPassword] = useState(false);
  const { pet, openSettings } = usePet();
  const lang = useLang();
  const messages = useMessages();
  const m = messages.account;
  const roles = messages.common.roles;
  const s = messages.shell;
  const [savingLang, startLang] = useGuardedTransition();

  return (
    <>
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            className={cn(
              "h-auto gap-2 px-2 py-1.5",
              compact ? "" : "w-full justify-start text-left",
            )}
          />
        }
      >
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
          {initialsOf(user.full_name)}
        </span>
        <span
          className={cn(
            "flex min-w-0 flex-col items-start leading-tight",
            compact && "hidden sm:flex",
          )}
        >
          <span className="max-w-36 truncate text-sm font-medium">
            {user.full_name}
          </span>
          <span className="text-xs text-muted-foreground">
            {roles[user.role]}
          </span>
        </span>
        <ChevronDown className="ml-auto size-3.5 text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuGroup>
          <DropdownMenuLabel>
            <span className="block truncate text-sm text-foreground">
              {user.full_name}
            </span>
            <span className="block text-xs text-muted-foreground">
              {roles[user.role]}
              {user.otherRole ? ` ${m.alsoRole(roles[user.otherRole])}` : null}
            </span>
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        {user.otherRole ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              disabled={switching}
              onClick={() =>
                startSwitch(async () => {
                  const result = await switchWorkingRole();
                  if (!result.ok) {
                    toast.error(result.error);
                    return;
                  }
                  toast.success(s.workingAs(roles[user.otherRole as Role]));
                  // the page open now may belong to the other role
                  router.replace("/dashboard");
                  router.refresh();
                })
              }
            >
              <ArrowLeftRight />
              {switching ? s.switching : `${m.workAs} ${roles[user.otherRole]}`}
            </DropdownMenuItem>
          </>
        ) : null}
        {canInstall ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => promptInstall()}>
              <MonitorDown />
              {m.installApp}
            </DropdownMenuItem>
          </>
        ) : null}
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={openSettings}>
          <Cat />
          {pet.enabled ? `${m.myPet} (${pet.name})` : `${m.myPet} (${s.petOff})`}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => setChangingPassword(true)}>
          <KeyRound />
          {m.changePassword}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <ThemeMenuGroup />
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLabel className="flex items-center gap-2 text-xs font-normal text-muted-foreground">
            <Languages className="size-3.5" />
            {m.language}
          </DropdownMenuLabel>
          {LANGS.map((option) => (
            <DropdownMenuItem
              key={option}
              disabled={savingLang}
              aria-checked={lang === option}
              role="menuitemradio"
              onClick={() => {
                if (option === lang) return;
                startLang(async () => {
                  const result = await saveMyLanguage(option);
                  if (!result.ok) {
                    toast.error(result.error);
                    return;
                  }
                  router.refresh();
                });
              }}
            >
              <Check className={cn(lang === option ? "opacity-100" : "opacity-0")} />
              {LANG_NAMES[option]}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
        <DropdownMenuItem
          variant="destructive"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              await signOut();
            })
          }
        >
          <LogOut />
          {pending ? `${m.signOut}...` : m.signOut}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
    <ChangePasswordDialog open={changingPassword} onOpenChange={setChangingPassword} />
    </>
  );
}
