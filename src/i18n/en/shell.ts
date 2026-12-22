// The menus around every page (sidebar, bottom tabs, bell, update notice) and the notifications page.
export const shell = {
  appName: "Petty Cash",
  tagline: "Fund ledger",
  notifications: "Notifications",

  // menu entries by link, so the menu data keeps its shape; a missing entry shows the label in navigation.ts
  groups: { Operations: "Operations", Administration: "Administration" } as Record<string, string>,
  nav: {
    "/dashboard": "Dashboard",
    "/requests": "Budget requests",
    "/vouchers": "Vouchers",
    "/liquidations": "Liquidations",
    "/settlements": "Cash settlements",
    "/monitor": "Monitor",
    "/approvals": "Approvals",
    "/replenishments": "Replenishments",
    "/sheet-queue": "Sheet queue",
    "/accounting": "Accounting",
    "/funds": "Fund assignments",
    "/audit": "Audit trail",
    "/admin/users": "Users",
    "/admin/funds": "Funds",
    "/admin/categories": "Categories",
    "/admin/sheets": "Google Sheets",
    "/admin/notifications": "Notifications",
    "/admin/telegram": "Telegram",
    "/admin/receipt-backup": "Receipt backup",
    "/admin/data": "Data deletion",
  } as Record<string, string>,
  // the shorter words under the phone's bottom tabs
  navShort: {
    "/requests": "Requests",
    "/settlements": "Settle",
    "/replenishments": "Replenish",
    "/sheet-queue": "Queue",
    "/accounting": "Sheets",
    "/funds": "Funds",
  } as Record<string, string>,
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
};
