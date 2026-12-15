import { z } from "zod";

import { text } from "@/lib/validators/text";

export const replenishmentIdSchema = z.uuid();

export const createReplenishmentSchema = z.object({
  fund_id: z.uuid("Choose a fund."),
  // The vouchers this request refills; the rest wait for the next replenishment.
  voucher_ids: z.array(z.uuid()).min(1, "Choose at least one voucher.").max(100, "A replenishment holds at most 100 vouchers."),
});

export const removeReplenishmentVouchersSchema = z.object({
  replenishment_id: z.uuid(),
  voucher_ids: z.array(z.uuid()).min(1, "Choose the vouchers to take out."),
});

export type CreateReplenishmentValues = z.infer<
  typeof createReplenishmentSchema
>;

export const replenishmentReviewSchema = z
  .object({
    replenishment_id: z.uuid(),
    approve: z.boolean(),
    note: text({ max: 300, multiline: true, tooLongMessage: "Keep the note under 300 characters." }),
  })
  .refine((value) => value.approve || value.note.length > 0, {
    message: "Explain why this replenishment is being rejected.",
    path: ["note"],
  });

export type ReplenishmentReviewValues = z.infer<
  typeof replenishmentReviewSchema
>;
