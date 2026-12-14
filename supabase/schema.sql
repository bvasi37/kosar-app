-- Bevásárlólista app: teljes séma. Egyszer futtasd le a Supabase SQL Editorban.

create table public.households (
  id uuid primary key default gen_random_uuid(),
  invite_code text not null unique default upper(substr(replace(gen_random_uuid()::text,'-',''),1,10)),
  created_at timestamptz not null default now()
);
create table public.members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  household_id uuid not null references public.households(id) on delete cascade,
  display_name text not null check (length(trim(display_name)) between 1 and 40)
);
create table public.lists (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 80),
  emoji text not null default '📝',
  kind text not null check (kind in ('weekly','home','hygiene','other')),
  created_by uuid,
  created_at timestamptz not null default now(),
  unique (id, household_id)
);
-- A három fő részből háztartásonként pontosan egy van; 'other' listából bármennyi.
create unique index one_fixed_list on public.lists(household_id, kind) where kind <> 'other';
create table public.items (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null,
  list_id uuid not null,
  name text not null check (length(trim(name)) between 1 and 120),
  qty numeric not null default 1 check (qty > 0),
  unit text not null default 'db',
  category text not null default 'Egyéb',
  checked boolean not null default false,
  added_by uuid,
  source text not null default 'app' check (source in ('app','api')),
  created_at timestamptz not null default now(),
  foreign key (list_id, household_id) references public.lists(id, household_id) on delete cascade
);
create table public.history (
  id bigint generated always as identity primary key,
  household_id uuid not null references public.households(id) on delete cascade,
  name text not null, unit text not null, category text not null,
  kind text not null, bought_at timestamptz not null default now()
);
create table public.api_keys (
  household_id uuid primary key references public.households(id) on delete cascade,
  key_hash text not null unique
);

create function public.my_household() returns uuid
language sql stable security definer set search_path = '' as
$$ select household_id from public.members where user_id = auth.uid() $$;

alter table public.households enable row level security;
alter table public.members enable row level security;
alter table public.lists enable row level security;
alter table public.items enable row level security;
alter table public.history enable row level security;
alter table public.api_keys enable row level security;

create policy h_read on public.households for select to authenticated using (id = public.my_household());
create policy m_read on public.members for select to authenticated using (household_id = public.my_household());
create policy m_update on public.members for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy l_all on public.lists for all to authenticated
  using (household_id = public.my_household()) with check (household_id = public.my_household());
create policy i_all on public.items for all to authenticated
  using (household_id = public.my_household()) with check (household_id = public.my_household());
create policy y_read on public.history for select to authenticated using (household_id = public.my_household());

revoke all on public.households, public.members, public.lists, public.items, public.history, public.api_keys from anon, authenticated;
grant select on public.households, public.members, public.history to authenticated;
grant update (display_name) on public.members to authenticated;
grant select, insert, update, delete on public.lists, public.items to authenticated;

create function public.create_household(p_name text) returns void
language plpgsql security definer set search_path = '' as $$
declare h uuid;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  insert into public.households default values returning id into h;
  insert into public.members(user_id, household_id, display_name) values (auth.uid(), h, trim(p_name));
  insert into public.lists(household_id, name, emoji, kind, created_by)
    values (h, 'Heti bevásárlás', '🛒', 'weekly', auth.uid()),
           (h, 'Lakás', '🛋️', 'home', auth.uid()),
           (h, 'Higiénia', '🧴', 'hygiene', auth.uid());
end $$;

create function public.join_household(p_code text, p_name text) returns void
language plpgsql security definer set search_path = '' as $$
declare h uuid;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  select id into h from public.households where invite_code = upper(trim(p_code));
  if h is null then raise exception 'invalid_code'; end if;
  insert into public.members(user_id, household_id, display_name) values (auth.uid(), h, trim(p_name));
end $$;

-- Csak a képernyőn látott pipált tételeket törli, és megjegyzi őket a "Gyakran vett" ajánlóhoz.
create function public.clear_checked(p_ids uuid[]) returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  with gone as (
    delete from public.items i using public.lists l
    where i.list_id = l.id and i.id = any(p_ids) and i.checked
      and i.household_id = public.my_household()
    returning i.household_id, i.name, i.unit, i.category, l.kind
  )
  insert into public.history(household_id, name, unit, category, kind)
    select household_id, name, unit, category, kind from gone;
  get diagnostics n = row_count;
  return n;
end $$;

