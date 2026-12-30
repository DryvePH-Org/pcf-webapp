import type { PartialMessages } from "@/i18n";
import type { vouchers as en } from "@/i18n/en/vouchers";

export const vouchers: PartialMessages<typeof en> = {
  newTitle: "Bagong voucher",
  newSay: "Itala ang pag-release ng cash. Chine-check ng app ang limit bago ilabas ang cash.",
  editTitle: (number: string) => `I-edit ang ${number}`,
  editSay: "Itama ang petsa, payee o particulars ng draft na ito.",
  back: "Mga cash advance",
  backToVoucher: "Bumalik sa voucher",

  noFund: "Wala pang naka-assign na fund",
  noFundSay: "Hilingin sa administrator na mag-assign ng fund sa iyo bago gumawa ng voucher.",
  setup: "May kailangan munang i-set up",
  setupSay: "Magdagdag muna ng aktibong fund bago gumawa ng voucher.",

  number: "Numero ng voucher",
  numberSay: "Ang susunod na numero ng fund na ito. Isulat ito sa papel na voucher; ito rin ang ilalagay sa Google Sheet.",
  numberKept: "Hindi nagbabago ang numero ng voucher na ito.",
  numberLater: "Magkakaroon ng numero kapag na-save.",
  loading: "Kinukuha…",

  who: "Voucher",
  whoSay: "Saang fund, kailan, at sino ang tatanggap ng cash.",
  fromRequest: "Galing sa request: hindi mapapalitan ang fund at payee.",
  fund: "Fund",
  date: "Petsa ng voucher",
  payee: "Payee",

  particulars: "Particulars",
  particularsSay: "Isang linya sa bawat paggagamitan ng cash.",
  line: (n: number) => `Particular ${n}`,
  amount: "Halaga (₱)",
  example: "Halimbawa: gas at toll sa delivery sa Makati",
  add: "Magdagdag ng particular",
  remove: "Tanggalin",
  lines: () => "linya",

  total: "Kabuuan",
  limit: (amount: string) => `Limit sa isang release: ${amount}`,
  within: "Pasok sa limit. Puwede itong i-release ng custodian.",
  above: "Lampas sa limit. Mag-request muna ng cash: ia-approve ito ng approver, saka puwedeng i-release.",
  requestFirst: "Mag-request ng cash",
  cleared: "Na-approve na ng approver ang request na ito.",

  saveDraft: "I-save bilang draft",
  saveChanges: "I-save ang mga binago",
  saving: "Sine-save…",
  saveRelease: "I-save at i-release ang cash",
  releaseQ: "Itala na na-release ang cash?",
  releaseBody: "Kumpirmahin na naibigay na ang cash sa nag-request. Mababawasan ang balanse ng fund.",
  releaseYes: "Kumpirmahin ang release",

  updated: "Na-update ang voucher",
  draftSaved: "Na-save ang draft ng voucher",
  released: "Naitala ang pag-release ng cash",
  onlyDraft: (why: string) => `Na-save ang voucher bilang draft. ${why}`,
  failed: "Hindi na-save ang voucher. Tingnan muna ang status nito bago subukan ulit.",
  errors: {
    "Particulars are required.": "Kailangan ang particulars.",
    "Keep each line under 300 characters.": "Hanggang 300 karakter lang bawat linya.",
    "Enter an amount greater than zero.": "Maglagay ng halagang mas mataas sa zero.",
    "Choose a fund.": "Pumili ng fund.",
    "Choose a valid voucher date.": "Pumili ng tamang petsa.",
    "Payee is required.": "Kailangan ang payee.",
    "Keep the payee under 120 characters.": "Hanggang 120 karakter lang ang payee.",
  },
};
