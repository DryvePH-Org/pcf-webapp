# Phase 77 rollout: MAD Docs, MAD Admin & Bank and MAD Selling bots

Three more funds, each with its own Grokbot and sheet, set up like the Buying, DRYVE and Operations bots.

| Fund | Sheet | Book | Voucher numbers | Next marker | Routine |
| --- | --- | --- | --- | --- | --- |
| MAD Docs (Hannah Libres) | `187vEl_ooBUpCFX1cS-Mv71e8fxw2iX_yoQRWwn4tDhs`, tab `PCF REPLENISHMENT #1` | `docs` | `DOC-0001` | `PCF REPLENISHMENT #4` | [GROKBOT_DOCS_ROUTINE.md](../GROKBOT_DOCS_ROUTINE.md) |
| MAD Admin & Bank (Elli Garcia) | `1TLF8ww0Fq91KbZOMvVyVfpc1ZpOStFmVDejZxMKARWo`, tab `PCF REPLENISHMENT #1` | `admin_bank` | `ADM-0001` | `PCF REPLENISHMENT #2` | [GROKBOT_ADMIN_BANK_ROUTINE.md](../GROKBOT_ADMIN_BANK_ROUTINE.md) |
| MAD Selling (Sweet Yapit) | `1z1T0-G2bQeB6guIiJbkPQiOGw78-LFxDzplBMcCiqQ4`, tab `REPLENISHMENT#15 - DECEMBER 2026` | `selling` | `SEL-0001`, written as `[SEL-0001] ...` in PARTICULARS | `REPLENISHMENT #16` | [GROKBOT_SELLING_ROUTINE.md](../GROKBOT_SELLING_ROUTINE.md) |

## Steps

1. **Share each sheet** with `admin.manilaautodisplay@gmail.com` as an **Editor** (the links are view-only today). Every bot run is blocked until this is done.
2. **Create the three Grokbot automations.** Paste the whole routine file into each one's saved instructions. Each automation gets its own webhook URL and secret.
3. **Server settings:** add the six values to `/opt/pcf/.env.runtime`, then restart the app (see the deploy notes):
   - `GROKBOT_DOCS_WEBHOOK_URL`, `GROKBOT_DOCS_WEBHOOK_SECRET`
   - `GROKBOT_ADMIN_BANK_WEBHOOK_URL`, `GROKBOT_ADMIN_BANK_WEBHOOK_SECRET`
   - `GROKBOT_SELLING_WEBHOOK_URL`, `GROKBOT_SELLING_WEBHOOK_SECRET`
4. **Migration** `20261213100000_phase77_mad_docs_admin_selling_grokbot_sheets.sql`: `supabase db push --linked`, check `supabase migration list --linked`, write the new `scripts/migration-fingerprint.py` value to `/opt/pcf/schema.sha256`, then `gh run rerun <id> --failed`.
5. **Funds:** create them in Admin → Funds, named with `Docs`, `Admin` and `Bank`, or `Selling`, for example `MAD PCF - Docs`, `MAD PCF - Admin & Bank`, `MAD PCF - Selling`. Those names get the letters `DOC`, `ADM` and `SEL`; any other name gets its initials. A fund that already exists under such a name and has no voucher yet was given its letters by the migration. Assign each fund's custodian.
6. **Workbooks:** in Admin → Google Sheets, assign each workbook its custodian and fund and enable it. Then press Refresh once per workbook and check the read: the balance, the expense rows and the tag list must match the sheet.
7. **First live run:** watch the first liquidation and the first replenishment of each fund in the Sheet queue and in the sheet.

## Sheet problems found on 2026-12-09

These were in the sheets before the bots. The bots never repair them.

- **Admin & Bank:** every tag total (`=SUMIF($C$8:$C$237,…,$N$8:$N$227)`) starts at row 8, so the ₱2,500 meal on row 7 is not in the tag totals. Q34 is an empty line in the tag list.
- **Selling:** `CE -PARKING AND TOLL` and `NCE - LICENSES AND PERMIY` are typed with a typo in the summary formulas, so those totals always show 0. The lower summary stops at row 43 (one line at row 33), `TOTAL DISBURSEMENT` (L49) stops at row 47, `CASH ON HAND` G55 shows `#REF!`, and the row 6 label still says `REPLENISHMENT #8`.
- **Docs:** the `TOTAL` in N87 adds only the current cycle and is retyped by hand each cycle.
- **Selling monthly tabs:** when staff open `REPLENISHMENT#16 - …`, the app must be changed to name the new tab (`targets.ts` and `grokbot_targets()`), or the bot keeps writing to the December tab.

## Choices made to match the current bots

- Green `#00FF00` marker rows, with no zero padding, in the column where staff type their own markers (B on Docs and Admin & Bank, D on Selling).
- Line numbers in column B continue across markers (staff restarted them at 1 after each marker; their rows are not renumbered).
