"use client";

import { useEffect, useRef, useState } from "react";
import { Play, RotateCcw } from "lucide-react";
import { toast } from "sonner";

import { saveMyPet } from "@/actions/pet";
import { ResponsiveDialog } from "@/components/shared/responsive-dialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  DEFAULT_PET, MOVE_LABELS, NEW_MOVES, PATTERNS_FOR, PET_MOVES, PET_PRESETS, PET_SPECIES, SPECIES_LABELS, SPECIES_NOUN, withSpecies,
  type PetColors, type PetMove, type PetSettings,
} from "@/lib/pet";
import { usePending } from "@/lib/use-single-flight";
import { cn } from "@/lib/utils";

import { Chewy, moodMs, type ChewyMood } from "./chewy";
import { usePet } from "./pet-context";

const COLOR_FIELDS: { key: keyof PetColors; label: string }[] = [
  { key: "fur", label: "Fur or feathers" },
  { key: "second", label: "Chest and face" },
  { key: "eyes", label: "Eyes" },
  { key: "outline", label: "Outline" },
];
// what the preview does when nothing is being tried: a short show of what the pet can do
const PATTERN_LABELS = { classic: "Two colors", solid: "One color", tabby: "Tabby stripes" } as const;
const SHOW: ChewyMood[] = ["wave", "idle", "stretch", "look", "dance", "idle", "count", "jump", "wink"];

const sameColors = (a: PetColors, b: PetColors) => a.fur === b.fur && a.second === b.second && a.eyes === b.eyes && a.outline === b.outline;

