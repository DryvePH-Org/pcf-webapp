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

The allowed sheets are listed in `src/lib/grokbot/targets.ts` and, for the database, in the `grokbot_targets()` SQL function. Adding a sheet means adding it in both places, giving it its own bot and routine, and opening it in `src/lib/sheets/open-books.ts`.

DRYVE PCF: spreadsheet `1N705j5lSHGXgjqgdj8vPSe3HbgNA1QXRd9RWzTPcCBQ`, tab `DRYVE PCF - NOV TO DEC 2026` (gid `1251133408`). The sheet has a COMPANY column that the custodian fills per expense line in receipt review, and an EXPENSE TYPE dropdown taken from its summary of accounts. TIN and receipt number are kept in the app and not written to this sheet. Replenishments are inline marker rows (`REPLENISHMENT #14`, and so on) in the same tab.

MAD PCF - DOCS (`187vEl_ooBUpCFX1cS-Mv71e8fxw2iX_yoQRWwn4tDhs`) and MAD PCF - ADMIN & BANK (`1TLF8ww0Fq91KbZOMvVyVfpc1ZpOStFmVDejZxMKARWo`) are copies of one template with the Operations B:O columns, one continuous tab `PCF REPLENISHMENT #1` each. Both tabs have the gid `178942171`, so a destination is always checked as the pair (spreadsheet, tab). Staff type their markers in column B; the bots continue that numbering (Docs next #4, Admin & Bank next #2) with the green marker. Voucher numbers are `DOC-0001` and `ADM-0001`.

MAD PCF - SELLING (`1z1T0-G2bQeB6guIiJbkPQiOGw78-LFxDzplBMcCiqQ4`, tab `REPLENISHMENT#15 - DECEMBER 2026`, gid `1264318836`) has columns A:M and no voucher column. The bot writes the voucher number at the start of PARTICULARS as `[SEL-0001] ...`, and the app reads it back from there. Its markers go in column D, starting at `REPLENISHMENT #16`. Staff open a new tab each month; the bot keeps writing to the tab named in `targets.ts` until the app is changed.

The current rollout edits MAD Buying, spreadsheet `1LJCbzcYSUQ0qiB5s_XA4-QkuecXSB-1P45nISZxsrEk`, ledger tab ID `1042918180`. Use the verified Google connection `admin.manilaautodisplay@gmail.com`. The audit tab ID is `2133354940`.

Custodian approval displays a bound preview of the reviewed expense lines. Confirmation records approval and a durable pending delivery. Grokbot receives the saved values, writes the expenses, verifies the result and returns an authenticated callback. A verified completion updates the saved sheet delivery report.

Accounting and independent Approver approval queue a green replenishment marker in the same continuous ledger. The sequence starts at #01. Cash handover uses the same replenishment identity.

Operations are dispatched serially. Each run claims a runner UUID before editing. Retries retain the operation identity and reconcile prior results. An uncertain webhook acknowledgement remains active for investigation. Read-only refreshes return a complete bounded snapshot to update the Buying dashboard mirror. Existing historical workbook data remains stored.

The settings page (**Google Sheets assignments**) sets only the custodian, the fund and whether Grokbot is on. The tab is fixed per fund (`targets.ts`) and only shown there.

Database note: for one day (22 December 2026) replenishments could open their own tab. No tab was ever opened. The app no longer asks for one (`p_new_tab` stays false), so `queue_grokbot_replenishment` queues green marker jobs; the table `grokbot_tabs` still holds the one tab of each fund, which `grokbot_targets()` reads. A tab that changes has to be changed there and in `targets.ts`.

Paste the full instructions in [GROKBOT_BUYING_ROUTINE.md](GROKBOT_BUYING_ROUTINE.md) into the bot's saved routine after changing the protocol. Review blocked, failed and uncertain jobs before retrying them.
