import { Banknote, HandCoins, ReceiptText, RefreshCw } from "lucide-react";
import { redirect } from "next/navigation";

import { PcfLogo } from "@/components/layout/pcf-logo";
import { getMessages } from "@/i18n/server";
import { getCurrentUser } from "@/lib/auth";

import { LoginForm } from "./login-form";

const ICONS = [HandCoins, Banknote, ReceiptText, RefreshCw];

export default async function LoginPage() {
  const user = await getCurrentUser();
  if (user) redirect("/dashboard");
  // nobody is signed in yet: the words follow the app's default language
  const { shell } = await getMessages();
  const w = shell.login;

  return (
    <main className="grid min-h-svh bg-background lg:grid-cols-2 lg:gap-6 lg:p-6">
      <section className="hidden flex-col justify-between gap-10 rounded-[2rem] bg-brand-strong p-10 text-white lg:flex xl:p-14">
        <div className="flex items-center gap-3">
          <PcfLogo className="size-11 bg-white/15" />
          <div className="leading-tight">
            <p className="text-lg font-bold">{shell.appName}</p>
            <p className="text-sm text-white/80">{shell.tagline}</p>
          </div>
        </div>
        <div className="space-y-3">
          <p className="max-w-md text-5xl leading-[1.05] font-bold tracking-[-0.04em] text-balance">{w.head}</p>
          <p className="text-lg text-white/85">{w.headSay}</p>
        </div>
        <ol className="grid grid-cols-2 gap-3">
          {w.steps.map((step, index) => {
            const Icon = ICONS[index];
            return (
              <li key={step} className="flex items-center gap-3 rounded-2xl bg-white/12 p-4 text-[15px] leading-snug font-semibold">
                <Icon aria-hidden className="size-6 shrink-0" />
                {step}
              </li>
            );
          })}
        </ol>
      </section>

      <section className="flex flex-col justify-center px-5 py-10 sm:px-10">
        <div className="mx-auto w-full max-w-md space-y-7">
          <div className="flex items-center gap-3 lg:hidden">
            <PcfLogo className="size-11" />
            <div className="leading-tight">
              <p className="text-lg font-bold">{shell.appName}</p>
              <p className="text-sm text-muted-foreground">{shell.tagline}</p>
            </div>
          </div>
          <div className="space-y-1.5">
            <h1 className="font-heading text-[34px] leading-tight font-bold tracking-[-0.03em] sm:text-[40px]">{w.title}<span aria-hidden className="text-brand">.</span></h1>
            <p className="text-[15px] leading-snug text-muted-foreground">{w.say}</p>
          </div>
          <LoginForm words={w} />
          <p className="text-[15px] leading-snug text-muted-foreground">{w.noAccount}</p>
        </div>
      </section>
    </main>
  );
}
