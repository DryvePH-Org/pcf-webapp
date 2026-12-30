"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Archive, Pencil, Plus, RotateCcw, Tags } from "lucide-react";
import { toast } from "sonner";

import { setCategoryActive } from "@/actions/categories";
import { CategoryFormDialog } from "@/components/admin/category-form-dialog";
import type { CategoryRow } from "@/components/admin/types";
import { PageHeader } from "@/components/layout/page-header";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Fold, GlanceCard, Nothing, mainButton } from "@/components/shared/glance";
import { Button } from "@/components/ui/button";
import { useMessages } from "@/i18n/client";
import { usePending } from "@/lib/use-single-flight";

export function CategoriesManager({ categories }: { categories: CategoryRow[] }) {
  const words = useMessages().settings;
  const w = words.categories;
  const router = useRouter();
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<CategoryRow | null>(null);
  const [deactivating, setDeactivating] = useState<CategoryRow | null>(null);
  const [pending, setPending, isBusy] = usePending();

  function show(category: CategoryRow | null) {
    setEditing(category);
    setFormOpen(true);
  }

  async function setActive(category: CategoryRow, isActive: boolean) {
    if (isBusy()) return;
    setPending(true);
    try {
      const result = await setCategoryActive({ id: category.id, isActive });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      setDeactivating(null);
      toast.success(isActive ? w.reactivated : w.deactivated);
      router.refresh();
    } catch {
      toast.error(words.tryAgain);
    } finally {
      setPending(false);
    }
  }

  const active = categories.filter((category) => category.is_active);
  const inactive = categories.filter((category) => !category.is_active);
  const most = Math.max(1, ...categories.map((category) => category.vouchers));
  const list = (rows: CategoryRow[]) => (
    <ul className="grid grid-cols-1 gap-2 lg:grid-cols-2">
      {rows.map((category) => (
        <li key={category.id} className="flex flex-col gap-3 rounded-2xl bg-background p-3.5">
          <div>
            <p className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 text-[15px] leading-snug font-semibold [overflow-wrap:anywhere]">{category.name}</span>
              <span className="shrink-0 text-[13px] text-muted-foreground tabular-nums">{w.vouchers(category.vouchers)}</span>
            </p>
            <span aria-hidden className="mt-2 block h-2 overflow-hidden rounded-full bg-muted">{category.vouchers ? <span className="block h-full rounded-full bg-brand" style={{ width: `${Math.max(2, (category.vouchers / most) * 100)}%` }} /> : null}</span>
          </div>
          <div className="mt-auto flex flex-wrap gap-2">
            <Button variant="outline" className="h-11 px-4 max-sm:flex-1" onClick={() => show(category)}><Pencil />{w.rename}</Button>
            {category.is_active ? (
              <Button variant="ghost" className="h-11 px-4 max-sm:flex-1" onClick={() => setDeactivating(category)}><Archive />{w.deactivate}</Button>
            ) : (
              <Button variant="outline" className="h-11 px-4 max-sm:flex-1" disabled={pending} onClick={() => void setActive(category, true)}><RotateCcw />{w.reactivate}</Button>
            )}
          </div>
        </li>
      ))}
    </ul>
  );

  return (
    <div className="space-y-5">
      <PageHeader title={w.title} description={w.description} actions={<Button className={mainButton} onClick={() => show(null)}><Plus />{w.create}</Button>} />
      <GlanceCard icon={Tags} title={w.list} hint={w.listHint} value={String(active.length)} unit={w.active} width="all">
        {active.length ? list(active) : <Nothing icon={Tags}><b>{w.none}.</b> {w.noneSay}</Nothing>}
      </GlanceCard>
      {inactive.length ? <Fold icon={Archive} title={w.inactiveTitle(inactive.length)} hint={w.inactiveHint}>{list(inactive)}</Fold> : null}

      {formOpen ? <CategoryFormDialog open onOpenChange={setFormOpen} category={editing} onSaved={() => { toast.success(editing ? w.renamed : w.added); router.refresh(); }} /> : null}
      <ConfirmDialog
        open={deactivating !== null}
        onOpenChange={(next) => { if (!next) setDeactivating(null); }}
        title={w.deactivateTitle}
        description={deactivating ? w.deactivateSay(deactivating.name) : ""}
        confirmLabel={w.deactivate}
        destructive
        pending={pending}
        onConfirm={() => { if (deactivating) void setActive(deactivating, false); }}
      />
    </div>
  );
}
