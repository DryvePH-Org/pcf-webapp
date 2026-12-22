# Phase 88 rollout: every replenishment opens its own Google Sheet tab

What changes: after Accounting and the approver approve, Grokbot copies the tab in use, names the copy after the
replenishment, empties it, and starts it with the balance forwarded and the replenished cash. New expenses go there from then on.
The old tab is not changed: written expenses stay in it, and no green marker is added.
How it looks for the staff: `docs/USER_GUIDE.md`, "Every replenishment has its own Google Sheet tab".

Phase 87 (Quick liquidation and language) is in the same working copy and goes out in the same `db push` unless it
was deployed before.

## Checked on the live database, 2026-12-22 (read only)

- The live tables, functions and access rules are the same as phase 86 in this project. Phases 87 and 88 are the only ones missing.
- Every saved Grokbot job points at one of the six known tabs, so the new rule on tabs accepts all of them.
- No liquidation or replenishment job is waiting, running or stuck.
- Every approved voucher that waits for a replenishment has the same amount in the app and in the saved copy of its sheet
  (Buying, DRYVE and Operations; MAD Docs has none yet).
- Buying's REP-2026-0021 waits for Accounting. Approved after the update, it opens the first new tab (#16). Approved before
  it, it gets a green marker in the old tab.
- The Buying sheet is read and saved, but the job then stops with "Could not save owned operation result": the database
  does not accept a report that large. This release fixes it.

People can keep working during the update. The database change takes less than a second. Until the app itself is updated,
approvals still produce the old green marker job. The app restarts once at the end of the deploy, so for a short moment a
page may not load: choose a quiet time, and ask people to save what they are typing.

## Before you start

1. No replenishment may be between the approver's approval and its Google Sheet step. Check the Sheet queue: it should have no
   replenishment waiting, running or needing attention.

## A. Grokbot first

The new routines still understand the old jobs, so they can go in before the app changes. The other way round,
a bot with the old routine is told to stop at a job it does not know, and that replenishment waits.

2. Replace the saved instructions of all six Grokbots with their routine file. Each starts with
   **Routine version: 2026-12-22.2**:
   - `docs/GROKBOT_BUYING_ROUTINE.md` (this also contains the bigger read limit, so
     `docs/grokbot-messages/2026-12-22-buying-read-limit.md` is not needed anymore)
   - `docs/GROKBOT_DRYVE_ROUTINE.md`
   - `docs/GROKBOT_OPERATIONS_ROUTINE.md`
   - `docs/GROKBOT_DOCS_ROUTINE.md`
   - `docs/GROKBOT_ADMIN_BANK_ROUTINE.md`
   - `docs/GROKBOT_SELLING_ROUTINE.md`
3. Ask each bot, and change nothing yet:

   > Which routine version do you have saved? Can your Google Sheets connection duplicate a tab inside this
   > spreadsheet (duplicateSheet), rename it and delete it again? Do not try it now, only answer.

   If a bot cannot duplicate a tab, stop here: its first replenishment would be blocked.

## B. Deploy

4. Commit and push to `main` (Claude does this when you say so).
5. In a Terminal with `export SUPABASE_DB_PASSWORD=...`:
   ```bash
   supabase db push --linked
   ```
6. Check that phase 88 (`20261222110000`) shows as applied:
   ```bash
   supabase migration list --linked
   ```
7. Get the new fingerprint and write the printed value to `/opt/pcf/schema.sha256` over `ssh root@76.13.221.143`:
   ```bash
   python3 scripts/migration-fingerprint.py
   ```
8. Re-run the failed deploy:
   ```bash
   gh run rerun <run id> --failed
   ```

## C. The first new tab

9. Start with one fund and approve only that replenishment. Buying's REP-2026-0021 is the first one due.
10. When the replenishment page says the tab is open, compare with the sheet:
    - the new tab has the right name and stands left of the old one;
    - balance forwarded = the last balance of the old tab;
    - the replenished amount and number are on the row under it;
    - the new tab has no expense lines yet, and the old tab is exactly as it was;
    - totals and summary of accounts on both tabs show no error, and the new one counts only its own rows.
11. Approve the other funds after that one is right.

## If something goes wrong

- **Blocked before anything was written** (wrong total, a tab with that name exists): fix what the message names, then
  press **Retry** in the Sheet queue.
- **Failed halfway:** the bot removes the tab it made. Read its report first; do not retry while a half-made tab is
  still there.
- **Do not rename the number in a tab title, and do not copy a tab by hand** for the next replenishment.
