# Phase 82 rollout: choose the vouchers of a replenishment, and fix Buying #15

What changes:
- **New replenishment:** the custodian ticks the vouchers the cash covers. Unticked ones wait for the next replenishment.
- **Take vouchers out:** the preparer can remove vouchers from a draft or submitted request. A submitted one goes back to draft.
- **Sent back after the marker:** when Accounting sends back an approved request whose green marker is already on the sheet, the request that replaces it keeps the same marker number. Grokbot moves that marker and changes its amount, instead of adding a second one.
- **Marker placement:** Grokbot puts every new marker directly under the last line it refills, even when newer lines are already below.
- **Early handover:** Accounting can record a handover day up to 90 days before the request was prepared, with a note.

Do the steps in this order. Step 5 must be finished before step 8.

## A. Deploy

1. Commit and push to `main` (Claude does this when you say so).
2. In a Terminal with `export SUPABASE_DB_PASSWORD=...`:
   ```bash
   supabase db push --linked
   ```
3. Check that it applied. Phases 80, 81 and 82 should all show as applied:
   ```bash
   supabase migration list --linked
   ```
4. Install the new fingerprint on the server:
   ```bash
   python3 scripts/migration-fingerprint.py
   ```
   Write the printed value to `/opt/pcf/schema.sha256` over `ssh root@76.13.221.143`.
5. Re-run the failed deploy:
   ```bash
   gh run rerun <run id> --failed
   ```

## B. Grokbot

6. Replace the saved instructions of all six Grokbots with their routine file. Each file now starts with **Routine version: 2026-12-17.1**:
   - `docs/GROKBOT_BUYING_ROUTINE.md`
   - `docs/GROKBOT_DRYVE_ROUTINE.md`
   - `docs/GROKBOT_OPERATIONS_ROUTINE.md`
   - `docs/GROKBOT_DOCS_ROUTINE.md`
   - `docs/GROKBOT_ADMIN_BANK_ROUTINE.md`
   - `docs/GROKBOT_SELLING_ROUTINE.md`
7. Put the Buying sheet back first. Send `docs/grokbot-messages/2026-12-15-revert-replenishment-15-move.md` to the **Buying** Grokbot, then check:
   - the green #15 marker is on row 226 with ₱32,879.50 and balance ₱37,710.00;
   - N218 is the formula `=SUM(N144:N204)` again, showing ₱29,715.50;
   - totals: IN ₱139,707.50, OUT ₱102,361.50, BALANCE ₱37,346.00.

## C. Fix REP-2026-0019 (Buying #15)

8. **Accounting** opens REP-2026-0019 and presses **Reject and release vouchers**. Suggested reason: "Accounting released ₱29,715.50 for B-0062 to B-0085; B-0074, B-0077 and B-0086 go to the next replenishment." The page then says green marker #15 stays on the sheet for the replacement.
9. **Custodian (Karen)** goes to Replenishments → **New replenishment** → Buying:
   - untick B-0074, B-0077, B-0086, B-0087, B-0088 and B-0089;
   - check that the total reads **₱29,715.50**;
   - press **Create draft**, then **Submit to accounting**.
10. **Accounting** approves, then the **Approver** approves. Grokbot then gets marker job #15. It moves the marker and changes its amount.
11. **Check the Buying sheet:**
    - The green #15 marker is directly under the last B-0085 line (row 205): ₱29,715.50, balance ₱40,000.00.
    - B-0077, B-0086 and B-0074 follow it, down to ₱36,836.00.
    - The ₱29,715.50 subtotal is still there.
    - B-0089 and B-0087 continue down to ₱34,546.00, and B-0088 ends at ₱34,182.00.
    - No old green row is left below.
    - Totals: IN ₱136,543.50, OUT ₱102,361.50, BALANCE ₱34,182.00.
12. **Accounting** presses **Confirm cash handed to custodian**:
    - amount ₱29,715.50;
    - the day the money was actually released;
    - a note, for example "Released before the request was made in the app". A note is needed because that day is before the request.
13. Press **Refresh now** on the Buying sheet page, and send the Grokbot report to Claude to double-check.

B-0074, B-0077, B-0086, B-0087, B-0088, B-0089 (and B-0082 once its liquidation is approved) are then ready for **#16**.

## From now on

When you create a replenishment, tick only the vouchers the cash covers. If a request is already approved and turns out wrong, Accounting rejects it and you prepare it again. The marker number and its place on the sheet follow automatically.
