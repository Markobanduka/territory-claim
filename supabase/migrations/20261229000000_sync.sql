-- Every player's walks and painted ground. Players are Clerk accounts: their id is the token's "sub".

create sequence public.sync_version;

create table public.walks (
  user_id text not null default (auth.jwt() ->> 'sub'),
  id text not null check (length(id) <= 64),
  started_at bigint not null,
  ended_at bigint not null,
  metres double precision not null check (metres >= 0),
  area_m2 double precision not null check (area_m2 >= 0),
  version bigint not null default nextval('public.sync_version'),
  primary key (user_id, id)
);

-- The GPS readings of a walk, as [time, lng, lat, accuracy]. Deleted after 30 days.
create table public.walk_tracks (
  user_id text not null default (auth.jwt() ->> 'sub'),
  walk_id text not null,
  readings jsonb not null check (jsonb_typeof(readings) = 'array'),
  uploaded_at timestamptz not null default now(),
  primary key (user_id, walk_id),
  foreign key (user_id, walk_id) references public.walks (user_id, id) on delete cascade
);

create table public.painted_squares (
  user_id text not null default (auth.jwt() ->> 'sub'),
  x integer not null,
  y integer not null,
  paths text not null,
  area_m2 double precision not null check (area_m2 >= 0),
  version bigint not null default nextval('public.sync_version'),
  primary key (user_id, x, y)
);

create index walks_version on public.walks (user_id, version);
create index painted_squares_version on public.painted_squares (user_id, version);
create index walk_tracks_uploaded_at on public.walk_tracks (uploaded_at);

alter table public.walks enable row level security;
alter table public.walk_tracks enable row level security;
alter table public.painted_squares enable row level security;

create policy "read own" on public.walks for select to authenticated using ((select auth.jwt() ->> 'sub') = user_id);
create policy "add own" on public.walks for insert to authenticated with check ((select auth.jwt() ->> 'sub') = user_id);
create policy "read own" on public.walk_tracks for select to authenticated using ((select auth.jwt() ->> 'sub') = user_id);
create policy "add own" on public.walk_tracks for insert to authenticated with check ((select auth.jwt() ->> 'sub') = user_id);
create policy "read own" on public.painted_squares for select to authenticated using ((select auth.jwt() ->> 'sub') = user_id);
create policy "add own" on public.painted_squares for insert to authenticated with check ((select auth.jwt() ->> 'sub') = user_id);
create policy "change own" on public.painted_squares for update to authenticated
  using ((select auth.jwt() ->> 'sub') = user_id) with check ((select auth.jwt() ->> 'sub') = user_id);

-- Uploads for one player run one at a time, so versions become visible in order and a phone that
-- asks for "everything after version N" can't miss any.
create function public.begin_upload(p_player text) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  -- The phone says whose data it is sending, in case the account changed a moment ago.
  if p_player is null or p_player is distinct from (auth.jwt() ->> 'sub') then
    raise exception 'signed in as someone else' using errcode = '42501';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_player, 0));
end $$;

-- Saves a finished walk. Sending it again changes nothing. Returns how many readings are stored.
create function public.save_walk(
  p_player text, p_id text, p_started_at bigint, p_ended_at bigint,
  p_metres double precision, p_area_m2 double precision, p_readings jsonb
) returns integer
language plpgsql security invoker set search_path = '' as $$
begin
  perform public.begin_upload(p_player);
  insert into public.walks (user_id, id, started_at, ended_at, metres, area_m2)
    values (p_player, p_id, p_started_at, p_ended_at, p_metres, p_area_m2)
    on conflict do nothing;
  insert into public.walk_tracks (user_id, walk_id, readings)
    values (p_player, p_id, p_readings)
    on conflict do nothing;
  return (select jsonb_array_length(t.readings) from public.walk_tracks t where t.user_id = p_player and t.walk_id = p_id);
end $$;

-- Saves painted squares, given as [{x, y, paths, area_m2, base}]. "base" is the version the phone
-- last saw. A square another phone has changed since is skipped, so its ground is never lost; the
-- phone then fetches it, merges and tries again. Returns the saved ones as [[x, y, version]].
create function public.save_squares(p_player text, p_squares jsonb) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  s record;
  saved bigint;
  result jsonb := '[]';
begin
  perform public.begin_upload(p_player);
  for s in select * from jsonb_to_recordset(p_squares) as r(x integer, y integer, paths text, area_m2 double precision, base bigint)
  loop
    saved := null;
    insert into public.painted_squares as t (user_id, x, y, paths, area_m2)
      values (p_player, s.x, s.y, s.paths, s.area_m2)
      on conflict (user_id, x, y) do update
        set paths = excluded.paths, area_m2 = excluded.area_m2, version = excluded.version
        where t.version = s.base
      returning t.version into saved;
    if saved is not null then
      result := result || jsonb_build_array(jsonb_build_array(s.x, s.y, saved));
    end if;
  end loop;
  return result;
end $$;

-- Nothing is reachable without signing in.
revoke all on public.walks, public.walk_tracks, public.painted_squares from anon, authenticated;
revoke all on sequence public.sync_version from anon, authenticated;
revoke execute on function public.begin_upload(text) from public, anon;
revoke execute on function public.save_walk(text, text, bigint, bigint, double precision, double precision, jsonb) from public, anon;
revoke execute on function public.save_squares(text, jsonb) from public, anon;
grant select, insert on public.walks, public.walk_tracks to authenticated;
grant select, insert, update on public.painted_squares to authenticated;
grant usage on sequence public.sync_version to authenticated;
grant execute on function public.begin_upload(text) to authenticated;
grant execute on function public.save_walk(text, text, bigint, bigint, double precision, double precision, jsonb) to authenticated;
grant execute on function public.save_squares(text, jsonb) to authenticated;
