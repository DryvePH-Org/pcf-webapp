"use client";

import { Button } from "@/components/ui/button";

// "Not applicable" in one tap: fills the field with N/A (tap again to clear it).
export function NaButton({
  value,
  onChange,
  disabled,
  inline,
}: {
  value: string;
  onChange: (next: string) => void;
  disabled?: boolean;
  // a small tag that sits inside the right end of an input, instead of a button above it
  inline?: boolean;
}) {
  const on = value.trim().toUpperCase() === "N/A";
  if (inline)
    return (
      <button
        type="button"
        disabled={disabled}
        aria-pressed={on}
        aria-label="N/A"
        className={`absolute top-1/2 right-1.5 -translate-y-1/2 rounded px-2 py-1 text-xs font-semibold ${on ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}
        onClick={() => onChange(on ? "" : "N/A")}
      >
        N/A
      </button>
    );
  return (
    <Button
      type="button"
      size="sm"
      variant={on ? "default" : "outline"}
      className="h-7 px-2.5 text-xs font-semibold"
      disabled={disabled}
      aria-pressed={on}
      onClick={() => onChange(on ? "" : "N/A")}
    >
      N/A
    </Button>
  );
}
