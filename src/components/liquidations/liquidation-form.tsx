"use client";

import { formatDate } from "@/lib/dates";
import { ReceiptAttachment } from "./receipt-attachment";
import { MAX_EXTRA_PICTURES, MorePictures } from "./more-pictures";
import { applyShared, deriveShared, ownAfterEdit, type PlateAccess } from "@/lib/plate-sharing";
import { cleanPlate, plateInText, withoutPlate } from "@/lib/plate-in-text";
import { useEffect, useRef, useState } from "react";
import { usePending } from "@/lib/use-single-flight";
import { useRouter } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { celebrate } from "@/components/chewy/celebrate";
import { saveLiquidation } from "@/actions/liquidations";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { ActionBar } from "@/components/shared/action-bar";
import { MoneyText } from "@/components/shared/money-text";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { openLiquidationReceipt, uploadLiquidationReceipt } from "@/lib/liquidation-receipts";
import { FormModeBanner } from "@/components/shared/form-mode-banner";
import { NaButton } from "@/components/shared/na-button";
import { OptionSelect } from "@/components/shared/option-select";
import { parseMoney } from "@/lib/money";
import { browserStore, clearBackup, normalizeForm, restorable, saveBackup } from "@/lib/liquidation-backup";
import {
  saveLiquidationSchema,
  submitLiquidationSchema,
  type LiquidationFormValues,
  type LiquidationLine,
} from "@/lib/validators/liquidation";

const plateAccess: PlateAccess<LiquidationLine> = {
  get: (line) => line.sheet_details?.plate ?? "",
  set: (line, plate) => ({ ...line, sheet_details: { ...line.sheet_details, plate } }),
};

function spentOf(form: LiquidationFormValues) {
  return form.items.reduce((sum, item) => sum + (parseMoney(item.amount) ?? 0), 0);
}

