import { z } from "zod";
import { isPositiveMoney, parseMoney } from "@/lib/money";
import { plateInText } from "@/lib/plate-in-text";
import { text } from "@/lib/validators/text";

export const liquidationLineSchema = z.object({
  id: z.uuid(),
  sheet_details: z
    .object({
      company: text({ max: 100 }).optional(),
      sheet_category: text({ max: 150 }).optional(),
      expense_date: z.iso.date().or(z.literal("")).optional(),
      supplier: text({ max: 300 }).optional(),
      receipt_number: text({ max: 300 }).optional(),
      plate: text({ max: 300 }).optional(),
      tin: text({ max: 300 }).optional(),
      address: text({ max: 300 }).optional(),
    })
    .optional(),
  particulars: text({ min: 1, max: 300 }),
  amount: z
    .string()
    .trim()
    .refine(
      isPositiveMoney,
      "Enter a positive amount with at most two decimals.",
    ),
  category_id: z.uuid().optional(),
  receipt_path: z.string().max(300).default(""),
  // up to 5 more pictures of the same receipt, kept beside the main one
  extra_photos: z.array(z.string().max(300)).max(5).default([]),
  no_receipt_reason: text({ max: 300 }).default(""),
});
export const saveLiquidationSchema = z
  .object({
    id: z.uuid(),
    // Optional while it is a draft; it is required to submit (see submitLiquidationSchema).
    department: text({ max: 100 }),
    filing_date: z.iso.date("Choose a valid filing date."),
    items: z.array(liquidationLineSchema).max(20),
    unspent_reason: text({ max: 300 }).default(""),
  })
  .refine(
    (value) =>
      value.items.reduce(
        (sum, item) => sum + (parseMoney(item.amount) ?? 0),
        0,
      ) <= 999999999999,
    { message: "The total is too large.", path: ["items"] },
  );
export const submitLiquidationSchema = saveLiquidationSchema
  .refine((value) => Boolean(value.department), {
    message: "Department is required.",
    path: ["department"],
  })
  .refine((value) => value.items.length > 0 || Boolean(value.unspent_reason), {
    message: "Explain why the advance was not spent.",
    path: ["unspent_reason"],
  })
  // The sheet has its own column for the plate: it must not hide in the particulars.
  .superRefine((value, ctx) => {
    value.items.forEach((item, index) => {
      const plate = plateInText(item.particulars);
      if (plate) {
        ctx.addIssue({
          code: "custom",
          path: ["items", index, "particulars"],
          message: `Particular ${index + 1} has a plate number (${plate}). Remove it from the particulars and put it in the Plate number field.`,
        });
      }
    });
  });
export const liquidationReviewSchema = z
  .object({
    id: z.uuid(),
    approve: z.boolean(),
    note: text({ max: 300 }).default(""),
  })
  .refine((value) => value.approve || Boolean(value.note), {
    message: "A reason is required when flagging liquidation.",
    path: ["note"],
  });
export const settlementSchema = z.object({
  id: z.uuid(),
  amount: z.string().refine(isPositiveMoney, "Enter the exact amount due."),
  note: text({ max: 300 }).default(""),
});
export type LiquidationFormValues = z.infer<typeof saveLiquidationSchema>;
export type LiquidationLine = z.infer<typeof liquidationLineSchema>;
