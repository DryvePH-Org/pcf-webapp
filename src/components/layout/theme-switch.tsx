"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { useSyncExternalStore } from "react";

import { DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel } from "@/components/ui/dropdown-menu";
import { useMessages } from "@/i18n/client";
import { readTheme, THEME_COOKIE, THEMES, type Theme } from "@/lib/look";
import { cn } from "@/lib/utils";

const CHANGED = "pcf-theme-changed";
const DEVICE_DARK = "(prefers-color-scheme: dark)";
const ICONS = { light: Sun, dark: Moon, auto: Monitor };

const subscribe = (notify: () => void) => {
  const device = window.matchMedia(DEVICE_DARK);
  window.addEventListener(CHANGED, notify);
  device.addEventListener("change", notify);
  return () => {
    window.removeEventListener(CHANGED, notify);
    device.removeEventListener("change", notify);
  };
};
const chosen = () => readTheme(document.documentElement.dataset.theme);
const looksDark = () => chosen() === "dark" || (chosen() === "auto" && window.matchMedia(DEVICE_DARK).matches);

/** Is the page dark right now? */
export const useIsDark = () => useSyncExternalStore(subscribe, looksDark, () => false);

function pick(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  document.cookie = `${THEME_COOKIE}=${theme}; path=/; max-age=31536000; samesite=lax`;
  window.dispatchEvent(new Event(CHANGED));
}

/** One tap: light to dark and back. */
export function ThemeButton({ className }: { className?: string }) {
  const m = useMessages().shell.theme;
  const dark = useIsDark();
  const Icon = dark ? Sun : Moon;
  const label = dark ? m.toLight : m.toDark;
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={() => pick(dark ? "light" : "dark")}
      className={cn("grid size-9 shrink-0 place-items-center rounded-full outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:size-11", className)}
    >
      <Icon aria-hidden className="size-4.5" />
    </button>
  );
}

/** The three choices inside the account menu, side by side. */
export function ThemeMenuGroup() {
  const m = useMessages().shell.theme;
  const now = useSyncExternalStore(subscribe, chosen, () => null);
  return (
    <DropdownMenuGroup>
      <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">{m.label}</DropdownMenuLabel>
      <div className="grid grid-cols-3 gap-1 px-1 pb-1">
        {THEMES.map((theme) => {
          const Icon = ICONS[theme];
          return (
            <DropdownMenuItem
              key={theme}
              role="menuitemradio"
              aria-checked={now === theme}
              closeOnClick={false}
              onClick={() => pick(theme)}
              className={cn("min-h-13 flex-col justify-center gap-1 rounded-xl px-1 text-xs font-semibold", now === theme && "bg-brand-soft text-brand-text focus:bg-brand-soft focus:text-brand-text")}
            >
              <Icon aria-hidden />
              {m.names[theme]}
            </DropdownMenuItem>
          );
        })}
      </div>
    </DropdownMenuGroup>
  );
}