// Choose one of a few, as a row of buttons.
function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (value: T) => void }) {
  return (
    <fieldset className="space-y-1.5">
      <legend className="text-sm font-medium">{label}</legend>
      <div className="flex flex-wrap gap-1.5">
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={value === option.value}
            onClick={() => onChange(option.value)}
            className={cn(
              "min-h-9 rounded-full border px-3 text-sm",
              value === option.value ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted",
            )}
          >
            {option.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

// Everyone's own pet: name, colors, pattern, moves, how lively and chatty, size, or off. The pet in the app changes
// while the person chooses; Cancel puts it back, Save keeps it on every device. It starts afresh each time it opens
// (the provider mounts a new one), from the pet as it is then.
export function PetSettingsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { pet: saved, setPet } = usePet();
  const [draft, setDraft] = useState<PetSettings>(saved);
  const savedAtOpen = useRef(saved);
  const [error, setError] = useState("");
  const [busy, setBusy, isBusy] = usePending();
  const [trying, setTrying] = useState<ChewyMood | null>(null);
  const [step, setStep] = useState(0);

  // the preview plays a short show, or the move being tried
  useEffect(() => {
    if (!open) return;
    const mood = trying ?? SHOW[step % SHOW.length];
    const timer = window.setTimeout(() => {
      if (trying) setTrying(null);
      else setStep((value) => value + 1);
    }, Math.max(moodMs(mood), 1600));
    return () => window.clearTimeout(timer);
  }, [open, trying, step]);

  function change(next: Partial<PetSettings>) {
    const updated = { ...draft, ...next };
    setDraft(updated);
    setPet(updated);
  }

  function close(next: boolean) {
    if (next || busy) return;
    // not saved: the pet goes back to how it was
    setPet(savedAtOpen.current);
    onOpenChange(false);
  }

  async function save() {
    if (isBusy()) return;
    setBusy(true);
    setError("");
    try {
      const result = await saveMyPet(draft);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      savedAtOpen.current = draft;
      setPet(draft);
      onOpenChange(false);
      toast.success(draft.enabled ? `${draft.name.trim() || DEFAULT_PET.name} is all set.` : "Your pet is off. Turn it on again from your name menu.");
    } catch {
      setError("Could not save. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  const toggleMove = (move: PetMove) =>
    change({ moves_off: draft.moves_off.includes(move) ? draft.moves_off.filter((m) => m !== move) : [...draft.moves_off, move] });
  const previewMood = trying ?? SHOW[step % SHOW.length];
  const name = draft.name.trim() || DEFAULT_PET.name;

  return (
    <ResponsiveDialog open={open} onOpenChange={close} title="My pet" description="Choose your own pet and make it yours. Only you see it.">
      <div className="space-y-5">
        <div className="flex items-center justify-between gap-3 rounded-lg border p-3">
          <div>
            <p className="text-sm font-medium">Show my pet</p>
            <p className="text-xs text-muted-foreground">Off hides it, its bubbles and its hops.</p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={draft.enabled}
            aria-label="Show my pet"
            onClick={() => change({ enabled: !draft.enabled })}
            className={cn("relative h-7 w-12 shrink-0 rounded-full transition-colors", draft.enabled ? "bg-primary" : "bg-muted-foreground/30")}
          >
            <span className={cn("absolute top-1 left-1 size-5 rounded-full bg-background shadow transition-transform", draft.enabled && "translate-x-5")} />
          </button>
        </div>

        <fieldset disabled={!draft.enabled || busy} className={cn("space-y-5", !draft.enabled && "opacity-50")}>
          <fieldset className="space-y-1.5">
            <legend className="text-sm font-medium">Pet</legend>
            <div className="grid grid-cols-4 gap-2">
              {PET_SPECIES.map((species) => (
                <button
                  key={species}
                  type="button"
                  aria-pressed={draft.species === species}
                  onClick={() => draft.species !== species && change(withSpecies(draft, species))}
                  className={cn("flex flex-col items-center gap-1 rounded-lg border p-1.5 pt-3.5 text-xs font-medium", draft.species === species ? "border-primary ring-2 ring-primary/30" : "hover:bg-muted")}
                >
                  <Chewy mood="idle" once pet={withSpecies(draft, species)} decorative />
                  {SPECIES_LABELS[species]}
                </button>
              ))}
            </div>
          </fieldset>

          <div className="flex items-center gap-4 rounded-xl bg-muted/50 p-3">
            <div className="flex size-24 shrink-0 items-end justify-center rounded-lg bg-background">
              <Chewy key={`${previewMood}-${trying ? "try" : step}`} mood={previewMood} pet={draft} decorative className="size-20" />
            </div>
            <div className="min-w-0 flex-1 space-y-1.5">
              <Label htmlFor="pet-name">Name</Label>
              <Input id="pet-name" maxLength={20} value={draft.name} placeholder={DEFAULT_PET.name} onChange={(event) => change({ name: event.target.value })} />
              <p className="text-xs text-muted-foreground">&ldquo;Hi! I&apos;m {name}.&rdquo; · your {SPECIES_NOUN[draft.species]}</p>
            </div>
          </div>

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Colors</legend>
            <p className="text-xs text-muted-foreground">Pick a ready-made look, or choose every color yourself below.</p>
            <div className="grid grid-cols-4 gap-2">
              {PET_PRESETS[draft.species].map((preset) => {
                const chosen = sameColors(draft.colors, preset.colors) && draft.pattern === (preset.pattern ?? "classic");
                return (
                  <button
                    key={preset.name}
                    type="button"
                    aria-pressed={chosen}
                    onClick={() => change({ colors: preset.colors, pattern: preset.pattern ?? "classic" })}
                    className={cn("flex flex-col items-center gap-1 rounded-lg border p-1.5 pt-3.5 text-[11px] leading-tight", chosen ? "border-primary ring-2 ring-primary/30" : "hover:bg-muted")}
                  >
                    <Chewy mood="idle" once pet={{ ...draft, colors: preset.colors, pattern: preset.pattern ?? "classic" }} decorative />
                    {preset.name}
                  </button>
                );
              })}
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {COLOR_FIELDS.map((field) => (
                <label key={field.key} className="flex items-center gap-2 rounded-lg border px-2 py-1.5 text-xs">
                  <input
                    type="color"
                    value={draft.colors[field.key]}
                    onChange={(event) => change({ colors: { ...draft.colors, [field.key]: event.target.value.toLowerCase() } })}
                    className="size-7 shrink-0 cursor-pointer rounded border-0 bg-transparent p-0"
                  />
                  {field.label}
                </label>
              ))}
            </div>
          </fieldset>

          <Choice
            label="Pattern"
            value={draft.pattern}
            onChange={(pattern) => change({ pattern })}
            options={PATTERNS_FOR[draft.species].map((value) => ({ value, label: PATTERN_LABELS[value] }))}
          />

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Moves</legend>
            <p className="text-xs text-muted-foreground">Untick a move and your pet stops doing it. Press play to see one.</p>
            <ul className="grid gap-1.5 sm:grid-cols-2">
              {PET_MOVES.map((move) => (
                <li key={move} className="flex items-center justify-between gap-2 rounded-lg border px-2 py-1">
                  <label className="flex min-h-8 flex-1 cursor-pointer items-center gap-2 text-sm">
                    <input type="checkbox" checked={!draft.moves_off.includes(move)} onChange={() => toggleMove(move)} className="size-4" />
                    {MOVE_LABELS[move]}
                    {NEW_MOVES.includes(move) ? <span className="rounded bg-primary/10 px-1 text-[10px] font-semibold text-primary">NEW</span> : null}
                  </label>
                  <button type="button" onClick={() => setTrying(move)} aria-label={`Play ${MOVE_LABELS[move]}`} className="rounded-md p-1.5 hover:bg-muted">
                    <Play className="size-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          </fieldset>

          <Choice
            label="Energy"
            value={draft.energy}
            onChange={(energy) => change({ energy })}
            options={[
              { value: "calm", label: "Calm" },
              { value: "normal", label: "Normal" },
              { value: "playful", label: "Playful" },
            ]}
          />
          <Choice
            label="Talks"
            value={draft.chat}
            onChange={(chat) => change({ chat })}
            options={[
              { value: "often", label: "Often" },
              { value: "sometimes", label: "Sometimes" },
              { value: "never", label: "Never" },
            ]}
          />
          <Choice
            label="Size in the side menu"
            value={draft.size}
            onChange={(size) => change({ size })}
            options={[
              { value: "normal", label: "Normal" },
              { value: "big", label: "Big" },
            ]}
          />
        </fieldset>

        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4">
          <Button type="button" variant="ghost" disabled={busy} onClick={() => change({ ...DEFAULT_PET })}>
            <RotateCcw />
            Back to Chewy
          </Button>
          <div className="flex gap-2">
            <Button type="button" variant="outline" disabled={busy} onClick={() => close(false)}>
              Cancel
            </Button>
            <Button type="button" disabled={busy} onClick={() => void save()}>
              {busy ? "Saving…" : "Save"}
            </Button>
          </div>
        </div>
      </div>
    </ResponsiveDialog>
  );
}
