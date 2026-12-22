# Google Sheets automation

The webapp uses one Grokbot per spreadsheet for Google Sheets operations, each with its own webhook URL and secret (server-only settings):

| Sheet | Webhook URL | Secret | Routine |
| --- | --- | --- | --- |
| MAD Buying | `GROKBOT_WEBHOOK_URL` | `GROKBOT_WEBHOOK_SECRET` | [GROKBOT_BUYING_ROUTINE.md](GROKBOT_BUYING_ROUTINE.md) |
| DRYVE PCF | `GROKBOT_DRYVE_WEBHOOK_URL` | `GROKBOT_DRYVE_WEBHOOK_SECRET` | [GROKBOT_DRYVE_ROUTINE.md](GROKBOT_DRYVE_ROUTINE.md) |
| MAD Operations (Parts & Repairs) | `GROKBOT_OPERATIONS_WEBHOOK_URL` | `GROKBOT_OPERATIONS_WEBHOOK_SECRET` | [GROKBOT_OPERATIONS_ROUTINE.md](GROKBOT_OPERATIONS_ROUTINE.md) |
| MAD PCF - DOCS | `GROKBOT_DOCS_WEBHOOK_URL` | `GROKBOT_DOCS_WEBHOOK_SECRET` | [GROKBOT_DOCS_ROUTINE.md](GROKBOT_DOCS_ROUTINE.md) |
| MAD PCF - ADMIN & BANK | `GROKBOT_ADMIN_BANK_WEBHOOK_URL` | `GROKBOT_ADMIN_BANK_WEBHOOK_SECRET` | [GROKBOT_ADMIN_BANK_ROUTINE.md](GROKBOT_ADMIN_BANK_ROUTINE.md) |
| MAD PCF - SELLING | `GROKBOT_SELLING_WEBHOOK_URL` | `GROKBOT_SELLING_WEBHOOK_SECRET` | [GROKBOT_SELLING_ROUTINE.md](GROKBOT_SELLING_ROUTINE.md) |

Since phase 88 every approved replenishment opens a new tab in the fund's spreadsheet. The table `grokbot_tabs` lists every tab the app knows and which one is in use; `grokbot_targets()` returns the tabs in use, and `src/lib/grokbot/tabs.ts` reads them in the app. `src/lib/grokbot/targets.ts` holds what stays the same for a fund (spreadsheet, bot, routine) and its first tab. The bot reports the ID of the tab it opened; `follow_replenishment_tab()` then makes it the tab in use and points the jobs that are not written yet at it. Rollout: [ops/phase88-new-tab-rollout.md](ops/phase88-new-tab-rollout.md).

The allowed spreadsheets are listed in `src/lib/grokbot/targets.ts` and, for the database, seeded in `grokbot_tabs`. Adding a sheet means adding it in both places, giving it its own bot and routine, and opening it in `src/lib/sheets/open-books.ts`.

DRYVE PCF: spreadsheet `1N705j5lSHGXgjqgdj8vPSe3HbgNA1QXRd9RWzTPcCBQ`, tab `DRYVE PCF - NOV TO DEC 2026` (gid `1251133408`). The sheet has a COMPANY column that the custodian fills per expense line in receipt review, and an EXPENSE TYPE dropdown taken from its summary of accounts. TIN and receipt number are kept in the app and not written to this sheet. Up to #15 replenishments are marker rows in that first tab; from #16 each has its own tab.

MAD PCF - DOCS (`187vEl_ooBUpCFX1cS-Mv71e8fxw2iX_yoQRWwn4tDhs`) and MAD PCF - ADMIN & BANK (`1TLF8ww0Fq91KbZOMvVyVfpc1ZpOStFmVDejZxMKARWo`) are copies of one template with the Operations B:O columns, first tab `PCF REPLENISHMENT #1` each. Both tabs have the gid `178942171`, so a destination is always checked as the pair (spreadsheet, tab). Staff typed their markers in column B; the bots continue that numbering (Docs next #4, Admin & Bank next #2) with a tab for each. Voucher numbers are `DOC-0001` and `ADM-0001`.

MAD PCF - SELLING (`1z1T0-G2bQeB6guIiJbkPQiOGw78-LFxDzplBMcCiqQ4`, tab `REPLENISHMENT#15 - DECEMBER 2026`, gid `1264318836`) has 13 columns (DATE to BALANCE) and no voucher column. Staff added an empty column A in December 2026, so the bot finds every column by its header. The bot writes the voucher number at the start of PARTICULARS as `[SEL-0001] ...`, and the app reads it back from there. Its next tab is `REPLENISHMENT#16 - …`; staff no longer open tabs by hand.

The current rollout edits MAD Buying, spreadsheet `1LJCbzcYSUQ0qiB5s_XA4-QkuecXSB-1P45nISZxsrEk`, ledger tab ID `1042918180`. Use the verified Google connection `admin.manilaautodisplay@gmail.com`. The audit tab ID is `2133354940`.

Custodian approval displays a bound preview of the reviewed expense lines. Confirmation records approval and a durable pending delivery. Grokbot receives the saved values, writes the expenses, verifies the result and returns an authenticated callback. A verified completion updates the saved sheet delivery report.

Accounting and independent Approver approval queue the new tab of that replenishment. The payload names its title (`new_tab`), the vouchers it pays back (`covered_vouchers`) and the tabs their lines are in (`covered_tabs`). Written lines never move. One tab at a time is opened per spreadsheet; the next replenishment follows by itself. Cash handover uses the same replenishment identity.

Operations are dispatched serially. Each run claims a runner UUID before editing. Retries retain the operation identity and reconcile prior results. An uncertain webhook acknowledgement remains active for investigation. Read-only refreshes return a complete bounded snapshot to update the Buying dashboard mirror. Existing historical workbook data remains stored.

The settings page (**Google Sheets assignments**) sets only the custodian, the fund and whether Grokbot is on. The current tab is shown there and follows the fund's replenishments by itself. The old simulation button was removed: it only worked on an empty Buying ledger.

Paste the full instructions in [GROKBOT_BUYING_ROUTINE.md](GROKBOT_BUYING_ROUTINE.md) into the bot's saved routine after changing the protocol. Review blocked, failed and uncertain jobs before retrying them.
