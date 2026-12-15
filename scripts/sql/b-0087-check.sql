-- Read-only: everything the app holds for liquidation B-0087, to find where the 390 went.
-- Run in the Supabase SQL editor (production). Changes nothing.
with l as (select * from public.liquidations where pcv_number = 'B-0087')
select jsonb_pretty(jsonb_build_object(
  'liquidation', (select jsonb_build_object('status', status, 'amount_received', amount_received, 'total_spent', total_spent,
      'review_revision', receipt_review_revision, 'review_saved', receipt_reviewed_by is not null,
      'filed_by_someone_else', filed_by is not null and filed_by <> owner_id, 'updated_at', updated_at) from l),
  'requester_lines', (select jsonb_agg(jsonb_build_object('pos', i.position, 'particulars', i.particulars, 'amount', i.amount) order by i.position)
      from public.liquidation_items i join l on l.id = i.liquidation_id),
  'custodian_review_lines', (select jsonb_agg(jsonb_build_object('pos', r.position, 'particulars', r.particulars, 'amount', r.amount) order by r.position)
      from public.liquidation_receipt_lines r join l on l.id = r.liquidation_id),
  'history', (select jsonb_agg(jsonb_build_object('revision', h.revision, 'status', h.status, 'at', h.created_at, 'note', h.review_note,
      'lines', (select jsonb_agg(jsonb_build_object('particulars', x->>'particulars', 'amount', x->>'amount')) from jsonb_array_elements(coalesce(h.payload->'items', '[]'::jsonb)) x))
      order by h.revision) from public.liquidation_revisions h join l on l.id = h.liquidation_id),
  'settlement', (select jsonb_build_object('kind', s.kind, 'amount', s.amount) from public.cash_settlements s join l on l.id = s.liquidation_id),
  'telegram_lines', (select jsonb_agg(jsonb_build_object('particulars', t.particulars, 'amount', t.amount, 'read_amount', t.read_amount, 'at', t.created_at) order by t.created_at)
      from public.telegram_liq_lines t join public.telegram_liq_drafts d on d.id = t.draft_id join l on l.id = d.liquidation_id),
  'sheet_rows', (select jsonb_agg(jsonb_build_object('row', e.source_row, 'particulars', e.particulars, 'amount', e.amount))
      from public.sheet_expenses e where e.voucher ilike '%0087%'),
  'sheet_edits', (select jsonb_agg(jsonb_build_object('kind', g.kind, 'summary', g.summary, 'app', g.app_value, 'sheet', g.sheet_value))
      from public.sheet_edit_log g join l on l.id = g.liquidation_id)
)) as b_0087;