create function public.create_api_key() returns text
language plpgsql security definer set search_path = '' as $$
declare k text; h uuid := public.my_household();
begin
  if h is null then raise exception 'not_authenticated'; end if;
  k := 'bl_' || replace(gen_random_uuid()::text,'-','') || replace(gen_random_uuid()::text,'-','');
  insert into public.api_keys(household_id, key_hash)
    values (h, encode(sha256(convert_to(k,'UTF8')),'hex'))
    on conflict (household_id) do update set key_hash = excluded.key_hash;
  return k;
end $$;

-- n8n belépési pont. Az API kulcs azonosítja a háztartást.
-- replace: a korábbi, API-ból jött, még nem pipált tételeket lecseréli (újraküldés nem dupláz).
-- append:  hozzáad; azonos név + egység esetén a mennyiséget összeadja.
create function public.ingest_food_items(p_key text, p_mode text, p_items jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare h uuid; l uuid; r record; n integer := 0;
begin
  select household_id into h from public.api_keys
    where key_hash = encode(sha256(convert_to(coalesce(p_key,''),'UTF8')),'hex');
  if h is null then raise exception 'invalid_key'; end if;
  if p_mode not in ('replace','append') then raise exception 'invalid_mode'; end if;
  perform 1 from public.households where id = h for update;

  select id into l from public.lists where household_id = h and kind = 'weekly';

  if p_mode = 'replace' then
    delete from public.items where list_id = l and source = 'api' and not checked;
  end if;

  for r in
    select min(trim(x.name)) as name, x.unit, sum(x.qty) as qty, min(x.category) as category
    from (select name, coalesce(nullif(trim(unit),''),'db') as unit, coalesce(qty,1) as qty,
                 coalesce(nullif(trim(category),''),'Egyéb') as category
          from jsonb_to_recordset(p_items) as j(name text, qty numeric, unit text, category text)) x
    group by lower(trim(x.name)), x.unit
  loop
    if p_mode = 'replace' then
      -- ami már ki van pipálva, azt nem tesszük fel újra
      continue when exists (select 1 from public.items where list_id = l and source = 'api' and checked
        and lower(name) = lower(r.name) and unit = r.unit);
    else
      update public.items set qty = qty + r.qty where id = (
        select id from public.items where list_id = l and not checked
          and lower(name) = lower(r.name) and unit = r.unit limit 1);
      if found then n := n + 1; continue; end if;
    end if;
    insert into public.items(household_id, list_id, name, qty, unit, category, source)
      values (h, l, r.name, r.qty, r.unit, r.category, 'api');
    n := n + 1;
  end loop;
  return jsonb_build_object('list_id', l, 'written', n);
end $$;

revoke execute on function public.my_household(), public.create_household(text), public.join_household(text,text),
  public.clear_checked(uuid[]), public.create_api_key(), public.ingest_food_items(text,text,jsonb) from public, anon, authenticated;
grant execute on function public.my_household(), public.create_household(text), public.join_household(text,text),
  public.clear_checked(uuid[]), public.create_api_key() to authenticated;
grant execute on function public.ingest_food_items(text,text,jsonb) to anon;

alter publication supabase_realtime add table public.lists, public.items, public.members;

-- Push értesítések: eszközönként egy feliratkozás, plusz a küldéshez használt kulcspár.
create table public.push_subscriptions (
  endpoint text primary key check (endpoint like 'https://%'),
  user_id uuid not null references auth.users(id) on delete cascade,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
-- A kulcspárt a notify függvény hozza létre első használatkor. Csak a szerver olvashatja.
create table public.push_config (
  id integer primary key check (id = 1),
  public_key text not null,
  private_key text not null
);
alter table public.push_subscriptions enable row level security;
alter table public.push_config enable row level security;
revoke all on public.push_subscriptions, public.push_config from anon, authenticated;
grant select, insert, update, delete on public.push_subscriptions, public.push_config to service_role;

-- Ha ugyanazon a telefonon más lép be, az eszköz átkerül hozzá.
create function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if public.my_household() is null then raise exception 'not_authenticated'; end if;
  insert into public.push_subscriptions(endpoint, user_id, p256dh, auth)
    values (p_endpoint, auth.uid(), p_p256dh, p_auth)
    on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth;
end $$;

create function public.delete_push_subscription(p_endpoint text) returns void
language sql security definer set search_path = '' as
$$ delete from public.push_subscriptions where endpoint = p_endpoint and user_id = auth.uid() $$;

revoke execute on function public.save_push_subscription(text,text,text), public.delete_push_subscription(text) from public, anon, authenticated;
grant execute on function public.save_push_subscription(text,text,text), public.delete_push_subscription(text) to authenticated;
-- A notify függvény (service_role) olvassa a tagokat és tételeket.
grant select on public.members, public.items, public.lists to service_role;
