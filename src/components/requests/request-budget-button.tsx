"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { RequestModeChoice } from "@/components/requests/request-mode-choice";
import { ResponsiveDialog } from "@/components/shared/responsive-dialog";
import { Button } from "@/components/ui/button";
import { useMessages } from "@/i18n/client";

// Asks first: by voice or on the form. Someone who has to liquidate first goes straight to the page that says so.
export function RequestBudgetButton({ label, blocked = false, className }: { label: string; blocked?: boolean; className?: string }) {
  const router = useRouter();
  const m = useMessages().requests.choose;
  const [choosing, setChoosing] = useState(false);
  return (
    <>
      <Button size="xl" className={className} onClick={() => (blocked ? router.push("/requests/new") : setChoosing(true))}>
        <Plus />
        {label}
      </Button>
      <ResponsiveDialog open={choosing} onOpenChange={setChoosing} title={m.title}>
        <RequestModeChoice
          onChoose={(mode) => {
            setChoosing(false);
            router.push(`/requests/new?mode=${mode}`);
          }}
        />
      </ResponsiveDialog>
    </>
  );
}
