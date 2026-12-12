-- Phase 79: a person keeps their own pet settings, checked by the database. Fixtures roll back.
begin;
insert into auth.users(id,email) values
('98500000-0000-4000-8000-000000000001','one@pet.invalid'),
('98500000-0000-4000-8000-000000000002','two@pet.invalid');
insert into profiles(id,full_name,role) values
('98500000-0000-4000-8000-000000000001','Person One','requester'),
('98500000-0000-4000-8000-000000000002','Person Two','requester');

do $$
declare one constant uuid:='98500000-0000-4000-8000-000000000001'; two constant uuid:='98500000-0000-4000-8000-000000000002'; refused boolean;
begin
 assert (select pet from profiles where id=one)='{}'::jsonb,'everyone starts with the pet as it always was';

 perform set_config('request.jwt.claim.sub',one::text,true);
 perform set_my_pet('{"enabled":true,"species":"parrot","name":"Mochi","colors":{"fur":"#2a2a33","second":"#ffffff"},"pattern":"tabby","energy":"playful","chat":"never","size":"big","moves_off":["sneeze","box"]}');
 assert (select pet->>'name' = 'Mochi' and pet->>'species' = 'parrot' from profiles where id=one),'saved for the person';
 assert (select pet from profiles where id=two)='{}'::jsonb,'nobody else changes';
 perform set_my_pet('{"enabled":false}');
 assert (select pet->>'enabled' from profiles where id=one)='false','the pet can be turned off';

 refused:=false; begin perform set_my_pet('{"name":"<script>"}'); exception when others then refused:=true; end;
 assert refused,'no markup in the name';
 refused:=false; begin perform set_my_pet('{"name":"A very very long pet name"}'); exception when others then refused:=true; end;
 assert refused,'names stay short';
 refused:=false; begin perform set_my_pet('{"colors":{"fur":"red"}}'); exception when others then refused:=true; end;
 assert refused,'colors are #rrggbb';
 refused:=false; begin perform set_my_pet('{"species":"dragon"}'); exception when others then refused:=true; end;
 assert refused,'only the four pets';
 refused:=false; begin perform set_my_pet('{"pattern":"plaid"}'); exception when others then refused:=true; end;
 assert refused,'only the known patterns';
 refused:=false; begin perform set_my_pet('{"owner":"someone"}'); exception when others then refused:=true; end;
 assert refused,'only the known settings';
 refused:=false; begin update profiles set pet='{"chat":"always"}' where id=one; exception when others then refused:=true; end;
 assert refused,'a direct update is checked the same way';

 perform set_config('request.jwt.claim.sub','',true);
 refused:=false; begin perform set_my_pet('{}'); exception when others then refused:=true; end;
 assert refused,'signed in only';
 raise notice 'my-pet: all checks passed';
end $$;
rollback;
