-- Phase 83: Accounting confirms a cash handover without writing a reason.
--
-- The owner decided (2026-12-15) that no reason is asked when the cash came before the request was prepared, or when
-- the amount handed over differs from the approved one. The day and the amount are still recorded, and both stay in
-- the audit log; the day still cannot be in the future or more than 90 days before the request.
-- p_note stays in the signature so callers do not change; it is kept only when one is sent.

create or replace function public.close_replenishment_with_handover(p_id uuid, p_on date, p_amount numeric, p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare r public.replenishments; today date := (now() at time zone 'Asia/Manila')::date; note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  perform public.require_role(array['accounting', 'admin']::public.user_role[]);
  select * into r from public.replenishments where id = p_id for update;
  if not found then raise exception 'Replenishment not found'; end if;
  if p_on is null then raise exception 'Enter the day the cash was handed over'; end if;
  if p_on > today then raise exception 'The handover day cannot be in the future'; end if;
  if p_on < (r.created_at at time zone 'Asia/Manila')::date - 90 then
    raise exception 'The handover day cannot be more than 90 days before this replenishment was prepared';
  end if;
  if p_amount is null or p_amount <= 0 or p_amount <> round(p_amount, 2) or p_amount > 9999999999.99 then
    raise exception 'Enter the amount handed over, greater than zero with at most two decimals';
  end if;
  update public.replenishments set handed_over_on = p_on, handed_over_amount = p_amount, handover_note = note where id = p_id;
  -- the same closing as before (approver approved, vouchers closed, who and when recorded)
  perform public.close_replenishment(p_id);
end $$;
