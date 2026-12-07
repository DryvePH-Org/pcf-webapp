-- Phase 74: a second budget request while the first advance is not yet liquidated.
--
--  * A person may have two advances out at once. Both count: cash released and not yet liquidated, and a request on
--    its way to cash (waiting for review or the approver, approved, or with a voucher not yet released).
--  * An advance past its 48-hour liquidation deadline still blocks every new request until its liquidation is
--    submitted.
--  * With nothing left to liquidate nothing changes: requests on their way alone do not block, as before.
--  * The rule stays in create_budget_request, so the website and Telegram follow it the same way.

-- The reason this person cannot request a budget now, or null when they can.
create function public.request_block_reason(p_user uuid) returns text
language plpgsql stable security definer set search_path = public as $$
declare late text; open_pcvs text[]; on_the_way integer;
begin
  select pcv_number into late from public.outstanding_liquidations_v
    where owner_id = p_user and overdue order by released_at limit 1;
  if found then
    return format('Your liquidation for voucher %s is overdue. Submit it before requesting another budget.', late);
  end if;
  select array_agg(pcv_number order by released_at) into open_pcvs from public.outstanding_liquidations_v where owner_id = p_user;
  if coalesce(cardinality(open_pcvs), 0) = 0 then return null; end if;
  if cardinality(open_pcvs) >= 2 then
    return format('You already have two advances not yet liquidated (vouchers %s and %s). Submit one of those liquidations before requesting another budget.',
      open_pcvs[1], open_pcvs[2]);
  end if;
  select count(*) into on_the_way from public.budget_requests r
    left join public.vouchers v on v.budget_request_id = r.id
    where r.requester_id = p_user
      and (r.status in ('submitted', 'awaiting_approver', 'approved')
        or (r.status = 'voucher_created' and v.released_at is null and v.status not in ('void', 'closed')));
  if on_the_way > 0 then
    return format('You already have voucher %s to liquidate and another request on its way. Submit that liquidation before requesting another budget.',
      open_pcvs[1]);
  end if;
  return null;
end $$;
revoke all on function public.request_block_reason(uuid) from public, anon, authenticated;

-- The same reason for the signed-in person, so the request page can show it before the form is filled in.
create function public.my_request_block() returns text
language sql stable security definer set search_path = public as $$
  select public.request_block_reason(auth.uid());
$$;
revoke all on function public.my_request_block() from public, anon;
grant execute on function public.my_request_block() to authenticated;

create or replace function public.create_budget_request(p_fund_id uuid, p_name text, p_amount numeric, p_purpose text)
returns uuid language plpgsql security definer set search_path = public as $$
declare blocked text;
begin
 perform 1 from public.profiles where id=auth.uid() and is_active for update;
 if not found then raise exception 'Sign in first'; end if;
 blocked := public.request_block_reason(auth.uid());
 if blocked is not null then raise exception '%', blocked; end if;
 return public.create_budget_request_before_deadlines(p_fund_id,p_name,p_amount,p_purpose);
end $$;
revoke all on function public.create_budget_request(uuid,text,numeric,text) from public,anon;
grant execute on function public.create_budget_request(uuid,text,numeric,text) to authenticated;
