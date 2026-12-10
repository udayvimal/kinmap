-- =====================================================================
--  FamilySpot – Supabase database schema
--  Run this whole file once in: Supabase Dashboard → SQL Editor → New query
--  It is idempotent: safe to run again after updates.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
--  Tables
-- ---------------------------------------------------------------------

create table if not exists public.profiles (
  id            uuid primary key references auth.users(id) on delete cascade,
  display_name  text not null default 'Family member'
                check (char_length(display_name) between 1 and 40),
  avatar_color  text not null default '#5B5BD6',
  phone         text check (phone is null or char_length(phone) <= 20),
  last_seen     timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table if not exists public.families (
  id           uuid primary key default gen_random_uuid(),
  name         text not null check (char_length(name) between 1 and 40),
  invite_code  text not null unique,
  created_by   uuid references auth.users(id) on delete set null,
  created_at   timestamptz not null default now()
);

create table if not exists public.family_members (
  family_id  uuid not null references public.families(id) on delete cascade,
  user_id    uuid not null references auth.users(id) on delete cascade,
  role       text not null default 'member' check (role in ('admin','member')),
  joined_at  timestamptz not null default now(),
  primary key (family_id, user_id)
);
create index if not exists family_members_user_idx on public.family_members(user_id);

-- One row per user: their latest known position and sharing state.
create table if not exists public.live_locations (
  user_id          uuid primary key references auth.users(id) on delete cascade,
  lat              double precision check (lat is null or lat between -90 and 90),
  lng              double precision check (lng is null or lng between -180 and 180),
  accuracy         real,
  speed            real,
  heading          real,
  battery          real check (battery is null or battery between 0 and 1),
  is_charging      boolean,
  sharing_enabled  boolean not null default true,
  recorded_at      timestamptz,             -- when the GPS fix was taken
  updated_at       timestamptz not null default now()
);

create table if not exists public.location_history (
  id           bigserial primary key,
  user_id      uuid not null references auth.users(id) on delete cascade,
  lat          double precision not null check (lat between -90 and 90),
  lng          double precision not null check (lng between -180 and 180),
  accuracy     real,
  speed        real,
  recorded_at  timestamptz not null
);
create index if not exists location_history_user_time_idx
  on public.location_history(user_id, recorded_at desc);

create table if not exists public.sos_alerts (
  id           uuid primary key default gen_random_uuid(),
  family_id    uuid not null references public.families(id) on delete cascade,
  user_id      uuid not null references auth.users(id) on delete cascade,
  lat          double precision,
  lng          double precision,
  accuracy     real,
  message      text check (message is null or char_length(message) <= 200),
  created_at   timestamptz not null default now(),
  resolved_at  timestamptz,
  resolved_by  uuid references auth.users(id) on delete set null
);
create index if not exists sos_alerts_family_time_idx
  on public.sos_alerts(family_id, created_at desc);

-- ---------------------------------------------------------------------
--  Helper functions (security definer so they can be used inside RLS
--  policies without recursive policy evaluation)
-- ---------------------------------------------------------------------

create or replace function public.is_family_member(fid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from family_members where family_id = fid and user_id = auth.uid()
  );
$$;

create or replace function public.is_family_admin(fid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from family_members
    where family_id = fid and user_id = auth.uid() and role = 'admin'
  );
$$;

-- True when the current user and `other` are in at least one family together.
create or replace function public.shares_family_with(other uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select other = auth.uid() or exists (
    select 1
    from family_members a
    join family_members b on a.family_id = b.family_id
    where a.user_id = auth.uid() and b.user_id = other
  );
$$;

create or replace function public.generate_invite_code()
returns text language plpgsql volatile set search_path = public as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; -- no 0/O/1/I
  code text;
  i int;
begin
  loop
    code := '';
    for i in 1..6 loop
      code := code || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from families where invite_code = code);
  end loop;
  return code;
end;
$$;

-- ---------------------------------------------------------------------
--  Triggers
-- ---------------------------------------------------------------------

-- Create a profile + live_locations row automatically when someone signs up.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  palette text[] := array['#5B5BD6','#E5484D','#12A594','#F76B15','#8E4EC6','#0090FF','#D6409F','#30A46C'];
begin
  insert into profiles (id, display_name, avatar_color)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data->>'display_name'), ''), split_part(new.email, '@', 1), 'Family member'),
    palette[1 + floor(random() * array_length(palette, 1))::int]
  )
  on conflict (id) do nothing;
  insert into live_locations (user_id) values (new.id) on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.touch_updated_at()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists profiles_touch on public.profiles;
