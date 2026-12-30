import type { Role } from "@/lib/permissions";

// The few steps each person does, in English and Tagalog: what the flow card on the dashboard shows. Short words,
// no rules or limits; the whole flow is on /flow.

export type Lang = "en" | "tl";
export type FlowStepText = { en: string; tl: string };

const REQUESTER: FlowStepText[] = [
  { en: "Request cash (website or a Telegram voice message)", tl: "Mag-request ng cash (website o voice message sa Telegram)" },
  { en: "Get the cash from the custodian", tl: "Kunin ang pera sa custodian" },
  { en: "Send your receipt photos within 48 hours", tl: "Ipadala ang litrato ng mga resibo sa loob ng 48 oras" },
  { en: "Return the change, or get your reimbursement", tl: "Isauli ang sukli, o kunin ang reimbursement mo" },
];

const CUSTODIAN: FlowStepText[] = [
  { en: "Check the request, change it if needed, then approve and release the cash", tl: "Suriin ang request, ayusin kung kailangan, tapos i-approve at ibigay ang pera" },
  { en: "The requester sends the receipts; the app reads them", tl: "Ipapadala ng requester ang mga resibo; babasahin ito ng app" },
  { en: "Double-check each receipt beside its photo, then approve", tl: "I-double check ang bawat resibo katabi ng litrato, tapos i-approve" },
  { en: "Record the change returned or the reimbursement paid", tl: "Itala ang isinauling sukli o ang binayarang reimbursement" },
  { en: "Bundle the finished vouchers and submit the replenishment", tl: "Ipunin ang mga tapos na voucher at i-submit ang replenishment" },
];

const APPROVER: FlowStepText[] = [
  { en: "Large amounts: approve or reject from Telegram", tl: "Malalaking halaga: i-approve o i-reject sa Telegram" },
  { en: "Review each finished advance: Approve or Flag", tl: "Suriin ang bawat tapos na advance: Approve o Flag" },
  { en: "Approve each replenishment within 24 hours", tl: "I-approve ang bawat replenishment sa loob ng 24 oras" },
  { en: "Watch every fund on Cash advances", tl: "Bantayan ang lahat ng fund sa Cash advances" },
];

const ACCOUNTING: FlowStepText[] = [
  { en: "Review and approve the replenishment", tl: "Suriin at i-approve ang replenishment" },
  { en: "The approver approves it (within 24 hours)", tl: "Ia-approve ito ng approver (sa loob ng 24 oras)" },
  { en: "The green marker is added to the sheet by itself", tl: "Kusang madadagdag ang berdeng marker sa sheet" },
  { en: "Hand the cash to the custodian and confirm it", tl: "Ibigay ang pera sa custodian at i-confirm ito" },
];

export const ROLE_FLOW: Record<Role, { title: FlowStepText; steps: FlowStepText[] }> = {
  requester: { title: { en: "Your part of a cash advance", tl: "Ang gagawin mo sa cash advance" }, steps: REQUESTER },
  custodian: { title: { en: "Your part as custodian", tl: "Ang gagawin mo bilang custodian" }, steps: CUSTODIAN },
  admin: { title: { en: "The custodian's part (you can do every step)", tl: "Ang gagawin ng custodian (kaya mong gawin lahat)" }, steps: CUSTODIAN },
  approver: { title: { en: "Your part as approver", tl: "Ang gagawin mo bilang approver" }, steps: APPROVER },
  accounting: { title: { en: "Your part in a replenishment", tl: "Ang gagawin mo sa replenishment" }, steps: ACCOUNTING },
};

// The two whole flows, for /flow.
export const WHOLE_FLOW: { key: "advance" | "replenish"; title: FlowStepText; steps: (FlowStepText & { who: FlowStepText; role?: Role })[] }[] = [
  {
    key: "advance",
    title: { en: "Cash advance", tl: "Cash advance" },
    steps: [
      { role: "requester", who: { en: "Requester", tl: "Requester" }, en: "Requests cash", tl: "Nagre-request ng cash" },
      { role: "custodian", who: { en: "Custodian", tl: "Custodian" }, en: "Checks it, approves and releases the cash in one tap", tl: "Chine-check, ina-approve at nire-release ang cash sa isang pindot" },
      { role: "requester", who: { en: "Requester", tl: "Requester" }, en: "Sends the receipt photos (website or Telegram)", tl: "Ipinapadala ang litrato ng resibo (website o Telegram)" },
      { role: "custodian", who: { en: "Custodian", tl: "Custodian" }, en: "Double-checks the receipts the app read, approves, records any change", tl: "Dina-double check ang nabasang resibo, ina-approve, itinatala ang sukli" },
      { role: "approver", who: { en: "Approver", tl: "Approver" }, en: "Reviews it at the end, without stopping anyone", tl: "Sinusuri sa dulo, nang walang pinapahinto" },
    ],
  },
  {
    key: "replenish",
    title: { en: "Replenishment", tl: "Replenishment" },
    steps: [
      { role: "custodian", who: { en: "Custodian", tl: "Custodian" }, en: "Bundles the finished vouchers and submits", tl: "Iniipon ang mga tapos na voucher at sinusubmit" },
      { role: "accounting", who: { en: "Accounting", tl: "Accounting" }, en: "Reviews and approves", tl: "Sinusuri at ina-approve" },
      { role: "approver", who: { en: "Approver", tl: "Approver" }, en: "Approves within 24 hours, from Telegram", tl: "Ina-approve sa loob ng 24 oras, sa Telegram" },
      { who: { en: "Grokbot", tl: "Grokbot" }, en: "Adds the replenishment's green marker to the Google Sheet by itself", tl: "Kusang idinadagdag ang berdeng marker ng replenishment sa Google Sheet" },
      { role: "accounting", who: { en: "Accounting", tl: "Accounting" }, en: "Hands over the cash; the fund is full again", tl: "Ibinibigay ang pera; puno ulit ang fund" },
    ],
  },
];

// Where a requester is: an advance still to liquidate means the receipts step, a request in progress the cash step.
export function requesterStep(state: { outstanding: boolean; openRequest: boolean }): number | null {
  if (state.outstanding) return 2;
  if (state.openRequest) return 1;
  return null;
}
