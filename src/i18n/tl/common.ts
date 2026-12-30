import type { PartialMessages } from "@/i18n";
import type { common as en } from "@/i18n/en/common";

export const common: PartialMessages<typeof en> = {
  roles: { admin: "Administrator", custodian: "Custodian", approver: "Approver", accounting: "Accounting", requester: "Requester" },
  liquidationStatus: { draft: "Draft — hindi pa naisu-submit", submitted: "Hinihintay ang review ng custodian", flagged: "Kailangang ayusin", approved: "Approved" },
  requestStatus: {
    submitted: "Hinihintay ang review ng custodian",
    awaiting_approver: "Hinihintay ang approver",
    approved: "Approved — puwede nang gawan ng voucher",
    rejected: "Hindi inaprubahan",
    cancelled: "Kinansela",
    voucher_created: "May voucher na",
  },
  dialog: { cancel: "Kanselahin", confirm: "I-confirm", working: "Sandali lang...", reason: "Kailangan ng dahilan." },
  fillingOut: "Pinupunan mo",
};
