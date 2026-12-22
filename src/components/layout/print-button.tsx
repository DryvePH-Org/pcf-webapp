"use client";

import { Printer } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useMessages } from "@/i18n/client";

export function PrintButton() {
  const m = useMessages().shell;
  return (
    <Button variant="outline" onClick={() => window.print()}>
      <Printer />
      {m.print}
    </Button>
  );
}
