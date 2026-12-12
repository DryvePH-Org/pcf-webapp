-- Phase 79: everyone can make the app's pet their own: a cat, a dog, a bunny or a parrot, renamed and recolored, with
-- the moves and chattiness they like, or turned off. The settings are kept on the person's profile so they follow
-- them to every device.
--
-- An empty object means the pet as it always was (Chewy, orange and white, on). The app fills in what is missing, so
-- a setting added later needs no data change. The check below keeps a hand-written update just as tidy as one made
-- through set_my_pet: known keys only, short text, colors as #rrggbb.

create function public.valid_pet(p jsonb) returns boolean
language sql immutable set search_path = public as $$
  select jsonb_typeof(p) = 'object'
    and pg_column_size(p) <= 2048
    and not exists (select 1 from jsonb_object_keys(p) k where k not in ('enabled','species','name','colors','pattern','energy','chat','size','moves_off'))
    and (not p ? 'enabled' or jsonb_typeof(p->'enabled') = 'boolean')
    and (not p ? 'species' or p->>'species' in ('cat','dog','bunny','parrot'))
    and (not p ? 'name' or (jsonb_typeof(p->'name') = 'string' and char_length(p->>'name') <= 20 and p->>'name' !~ '[\x01-\x1f\x7f<>]'))
    and (not p ? 'pattern' or p->>'pattern' in ('classic','solid','tabby'))
    and (not p ? 'energy' or p->>'energy' in ('calm','normal','playful'))
    and (not p ? 'chat' or p->>'chat' in ('often','sometimes','never'))
    and (not p ? 'size' or p->>'size' in ('normal','big'))
    and (not p ? 'colors' or (jsonb_typeof(p->'colors') = 'object'
      and not exists (select 1 from jsonb_each(p->'colors') c
        where c.key not in ('fur','second','eyes','outline') or jsonb_typeof(c.value) <> 'string' or c.value #>> '{}' !~ '^#[0-9a-f]{6}$')))
    and (not p ? 'moves_off' or (jsonb_typeof(p->'moves_off') = 'array' and jsonb_array_length(p->'moves_off') <= 40
      and not exists (select 1 from jsonb_array_elements(p->'moves_off') m where jsonb_typeof(m) <> 'string' or m #>> '{}' !~ '^[a-z]{2,20}$')));
$$;

alter table public.profiles add column pet jsonb not null default '{}'::jsonb;
alter table public.profiles add constraint profiles_pet_check check (public.valid_pet(pet));

-- A person saves their own pet; nobody else's.
create function public.set_my_pet(p_pet jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if not public.valid_pet(coalesce(p_pet, '{}'::jsonb)) then raise exception 'Those pet settings are not valid'; end if;
  update public.profiles set pet = coalesce(p_pet, '{}'::jsonb) where id = auth.uid();
end $$;
revoke execute on function public.set_my_pet(jsonb) from public, anon;
grant execute on function public.set_my_pet(jsonb) to authenticated, service_role;
