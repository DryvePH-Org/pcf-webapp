// The menus around every page (sidebar, bottom tabs, bell, update notice) and the notifications page.
export const shell = {
  appName: "Petty Cash",
  tagline: "Fund ledger",
  notifications: "Notifications",

  // the menu: one entry for each job
  menu: {
    home: "Dashboard",
    advances: "Cash advances",
    mycash: "My cash advances",
    approvals: "Approvals",
    replenishments: "Replenishments",
    reports: "Accounting",
    sheets: "Sheet queue",
    funds: "Funds",
    history: "Audit trail",
    settings: "Settings",
  } as Record<string, string>,
  // shorter words under the phone's bottom bar
  menuShort: { advances: "Cash", mycash: "My cash", approvals: "Approvals", replenishments: "Replenish", sheets: "Queue", reports: "Sheets" } as Record<string, string>,
  // the pages inside an entry, by link (the tabs at the top); a missing one shows the label in navigation.ts
  nav: {
    "/advances": "Cash advances",
    "/funds": "Fund assignments",
    "/admin/funds": "Fund setup",
    "/admin/users": "Users",
    "/admin/categories": "Categories",
    "/admin/sheets": "Google Sheets",
    "/admin/notifications": "Notifications",
    "/admin/telegram": "Telegram",
    "/admin/receipt-backup": "Receipt backup",
    "/admin/data": "Data deletion",
  } as Record<string, string>,
  accent: {
    label: "Color of the app",
    names: { black: "Black and white", blue: "Blue", green: "Green", teal: "Teal", purple: "Purple", orange: "Orange" } as Record<string, string>,
  },
  theme: {
    label: "Light or dark",
    names: { light: "Light", dark: "Dark", auto: "Auto" } as Record<string, string>,
    toDark: "Switch to dark",
    toLight: "Switch to light",
  },
  primaryNav: "Primary",
  more: "More",
  moreHint: "Additional navigation links",
  newToSee: (n: number) => `${n} new to see`,
  waitingForYou: (n: number) => `${n} waiting for you`,
  dotWaiting: "waiting for you",
  dotNew: "new to see",

  // the bell
  unreadLabel: (n: number) => `Notifications, ${n} unread`,
  markAllRead: "Mark all read",
  loading: "Loading…",
  caughtUp: "You are all caught up.",
  seeAll: "See all notifications",

  // "a new version is ready"
  updateTitle: "A new version of the app is ready.",
  updateBody: "Finish what you are typing, then reload so everything keeps working. Liquidation drafts save themselves.",
  reloadNow: "Reload now",
  later: "Later",

  print: "Print",

  // the account menu's role switch and pet line
  switching: "Switching...",
  workingAs: (role: string) => `You are working as ${role}`,
  petOff: "off",

  // the notifications page
  notificationsHint: "Everything that needs you or changed on your work. Opening one marks it as read.",
  nothingYet: "Nothing yet",
  nothingYetHint: "You will see updates about your requests, vouchers and liquidations here.",
  newer: "Newer",
  older: "Older",
  pageOf: (page: number, pages: number) => `Page ${page} of ${pages}`,
  couldNotUpdate: "Could not update. Try again.",
  email: "Email",
  emailHint: "Choose which emails you get. In-app notifications are always on.",
  emailOff: "Email is not switched on yet. Your choices are saved and apply once it is.",
  emailActions: "Email me when something needs me",
  emailActionsHint: "A request or voucher to review, corrections to make, or your cash being ready. Account emails are always sent.",
  emailDigest: "Morning summary",
  emailDigestHint: "One short email at 8:00, only when something is waiting on you.",
  bellAlways: "The bell in the app always shows everything, whatever you choose here.",
  emailSaved: "Email settings saved",
  couldNotSave: "Could not save. Try again.",
  saving: "Saving…",
  saveEmail: "Save email settings",

  // the notifications page, by day
  listTitle: "Latest",
  listHint: "The ones marked New are not opened yet.",
  unreadUnit: "new",
  newPill: "New",
  show: "Show",
  all: "All",
  onlyNew: "New only",
  today: "Today",
  yesterday: "Yesterday",

  // How petty cash works
  flow: {
    title: "How petty cash works",
    say: "Every step of a cash advance and of a replenishment, and who does it.",
    yours: "your step",
    steps: "steps",
    advanceSay: "From the request until the money is settled.",
    replenishSay: "Putting back what was spent, so the fund is full again.",
    mineSay: "What you do, in order.",
    start: "Go to",
    rules: "Good to know",
    rulesSay: "The three rules that change what happens.",
    rule: [
      ["48 hours", "to send the receipts after the cash is released. After that the advance is late."],
      ["Above the limit", "of a fund for one release, the approver approves first. Below it, the custodian releases right away."],
      ["2 at most", "A person may request one more while one is open, as long as it is not late."],
    ] as [string, string][],
  },

  // the sign-in page
  login: {
    title: "Sign in",
    say: "Use the email and password your administrator gave you.",
    email: "Email",
    password: "Password",
    placeholder: "name@company.com",
    signIn: "Sign in",
    signingIn: "Signing in...",
    noAccount: "No account yet, or forgot your password? Ask your administrator.",
    head: "Every peso accounted for.",
    headSay: "From the request to the receipts, in one place.",
    steps: ["Request cash", "Release cash", "File liquidation", "Replenish"],
    errors: {
      invalid_credentials: "Unable to sign in. Check your email and password, or contact your administrator.",
      rate_limited: "Too many attempts. Wait a few minutes and try again.",
      unavailable: "Sign-in is temporarily unavailable. Try again in a moment.",
    },
  },
};
