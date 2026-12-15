-- Phase 81: the custodian's reviewed receipt lines decide the actual spending.
-- Before, a review whose lines added up to a different amount than the requester reported could be saved but never
-- approved (B-0087). Now saving the review makes its sum the liquidation's actual spending, so the lines and the
-- total always agree and approval goes through. The change is written to the audit log. Settlement rules still follow
-- the new amount: a reimbursement at the approval limit still needs the approver.
do $$
declare def text; fixed text;
begin
  select pg_get_functiondef('public.save_custodian_receipts(uuid,integer,jsonb)'::regprocedure) into def;
  fixed := replace(def,
    'update public.liquidations set receipt_review_revision=receipt_review_revision+1,receipt_reviewed_by=case when total=l.total_spent then auth.uid() else null end where id=p_id;',
    'if total<>l.total_spent then
  if n=0 then raise exception ''Add the receipt lines before saving the review''; end if;
  insert into public.audit_log(entity_type,entity_id,action,actor_id,old_data,new_data)
    values(''liquidations'',p_id,''update'',auth.uid(),jsonb_build_object(''total_spent'',l.total_spent),
      jsonb_build_object(''total_spent'',total,''reason'',''the reviewed receipt lines add up to this amount''));
 end if;
 update public.liquidations set total_spent=total,receipt_review_revision=receipt_review_revision+1,receipt_reviewed_by=auth.uid() where id=p_id;');
  if fixed = def then raise exception 'phase81: receipt review update was not found'; end if;
  execute fixed;
end $$;
