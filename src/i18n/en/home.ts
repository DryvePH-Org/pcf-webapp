// The Home page: one page for each role, understood in one look.
export const home = {
  hello: (name: string) => `Hello, ${name}`,
  say: {
    requester: "Your cash advances and liquidations.",
    custodian: "Your funds, and what is waiting for you.",
    approver: "Only the large ones need you.",
    accounting: "Replenishments to review, and where the money went.",
    admin: "All funds in one look.",
  } as Record<string, string>,

  // the solid card
  inBox: (amount: string) => `${amount} in the box`,
  inBoxShort: "in the box",
  outOf: (total: string, funds: number) => `Out of ${total} in ${funds} ${funds === 1 ? "fund" : "funds"}.`,
  low: (names: string[]) => `${names.join(" and ")} ${names.length === 1 ? "is" : "are"} running low.`,
  enough: "Enough for now.",
  withPeople: (amount: string) => `${amount} with people`,
  late: (n: number) => `${n} late ${n === 1 ? "liquidation" : "liquidations"}`,
  forYou: "for you",
  approvals: (n: number) => `${n} ${n === 1 ? "approval" : "approvals"} waiting`,
  approvalsSay: "Large amounts and replenishments.",
  nothingForYou: "Nothing waits for you",
  smallOnesGo: "Smaller amounts go ahead without you.",
  openApprovals: "Open approvals",
  openReplenishments: "Open replenishments",
  refills: (n: number) => `${n} ${n === 1 ? "replenishment" : "replenishments"} for you`,
  refillsSay: "Review the vouchers, or confirm that the cash was handed over.",
  noRefills: "New requests show here as soon as a custodian sends one.",

  // the cash this person is holding
  youHave: (amount: string) => `You have ${amount}`,
  hoursLeft: "hours left",
  hoursLate: "hours late",
  sendBy: (voucher: string, when: string) => `Voucher ${voucher}. Liquidate by ${when}.`,
  sendNow: (voucher: string) => `Voucher ${voucher}. The liquidation is late. Please file it now.`,
  keepGoing: "Continue liquidation",
  noCash: "No cash with you",
  noCashSay: "Nothing to liquidate. Request when you need cash.",
  withYou: "with you",
  ask: "Request cash",
  sendFirst: "Liquidate this first, then you can request again.",
  oneMore: "You can still request once more while this is open.",

  // do now
  doNow: "Do now",
  doNowHint: "Tap one to start.",
  toDo: "to do",
  countError: "Some counts could not be loaded. Refresh the page to try again.",
  rows: {
    requests: ["Review budget requests", "Approve or reject"],
    largeRequests: ["Approve large requests", "Above the limit of a fund"],
    toRelease: ["Release cash", "Approved, not yet released"],
    receipts: ["Review liquidations", "Paper against photo"],
    settlements: ["Record cash settlements", "Cash return or reimbursement"],
    flagged: ["Fix a flagged voucher", "The approver wants another look"],
    vouchersToApprove: ["Approve large vouchers", "Before the cash is released"],
    extraToApprove: ["Approve a reimbursement", "The whole cost is large"],
    releasesToSee: ["Review released vouchers", "Nobody waits for this"],
    replenishmentsToCheck: ["Review a replenishment", "Then it goes to the approver"],
    replenishmentsToApprove: ["Approve a replenishment", "Within 24 hours"],
    cashToHandOver: ["Hand over the cash", "Approved, waiting for you"],
  } as Record<string, [string, string]>,
  takeBack: (amount: string) => `Cash return ${amount}`,
  payOut: (amount: string) => `Reimburse ${amount}`,
  takeAndPay: (back: string, out: string) => `Cash return ${back}, reimburse ${out}`,

  // where the money is
  money: "Where the money is",
  moneyHint: "The parts add up to the full fund.",
  parts: { box: "In the box", people: "With people", spent: "Spent, to replenish", onTheWay: "Replenishment on the way" },
  fullFund: "Full fund",
  shouldHold: "Cash you should be holding",
  shouldBeHeld: "Cash that should be in the box",

  // late receipts
  lateTitle: "Late liquidations",
  lateHint: "Cash released more than 48 hours ago.",
  nobodyLate: "Nobody is late.",
  people: (n: number) => (n === 1 ? "advance" : "advances"),
  lateBy: (age: string) => `Late, ${age}`,
  andMore: (n: number) => `And ${n} more`,

  // my requests
  mine: "My requests",
  mineHint: "And who has each one now.",
  noneMine: "Nothing open. Request when you need cash.",
  allMine: "See all my requests",
  spent: (amount: string) => `Spent so far ${amount}`,

  // months and history
  months: "Cash out each month",
  monthsHint: "All vouchers with cash released, by month.",
  inMonth: (month: string) => `in ${month}`,
  latest: "Latest changes",
  latestHint: "Who did what.",
  seeHistory: "See the whole history",
  noHistory: "Nothing yet.",
  system: "The app",

  wholeFlow: "See the whole flow",
  how: "How this works",
};