create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();

drop trigger if exists live_locations_touch on public.live_locations;
create trigger live_locations_touch before update on public.live_locations
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------
--  Row Level Security
-- ---------------------------------------------------------------------

alter table public.profiles         enable row level security;
alter table public.families         enable row level security;
alter table public.family_members   enable row level security;
alter table public.live_locations   enable row level security;
alter table public.location_history enable row level security;
alter table public.sos_alerts       enable row level security;

-- profiles: you can see yourself and people you share a family with; edit only yourself.
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (public.shares_family_with(id));
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- families: visible to members. Creation/joining happens through RPCs below.
drop policy if exists families_select on public.families;
create policy families_select on public.families for select to authenticated
  using (public.is_family_member(id));
drop policy if exists families_update on public.families;
create policy families_update on public.families for update to authenticated
  using (public.is_family_admin(id)) with check (public.is_family_admin(id));

-- family_members: visible to members of the same family. Changes go through RPCs.
drop policy if exists family_members_select on public.family_members;
create policy family_members_select on public.family_members for select to authenticated
  using (public.is_family_member(family_id));

-- live_locations: you always see your own row. Family members see yours only
-- while you are sharing (coordinates are also cleared when you pause).
drop policy if exists live_locations_select on public.live_locations;
create policy live_locations_select on public.live_locations for select to authenticated
  using (user_id = auth.uid() or public.shares_family_with(user_id));
drop policy if exists live_locations_insert on public.live_locations;
create policy live_locations_insert on public.live_locations for insert to authenticated
  with check (user_id = auth.uid());
drop policy if exists live_locations_update on public.live_locations;
create policy live_locations_update on public.live_locations for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- location_history: own rows + rows of family members. Insert only your own.
drop policy if exists history_select on public.location_history;
create policy history_select on public.location_history for select to authenticated
  using (public.shares_family_with(user_id));
drop policy if exists history_insert on public.location_history;
create policy history_insert on public.location_history for insert to authenticated
  with check (user_id = auth.uid());
drop policy if exists history_delete on public.location_history;
create policy history_delete on public.location_history for delete to authenticated
  using (user_id = auth.uid());

-- sos_alerts: family members can read; you can raise one only for yourself in your family.
drop policy if exists sos_select on public.sos_alerts;
create policy sos_select on public.sos_alerts for select to authenticated
  using (public.is_family_member(family_id));
drop policy if exists sos_insert on public.sos_alerts;
create policy sos_insert on public.sos_alerts for insert to authenticated
  with check (user_id = auth.uid() and public.is_family_member(family_id));

-- ---------------------------------------------------------------------
--  RPC functions called by the app
-- ---------------------------------------------------------------------

create or replace function public.create_family(family_name text)
returns public.families language plpgsql security definer set search_path = public as $$
declare
  fam families;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if family_name is null or char_length(trim(family_name)) = 0 then
    raise exception 'Family name is required';
  end if;
  insert into families (name, invite_code, created_by)
  values (trim(family_name), generate_invite_code(), auth.uid())
  returning * into fam;
  insert into family_members (family_id, user_id, role) values (fam.id, auth.uid(), 'admin');
  return fam;
end;
$$;

