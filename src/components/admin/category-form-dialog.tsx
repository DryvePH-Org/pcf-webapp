"use client";

import { useState } from "react";
import { usePending } from "@/lib/use-single-flight";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

import { createCategory, renameCategory } from "@/actions/categories";
import type { CategoryRow } from "@/components/admin/types";
import { ResponsiveDialog } from "@/components/shared/responsive-dialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useMessages } from "@/i18n/client";
import {
  createCategorySchema,
  type CategoryFormValues,
} from "@/lib/validators/category";

export function CategoryFormDialog({
  open,
  onOpenChange,
  category,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  category: CategoryRow | null;
  onSaved: () => void;
}) {
  const words = useMessages().settings;
  const w = words.categories;
  const form = useForm<CategoryFormValues>({
    resolver: zodResolver(createCategorySchema),
    defaultValues: { name: category?.name ?? "" },
  });
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitting, setSubmitting, isBusy] = usePending();

  async function onSubmit(values: CategoryFormValues) {
    if (isBusy()) return;
    setSubmitting(true);
    setServerError(null);
    const result = category
      ? await renameCategory({ id: category.id, name: values.name })
      : await createCategory({ name: values.name });
    setSubmitting(false);

    if (!result.ok) {
      setServerError(result.error);
      if (result.fieldErrors?.name) {
        form.setError("name", { message: result.fieldErrors.name[0] });
      }
      return;
    }

    onOpenChange(false);
    onSaved();
  }

  const wrong = form.formState.errors.name?.message;
  return (
    <ResponsiveDialog open={open} onOpenChange={onOpenChange} title={category ? w.renameTitle : w.newTitle} description={category ? w.renameSay : w.newSay}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="category-name">{w.name}</Label>
          <Input id="category-name" maxLength={60} placeholder={w.example} className="h-12 text-base md:text-[15px]" {...form.register("name")} aria-invalid={Boolean(wrong)} />
          {wrong ? <p className="text-[13px] text-destructive">{words.errors[wrong] ?? wrong}</p> : null}
        </div>
        {serverError ? <Alert variant="destructive"><AlertDescription>{serverError}</AlertDescription></Alert> : null}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" className="h-12 px-5 text-[15px]" onClick={() => onOpenChange(false)} disabled={submitting}>{words.cancel}</Button>
          <Button type="submit" className="h-12 px-6 text-[15px]" disabled={submitting}>{submitting ? words.saving : category ? w.rename : w.add}</Button>
        </div>
      </form>
    </ResponsiveDialog>
  );
}
