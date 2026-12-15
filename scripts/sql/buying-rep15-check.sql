-- Read-only: the Buying fund's replenishments since marker #14 and which vouchers each one holds,
-- to settle where replenishment #15 starts. Run in the Supabase SQL editor (production). Changes nothing.
with book as (select * from public.sheet_workbooks where id = 'buying')
select jsonb_pretty(jsonb_build_object(
  'sheet_marker_counter', (select replenishment_sequence from book),
  'replenishments', (select jsonb_agg(jsonb_build_object(
      'request_no', r.request_no, 'status', r.status, 'total', r.total, 'created_at', r.created_at,
      'paid_at', r.paid_at,
      'sheet_marker', (select jsonb_build_object('number', o.payload->>'replenishment_number', 'status', o.status, 'at', o.created_at)
        from public.grokbot_operations o where o.replenishment_id = r.id order by o.created_at desc limit 1),
      'vouchers', (select jsonb_agg(v.pcv_number || ' ' || i.amount order by v.pcv_number)
        from public.replenishment_items i join public.vouchers v on v.id = i.voucher_id where i.replenishment_id = r.id))
      order by r.created_at)
    from public.replenishments r where r.fund_id = (select fund_id from book) and r.created_at >= '2026-11-25'),
  'vouchers_b0063_b0089', (select jsonb_agg(jsonb_build_object('voucher', v.pcv_number, 'status', v.status,
      'spent', l.total_spent, 'liquidation', l.status,
      'in_replenishment', (select request_no from public.replenishments where id = v.replenishment_id)) order by v.pcv_number)
    from public.vouchers v left join public.liquidations l on l.voucher_id = v.id
    where v.fund_id = (select fund_id from book) and v.pcv_number between 'B-0063' and 'B-0089')
)) as buying_rep15;