create or replace function public.join_family(code text)
returns public.families language plpgsql security definer set search_path = public as $$
declare
  fam families;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  select * into fam from families where invite_code = upper(trim(code));
  if fam.id is null then raise exception 'Invalid invite code'; end if;
  if exists (select 1 from family_members where family_id = fam.id and user_id = auth.uid()) then
    return fam; -- already a member: treat as success
  end if;
  insert into family_members (family_id, user_id, role) values (fam.id, auth.uid(), 'member');
  return fam;
end;
$$;

create or replace function public.leave_family(fid uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  remaining int;
begin
  delete from family_members where family_id = fid and user_id = auth.uid();
  select count(*) into remaining from family_members where family_id = fid;
  if remaining = 0 then
    delete from families where id = fid;
  elsif not exists (select 1 from family_members where family_id = fid and role = 'admin') then
    -- promote the longest-standing member so the family always has an admin
    update family_members set role = 'admin'
    where (family_id, user_id) = (
      select family_id, user_id from family_members
      where family_id = fid order by joined_at limit 1
    );
  end if;
end;
$$;

create or replace function public.remove_member(fid uuid, member uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_family_admin(fid) then raise exception 'Only admins can remove members'; end if;
  if member = auth.uid() then raise exception 'Use leave_family to leave'; end if;
  delete from family_members where family_id = fid and user_id = member;
end;
$$;

create or replace function public.set_member_role(fid uuid, member uuid, new_role text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_family_admin(fid) then raise exception 'Only admins can change roles'; end if;
  if new_role not in ('admin','member') then raise exception 'Invalid role'; end if;
  if member = auth.uid() and new_role = 'member'
     and (select count(*) from family_members where family_id = fid and role = 'admin') = 1 then
    raise exception 'A family needs at least one admin';
  end if;
  update family_members set role = new_role where family_id = fid and user_id = member;
end;
$$;

create or replace function public.regenerate_invite_code(fid uuid)
returns text language plpgsql security definer set search_path = public as $$
declare
  code text;
begin
  if not is_family_admin(fid) then raise exception 'Only admins can reset the invite code'; end if;
  code := generate_invite_code();
  update families set invite_code = code where id = fid;
  return code;
end;
$$;

-- Called by the app for every location fix (foreground and background).
-- Updates live position, appends history (thinned to at most one point per
-- 60 s unless the user moved > 25 m), bumps last_seen and prunes history
-- older than 30 days.
create or replace function public.report_location(
  p_lat double precision, p_lng double precision, p_accuracy real,
  p_speed real, p_heading real, p_battery real, p_is_charging boolean,
  p_recorded_at timestamptz
) returns void language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  sharing boolean;
  last_pt location_history;
  moved_m double precision;
begin
  if uid is null then raise exception 'Not signed in'; end if;

  update profiles set last_seen = now() where id = uid;

  insert into live_locations (user_id) values (uid) on conflict (user_id) do nothing;
  select sharing_enabled into sharing from live_locations where user_id = uid;
  if not sharing then
    -- Sharing paused: still report battery/presence, never coordinates.
    update live_locations set battery = p_battery, is_charging = p_is_charging where user_id = uid;
    return;
  end if;

  update live_locations set
    lat = p_lat, lng = p_lng, accuracy = p_accuracy, speed = p_speed, heading = p_heading,
    battery = p_battery, is_charging = p_is_charging,
    recorded_at = coalesce(p_recorded_at, now())
  where user_id = uid
    and (recorded_at is null or recorded_at <= coalesce(p_recorded_at, now()));

  select * into last_pt from location_history
  where user_id = uid order by recorded_at desc limit 1;

  if last_pt.id is not null then
    -- equirectangular approximation, good enough for short distances
    moved_m := 6371000 * sqrt(
      power(radians(p_lng - last_pt.lng) * cos(radians((p_lat + last_pt.lat) / 2)), 2) +
      power(radians(p_lat - last_pt.lat), 2));
  end if;

  if last_pt.id is null
     or coalesce(p_recorded_at, now()) - last_pt.recorded_at > interval '60 seconds'
     or moved_m > 25 then
    insert into location_history (user_id, lat, lng, accuracy, speed, recorded_at)
    values (uid, p_lat, p_lng, p_accuracy, p_speed, coalesce(p_recorded_at, now()));
  end if;

  -- retention: keep 30 days (cheap thanks to the (user_id, recorded_at) index)
  delete from location_history
  where user_id = uid and recorded_at < now() - interval '30 days';
end;
$$;

-- Presence heartbeat without a location fix.
create or replace function public.heartbeat()
returns void language sql security definer set search_path = public as $$
  update profiles set last_seen = now() where id = auth.uid();
$$;

-- Pause / resume sharing. Pausing clears the stored coordinates so family
-- members cannot see where you were when you paused.
create or replace function public.set_sharing(enabled boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into live_locations (user_id) values (auth.uid()) on conflict (user_id) do nothing;
  if enabled then
    update live_locations set sharing_enabled = true where user_id = auth.uid();
  else
    update live_locations set sharing_enabled = false, lat = null, lng = null,
      accuracy = null, speed = null, heading = null
    where user_id = auth.uid();
  end if;
end;
$$;

create or replace function public.raise_sos(
  fid uuid, p_lat double precision, p_lng double precision, p_accuracy real, p_message text
) returns public.sos_alerts language plpgsql security definer set search_path = public as $$
declare
  alert sos_alerts;
begin
  if not is_family_member(fid) then raise exception 'Not a member of this family'; end if;
  insert into sos_alerts (family_id, user_id, lat, lng, accuracy, message)
  values (fid, auth.uid(), p_lat, p_lng, p_accuracy, nullif(trim(p_message), ''))
  returning * into alert;
  return alert;
end;
$$;

create or replace function public.resolve_sos(alert_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update sos_alerts set resolved_at = now(), resolved_by = auth.uid()
  where id = alert_id and resolved_at is null and is_family_member(family_id);
  if not found then raise exception 'Alert not found or already resolved'; end if;
end;
$$;

-- Permanently delete the signed-in user's account and all their data.
create or replace function public.delete_my_account()
returns void language plpgsql security definer set search_path = public, auth as $$
declare
  fid uuid;
begin
  for fid in select family_id from family_members where user_id = auth.uid() loop
    perform leave_family(fid);
  end loop;
  delete from auth.users where id = auth.uid();
end;
$$;

-- Lock down RPCs to signed-in users only.
do $$
declare f text;
begin
  foreach f in array array[
    'create_family(text)', 'join_family(text)', 'leave_family(uuid)',
    'remove_member(uuid, uuid)', 'set_member_role(uuid, uuid, text)',
    'regenerate_invite_code(uuid)',
    'report_location(double precision, double precision, real, real, real, real, boolean, timestamptz)',
    'heartbeat()', 'set_sharing(boolean)',
    'raise_sos(uuid, double precision, double precision, real, text)',
    'resolve_sos(uuid)', 'delete_my_account()'
  ] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  -- RLS helpers: needed by signed-in users (policies), useless to anonymous callers.
  foreach f in array array['is_family_member(uuid)', 'is_family_admin(uuid)', 'shares_family_with(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  -- Internal only (called from security-definer functions running as the owner, or as triggers).
  revoke all on function public.generate_invite_code() from public, anon, authenticated;
  revoke all on function public.handle_new_user() from public, anon, authenticated;
  revoke all on function public.touch_updated_at() from public, anon, authenticated;
end $$;

-- ---------------------------------------------------------------------
--  Realtime: broadcast row changes on these tables (RLS still applies)
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['live_locations','sos_alerts','family_members','profiles'] loop
      if not exists (
        select 1 from pg_publication_tables
        where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
      ) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;