export function LiquidationForm({
  initial,
  received,
  employeeName,
  departments = [],
}: {
  initial: LiquidationFormValues;
  received: string;
  employeeName: string;
  // departments already in use, this person's first (the last one they used is already filled in)
  departments?: string[];
}) {
  const router = useRouter();
  const [form, setForm] = useState(initial);
  const [pending, setPending, isBusy] = usePending();
  const [uploading, setUploading] = useState<string | null>(null);
  // What is typed here is also saved by itself (to the server, and on this device), because the page can reload
  // on its own, for example when a phone comes back from the camera.
  // One plate number for the whole liquidation, typed once; a particular with a different plate keeps its own.
  const [sharedPlate, setSharedPlate] = useState(() => deriveShared(initial.items, plateAccess).shared);
  const [ownPlate, setOwnPlate] = useState<string[]>(() => deriveShared(initial.items, plateAccess).own);
  // Department: a choice from the list, or typed when it is not there yet.
  const listed = (value: string) => departments.some((name) => name.toUpperCase() === value.trim().toUpperCase());
  const [typingDepartment, setTypingDepartment] = useState(() => departments.length === 0 || (initial.department.trim() !== "" && !listed(initial.department)));
  const savedRef = useRef(initial);
  // what the custodian sees: the amount last saved to the app
  const [savedSpent, setSavedSpent] = useState(() => spentOf(initial));
  const hydrated = useRef(false);
  const [restored, setRestored] = useState(false);
  const [auto, setAuto] = useState<"idle" | "saving" | "saved" | "kept">("idle");
  // why the latest changes are not in the app yet (shown on every screen size: a phone hid it, see B-0087)
  const [keptReason, setKeptReason] = useState("");
  const [autoAt, setAutoAt] = useState("");
  useEffect(() => {
    // after the first paint, so the page and the browser agree on what was drawn
    const timer = setTimeout(() => {
      const back = restorable(browserStore(), initial);
      if (back) {
        setForm(back);
        const again = deriveShared(back.items, plateAccess);
        setSharedPlate(again.shared);
        setOwnPlate(again.own);
        setRestored(true);
      }
    }, 0);
    return () => clearTimeout(timer);
    // only when the form first opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!hydrated.current) {
      hydrated.current = true;
      return;
    }
    if (normalizeForm(form) === normalizeForm(savedRef.current)) clearBackup(browserStore(), form.id);
    else saveBackup(browserStore(), form, savedRef.current);
  }, [form]);
  useEffect(() => {
    if (normalizeForm(form) === normalizeForm(savedRef.current)) return;
    const timer = setTimeout(async () => {
      if (isBusy() || uploading !== null) return;
      const parsed = saveLiquidationSchema.safeParse(form);
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        const [field, index] = issue.path;
        setKeptReason(field === "items" && typeof index === "number" ? `Line ${index + 1}: ${issue.message}` : issue.message);
        setAuto("kept");
        return;
      }
      setAuto("saving");
      try {
        const result = await saveLiquidation(parsed.data, false, true);
        if (!result.ok) {
          setKeptReason(result.error);
          setAuto("kept");
          return;
        }
        setKeptReason("");
        savedRef.current = form;
        setSavedSpent(spentOf(form));
        setAuto("saved");
        setAutoAt(new Date().toLocaleTimeString("en-PH", { hour: "numeric", minute: "2-digit" }));
        clearBackup(browserStore(), form.id);
      } catch {
        setKeptReason("The app could not be reached.");
        setAuto("kept");
      }
    }, 1500);
    return () => clearTimeout(timer);
  }, [form, uploading, isBusy]);
  const [uploadFailed, setUploadFailed] = useState<Record<string, string>>({});
  const clearFailed = (lineId: string) =>
    setUploadFailed((current) => {
      const next = { ...current };
      delete next[lineId];
      return next;
    });
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState("");
  const [errorField, setErrorField] = useState<string | null>(null);
  const errorBox = useRef<HTMLDivElement>(null);
  const disabled = pending || uploading !== null;
  const spent = form.items.reduce(
    (sum, item) => sum + (parseMoney(item.amount) ?? 0),
    0,
  );
  const difference = (parseMoney(received) ?? 0) - spent;
  function updateLine(index: number, patch: Partial<LiquidationLine>) {
    setForm((current) => ({
      ...current,
      items: current.items.map((item, i) =>
        i === index ? { ...item, ...patch } : item,
      ),
    }));
  }
  function changeSharedPlate(plate: string) {
    setSharedPlate(plate);
    setForm((current) => ({ ...current, items: applyShared(current.items, plate, ownPlate, plateAccess) }));
  }
  function changeLinePlate(index: number, plate: string) {
    const id = form.items[index].id;
    setOwnPlate((current) => ownAfterEdit(current, id, plate, sharedPlate));
    updateLine(index, { sheet_details: { plate } });
  }
  // A plate typed in the particulars goes to the line's Plate number field (unless that already has one).
  function movePlate(index: number, found: string) {
    const item = form.items[index];
    const plate = cleanPlate(found);
    if (!(item.sheet_details?.plate ?? "").trim()) changeLinePlate(index, plate);
    updateLine(index, { particulars: withoutPlate(item.particulars, found) });
  }
  // The buttons are at the bottom of a long form and the message used to appear at the top, out of sight, so
  // the buttons looked dead. Say it in a toast, put it beside the field, and bring it into view.
  function showError(message: string, path: PropertyKey[] = []) {
    const [field, index] = path;
    setError(message);
    setErrorField(typeof field === "string" ? field : null);
    toast.error(message);
    requestAnimationFrame(() => {
      const line = field === "items" && typeof index === "number" ? form.items[index] : undefined;
      const input = field === "department"
        ? document.getElementById("liquidation-department")
        : line && path[2] === "particulars" ? document.getElementById(`particulars-${line.id}`) : null;
      if (input) {
        input.scrollIntoView({ behavior: "smooth", block: "center" });
        input.focus({ preventScroll: true });
      } else errorBox.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
  }
  async function save(submit: boolean) {
    const parsed = (
      submit ? submitLiquidationSchema : saveLiquidationSchema
    ).safeParse(form);
    if (!parsed.success) {
      showError(parsed.error.issues[0].message, parsed.error.issues[0].path);
      return;
    }
    if (isBusy()) return;
    setPending(true);
    setError("");
    setErrorField(null);
    try {
      const result = await saveLiquidation(parsed.data, submit);
      if (!result.ok) {
        // Close the confirmation so the reason is not hidden behind it.
        setConfirm(false);
        showError(result.error);
        return;
      }
      savedRef.current = form;
      setSavedSpent(spentOf(form));
      clearBackup(browserStore(), form.id);
      if (submit) celebrate("Submitted to the custodian");
      else toast.success("Liquidation draft saved");
      setConfirm(false);
      router.refresh();
    } catch {
      setConfirm(false);
      setError("Could not save the liquidation. If the app was updated while this page was open, reload the page: what you typed is kept on this device. Then try again.");
    } finally {
      setPending(false);
    }
  }
  function reviewSubmission() {
    const parsed = submitLiquidationSchema.safeParse(form);
    if (!parsed.success) {
      showError(parsed.error.issues[0].message, parsed.error.issues[0].path);
      return;
    }
    setError("");
    setErrorField(null);
    setConfirm(true);
  }
  return (
    <Card className="overflow-visible print:hidden">
      <CardHeader>
        <CardTitle>Requester liquidation</CardTitle>
      </CardHeader>
      <CardContent>
        {restored ? (
          <Alert className="mb-5">
            <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
              <span>The page reloaded, so we brought back what you were typing, receipts included.</span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setForm(initial);
                  const again = deriveShared(initial.items, plateAccess);
                  setSharedPlate(again.shared);
                  setOwnPlate(again.own);
                  savedRef.current = initial;
                  setSavedSpent(spentOf(initial));
                  clearBackup(browserStore(), initial.id);
                  setRestored(false);
                }}
              >
                Start over from the saved version
              </Button>
            </AlertDescription>
          </Alert>
        ) : null}
        <FormModeBanner
          title="Liquidation form"
          hint="Enter what you actually spent. Nothing goes to your custodian until you press Submit for review."
          className="mb-5"
        />
        <form
          className="space-y-5"
          onSubmit={(event) => {
            event.preventDefault();
            void save(false);
          }}
        >
          <p className="text-sm text-muted-foreground">
            Enter the actual amounts and attach any receipts you have.
          </p>
          {error ? (
            <div ref={errorBox}>
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            </div>
          ) : null}
          <fieldset disabled={disabled} className="min-w-0 space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="liquidation-name">Name</Label>
                <Input id="liquidation-name" value={employeeName} readOnly />
              </div>
              <div className="space-y-2">
                <p className="text-sm font-medium">Filing date</p>
                <p className="rounded-md bg-muted px-3 py-2 text-sm">
                  {formatDate(initial.filing_date)}
                </p>
                <p className="text-xs text-muted-foreground">
                  Fixed when this form was created.
                </p>
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="liquidation-department">Department <span className="font-normal text-muted-foreground">(needed to submit)</span></Label>
                {typingDepartment ? (
                  <>
                    <Input
                      id="liquidation-department"
                      maxLength={100}
                      value={form.department}
                      placeholder="Type your department"
                      aria-invalid={errorField === "department"}
                      onChange={(event) =>
                        setForm({ ...form, department: event.target.value })
                      }
                    />
                    {departments.length ? (
                      <button
                        type="button"
                        className="tap-link text-xs underline underline-offset-4"
                        onClick={() => {
                          setTypingDepartment(false);
                          if (!listed(form.department)) setForm({ ...form, department: "" });
                        }}
                      >
                        Choose from the list instead
                      </button>
                    ) : null}
                  </>
                ) : (
                  <OptionSelect
                    id="liquidation-department"
                    value={departments.find((name) => name.toUpperCase() === form.department.trim().toUpperCase()) ?? ""}
                    options={[
                      ...(form.department.trim() ? [] : [{ value: "", label: "Choose your department" }]),
                      ...departments.map((name) => ({ value: name, label: name })),
                      { value: "__other", label: "Other (type it)" },
                    ]}
                    onValueChange={(value) => {
                      if (value === "__other") {
                        setTypingDepartment(true);
                        setForm({ ...form, department: "" });
                        requestAnimationFrame(() => document.getElementById("liquidation-department")?.focus());
                      } else setForm({ ...form, department: value });
                    }}
                  />
                )}
                {errorField === "department" ? (
                  <p className="text-sm text-destructive">{error}</p>
                ) : null}
              </div>
            </div>
            <div className="space-y-2 rounded-lg border bg-muted/30 p-4 sm:col-span-2">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="liquidation-plate">Plate number for all particulars <span className="font-normal text-muted-foreground">(optional)</span></Label>
                <NaButton value={sharedPlate} onChange={changeSharedPlate} />
              </div>
              <Input
                id="liquidation-plate"
                maxLength={300}
                value={sharedPlate}
                onChange={(event) => changeSharedPlate(event.target.value)}
              />
              <p className="text-xs text-muted-foreground" aria-live="polite">
                {form.items.length === 0
                  ? "Type it once and it is filled in on every particular."
                  : ownPlate.length
                    ? `Filled in on ${form.items.length - ownPlate.length} of ${form.items.length} particulars. ${ownPlate.length === 1 ? "One has its own plate" : `${ownPlate.length} have their own plates`}. Change a plate inside a particular when it is different.`
                    : `Filled in on all ${form.items.length} particulars. If one particular has a different plate, change it there and it keeps its own.`}
              </p>
            </div>
            {form.items.map((item, index) => (
              <div key={item.id} className="space-y-4 rounded-lg border p-4">
                <div className="flex justify-between gap-2">
                  <h3 className="font-medium">Particular {index + 1}</h3>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      setForm({
                        ...form,
                        items: form.items.filter((_, i) => i !== index),
                      })
                    }
                  >
                    <Trash2 />
                    Remove
                  </Button>
                </div>
                <div className="space-y-2">
                  <Label htmlFor={`particulars-${item.id}`}>Particulars</Label>
                  <Textarea
                    id={`particulars-${item.id}`}
                    maxLength={300}
                    value={item.particulars}
                    aria-describedby={plateInText(item.particulars) ? `particulars-plate-${item.id}` : undefined}
                    onChange={(event) =>
                      updateLine(index, { particulars: event.target.value })
                    }
                  />
                  {(() => {
                    const found = plateInText(item.particulars);
                    if (!found) return null;
                    const current = (item.sheet_details?.plate ?? "").trim();
                    return (
                      <div id={`particulars-plate-${item.id}`} className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-amber-100 px-3 py-2 text-sm text-amber-950 dark:bg-amber-950 dark:text-amber-100" role="status">
                        <span>
                          This looks like a plate number: <b>{found}</b>. Plate numbers go in the Plate number field, not the particulars.
                        </span>
                        <Button type="button" size="sm" variant="outline" onClick={() => movePlate(index, found)}>
                          {current ? "Remove it from here" : "Move it to Plate number"}
                        </Button>
                      </div>
                    );
                  })()}
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor={`amount-${item.id}`}>Amount actually spent (₱)</Label>
                    <Input
                      id={`amount-${item.id}`}
                      inputMode="decimal"
                      maxLength={13}
                      className="text-right tabular-nums"
                      placeholder="0.00"
                      value={item.amount}
                      onChange={(event) =>
                        updateLine(index, { amount: event.target.value })
                      }
                    />
                  </div>
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <Label htmlFor={`plate-${item.id}`}>
                        Plate number (optional)
                      </Label>
                      <NaButton
                        value={item.sheet_details?.plate ?? ""}
                        onChange={(plate) => changeLinePlate(index, plate)}
                      />
                    </div>
                    <Input
                      id={`plate-${item.id}`}
                      maxLength={300}
                      value={item.sheet_details?.plate ?? ""}
                      onChange={(event) => changeLinePlate(index, event.target.value)}
                    />
                    {ownPlate.includes(item.id) && sharedPlate.trim() ? (
                      <button
                        type="button"
                        className="tap-link text-xs underline underline-offset-4"
                        onClick={() => changeLinePlate(index, sharedPlate)}
                      >
                        Use the plate above ({sharedPlate})
                      </button>
                    ) : null}
                  </div>
                </div>
                <ReceiptAttachment
                  id={`receipt-${item.id}`}
                  attached={Boolean(item.receipt_path)}
                  uploading={uploading === item.id}
                  failed={uploadFailed[item.id] ?? null}
                  onView={() =>
                    void openLiquidationReceipt(
                      item.receipt_path,
                      previews[item.id],
                    ).catch((problem) =>
                      toast.error(
                        problem instanceof Error
                          ? problem.message
                          : "Could not open the attachment.",
                      ),
                    )
                  }
                  onRemove={() => {
                    clearFailed(item.id);
                    // the next picture becomes the main one, so nothing else is lost
                    const [next, ...rest] = item.extra_photos;
                    updateLine(index, { receipt_path: next ?? "", extra_photos: rest });
                  }}
                  onChoose={async (file) => {
                    setUploading(item.id);
                    setError("");
                    clearFailed(item.id);
                    try {
                      const path = await uploadLiquidationReceipt(
                        file,
                        form.id,
                        item.id,
                      );
                      updateLine(index, {
                        receipt_path: path,
                        no_receipt_reason: "",
                      });
                      setPreviews((current) => ({
                        ...current,
                        [item.id]: URL.createObjectURL(file),
                      }));
                    } catch (problem) {
                      const message =
                        problem instanceof Error
                          ? problem.message
                          : "Upload failed.";
                      setUploadFailed((current) => ({
                        ...current,
                        [item.id]: message,
                      }));
                      setError(message);
                    } finally {
                      setUploading(null);
                    }
                  }}
                />
                {item.receipt_path ? (
                  <MorePictures
                    id={`more-${item.id}`}
                    paths={item.extra_photos}
                    busy={uploading === item.id}
                    disabled={disabled}
                    onView={(path) =>
                      void openLiquidationReceipt(path, previews[path]).catch((problem) =>
                        toast.error(problem instanceof Error ? problem.message : "Could not open the picture."),
                      )
                    }
                    onRemove={(path) =>
                      updateLine(index, { extra_photos: item.extra_photos.filter((other) => other !== path) })
                    }
                    onAdd={async (files) => {
                      const room = MAX_EXTRA_PICTURES - item.extra_photos.length;
                      if (files.length > room) toast.message(`Only ${room} more can be added to this line. The rest were skipped.`);
                      setUploading(item.id);
                      setError("");
                      clearFailed(item.id);
                      const added: string[] = [];
                      try {
                        for (const file of files.slice(0, room)) {
                          const path = await uploadLiquidationReceipt(file, form.id, item.id);
                          added.push(path);
                          setPreviews((current) => ({ ...current, [path]: URL.createObjectURL(file) }));
                        }
                      } catch (problem) {
                        const message = problem instanceof Error ? problem.message : "Upload failed.";
                        setUploadFailed((current) => ({ ...current, [item.id]: message }));
                        setError(message);
                      } finally {
                        // keep whatever did upload, even if a later one failed
                        if (added.length)
                          setForm((current) => ({
                            ...current,
                            items: current.items.map((line) =>
                              line.id === item.id ? { ...line, extra_photos: [...line.extra_photos, ...added] } : line,
                            ),
                          }));
                        setUploading(null);
                      }
                    }}
                  />
                ) : null}
                {!item.receipt_path && (
                  <div className="space-y-2">
                    <Label htmlFor={`receipt-note-${item.id}`}>
                      Why is there no receipt? (optional)
                    </Label>
                    <Input
                      id={`receipt-note-${item.id}`}
                      maxLength={300}
                      value={item.no_receipt_reason}
                      onChange={(event) =>
                        updateLine(index, {
                          no_receipt_reason: event.target.value,
                        })
                      }
                    />
                  </div>
                )}
              </div>
            ))}
            <Button
              type="button"
              variant="outline"
              disabled={form.items.length >= 20}
              onClick={() =>
                setForm({
                  ...form,
                  items: [
                    ...form.items,
                    {
                      id: crypto.randomUUID(),
                      particulars: "",
                      amount: "",
                      receipt_path: "",
                      extra_photos: [],
                      no_receipt_reason: "",
                      sheet_details: { plate: sharedPlate },
                    },
                  ],
                })
              }
            >
              <Plus />
              Add particular
            </Button>
            {form.items.length === 0 ? (
              <div className="space-y-2">
                <Label htmlFor="unspent-reason">
                  Why was the budget not spent?
                </Label>
                <Textarea
                  id="unspent-reason"
                  maxLength={300}
                  value={form.unspent_reason}
                  onChange={(event) =>
                    setForm({ ...form, unspent_reason: event.target.value })
                  }
                />
              </div>
            ) : null}
          </fieldset>
          <ActionBar className="space-y-3 sm:space-y-4">
            <dl className="grid grid-cols-3 gap-2 sm:gap-3">
              {[
                ["Amount received", received],
                ["Amount spent", spent / 100],
                [
                  difference >= 0 ? "Amount to return" : "Reimbursement due",
                  Math.abs(difference) / 100,
                ],
              ].map(([label, value]) => (
                <div key={label} className="min-w-0">
                  <dt className="truncate text-xs text-muted-foreground">{label}</dt>
                  <dd className="text-sm font-semibold sm:text-base">
                    <MoneyText value={value} />
                  </dd>
                </div>
              ))}
            </dl>
            {auto === "kept" ? (
              <p role="status" aria-live="polite" className="text-xs text-amber-700 dark:text-amber-400">
                Not saved to the app yet: {keptReason || "a line is still incomplete."} The app still shows{" "}
                <MoneyText value={savedSpent / 100} /> spent until this is fixed. What you typed is kept on this device.
              </p>
            ) : (
              <p role="status" aria-live="polite" className="hidden text-xs text-muted-foreground sm:block">
                {auto === "saving"
                  ? "Saving…"
                  : auto === "saved"
                    ? `Saved automatically at ${autoAt}. You can leave and come back to it.`
                    : "Your work is saved automatically as you type."}
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="submit" variant="outline" disabled={disabled}>
                {pending ? "Saving…" : "Save draft"}
              </Button>
              <Button
                type="button"
                disabled={disabled}
                onClick={reviewSubmission}
              >
                Submit for review
              </Button>
            </div>
          </ActionBar>
          <ConfirmDialog
            open={confirm}
            onOpenChange={setConfirm}
            title="Submit liquidation?"
            description="Confirm the amounts and any attached receipts before sending them to your custodian."
            confirmLabel="Submit for review"
            pending={pending}
            onConfirm={() => void save(true)}
          />
        </form>
      </CardContent>
    </Card>
  );
}
