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
