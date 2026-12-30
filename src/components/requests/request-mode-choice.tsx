"use client";

import { Mic, PencilLine } from "lucide-react";
import { useSyncExternalStore } from "react";

import { ChoiceCard } from "@/components/shared/choice-card";
import { useMessages } from "@/i18n/client";
import { lastRequestMode, rememberRequestMode, type RequestMode } from "@/lib/request-mode";

const never = () => () => undefined;

// Voice it or Fill up the form, with the last pick marked.
export function RequestModeChoice({ onChoose }: { onChoose: (mode: RequestMode) => void }) {
  const m = useMessages().requests.choose;
  const last = useSyncExternalStore(never, lastRequestMode, () => null);
  const pick = (mode: RequestMode) => {
    rememberRequestMode(mode);
    onChoose(mode);
  };
  return (
    <div className="@container"><div className="grid grid-cols-1 gap-3 @lg:grid-cols-2">
      <ChoiceCard icon={<Mic />} name={m.voiceName} hint={m.voiceHint} badge={last === "voice" ? m.lastUsed : undefined} marked={last === "voice"} onClick={() => pick("voice")} />
      <ChoiceCard icon={<PencilLine />} name={m.formName} hint={m.formHint} badge={last === "form" ? m.lastUsed : undefined} marked={last === "form"} onClick={() => pick("form")} />
    </div></div>
  );
}
