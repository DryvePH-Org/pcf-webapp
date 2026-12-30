
// Words used on many pages: statuses, roles, money labels.
export const common = {
  roles: { admin: "Administrator", custodian: "Custodian", approver: "Approver", accounting: "Accounting", requester: "Requester" },
  liquidationStatus: { draft: "Draft — not submitted", submitted: "Awaiting custodian review", flagged: "Needs correction", approved: "Approved" } as Record<string, string>,
  requestStatus: {
    submitted: "Awaiting custodian review",
    awaiting_approver: "Awaiting approver",
    approved: "Approved — ready for voucher",
    rejected: "Rejected",
    cancelled: "Cancelled",
    voucher_created: "Voucher created",
  } as Record<string, string>,
  dialog: { cancel: "Cancel", confirm: "Confirm", working: "Working...", reason: "A reason is required." },
  fillingOut: "You are filling out",
};
