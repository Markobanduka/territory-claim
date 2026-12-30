-- Places each player has collected gems from. A place pays once, for good.
create table public.finds (
  user_id text not null default (auth.jwt() ->> 'sub'),
  id text not null check (length(id) <= 32),
  name text not null check (length(name) <= 300),
  kind text not null check (length(kind) <= 32),
  gems integer not null check (gems between 0 and 100),
  lng double precision not null,
  lat double precision not null,
  found_at bigint not null,
  about text check (length(about) <= 1000),
  page bigint, -- the Wikipedia article that text came from
  version bigint not null default nextval('public.sync_version'),
  primary key (user_id, id)
);
create index finds_version on public.finds (user_id, version);

alter table public.finds enable row level security;
create policy "read own" on public.finds for select to authenticated using ((select auth.jwt() ->> 'sub') = user_id);
create policy "add own" on public.finds for insert to authenticated with check ((select auth.jwt() ->> 'sub') = user_id);

-- Sending the same find again changes nothing. Returns how many of the given places are stored.
create function public.save_finds(p_player text, p_finds jsonb) returns integer
language plpgsql security invoker set search_path = '' as $$
begin
  perform public.begin_upload(p_player);
  insert into public.finds (user_id, id, name, kind, gems, lng, lat, found_at, about, page)
    select p_player, f.id, f.name, f.kind, f.gems, f.lng, f.lat, f.found_at, f.about, f.page
    from jsonb_to_recordset(p_finds) as f(id text, name text, kind text, gems integer, lng double precision, lat double precision, found_at bigint, about text, page bigint)
    on conflict do nothing;
  return (
    select count(*) from public.finds t
    where t.user_id = p_player and t.id in (select f.id from jsonb_to_recordset(p_finds) as f(id text))
  );
end $$;

revoke all on public.finds from anon, authenticated;
revoke execute on function public.save_finds(text, jsonb) from public, anon;
grant select, insert on public.finds to authenticated;
grant execute on function public.save_finds(text, jsonb) to authenticated;
