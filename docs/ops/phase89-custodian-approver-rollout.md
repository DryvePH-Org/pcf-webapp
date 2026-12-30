# Phase 89: a custodian who is also the approver of their fund

Migration: `20261230100000_phase89_custodian_is_fund_approver.sql`. It must be applied **before** the app is deployed: the
app reads the new column `fund_custodians.is_approver` when anybody signs in.

1. Apply the migration (`supabase db push --linked`), check it with `supabase migration list --linked`.
2. Put the new schema fingerprint on the server (`python3 scripts/migration-fingerprint.py`), then re-run the deploy.
3. As an administrator: **Fund assignments → Operations Parts & Repairs → Custodian and approver → Choose**, tick the
   person, save. The person must have the role Custodian and hold the fund.
4. Optional: remove the approver under **Assigned approver** if only the custodian should approve in this fund.
5. Watch the first replenishment: custodian prepares, Accounting approves, the custodian sees **Approve** on it.

Undo: the same button, untick, save. Nothing else changes; what was approved stays approved.
