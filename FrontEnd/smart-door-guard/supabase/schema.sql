-- =============================================================================
-- Smart Door Guard - Supabase schema
-- Run in: Supabase Dashboard -> SQL Editor -> New query -> Run
-- Safe to re-run (idempotent where practical).
-- =============================================================================

-- ---------- Tables -----------------------------------------------------------
create table if not exists public.devices (
  id               uuid primary key default gen_random_uuid(),
  owner_id         uuid not null references auth.users(id) on delete cascade,
  name             text not null check (char_length(name) between 1 and 60),
  key_prefix       text not null,                       -- first chars of the key, for display only
  ntfy_topic       text check (ntfy_topic is null or ntfy_topic ~ '^[A-Za-z0-9_-]{4,64}$'),

  -- Live snapshot, written ONLY by the server (service role) when the ESP32 reports.
  state            text not null default 'DISARMED' check (state in ('DISARMED','ARMED','ALARM')),
  door             text not null default 'closed'   check (door in ('opened','closed')),
  motion           boolean not null default false,
  light            integer not null default 0 check (light between 0 and 4095),
  dark             boolean not null default false,
  rssi             integer,
  uptime_s         bigint,
  last_seen        timestamptz,
  online           boolean not null default false,

  -- Remote command queue (delivered in the next device response, TTL enforced by the server).
  pending_command  text check (pending_command in ('arm','disarm')),
  command_at       timestamptz,

  created_at       timestamptz not null default now()
);

create index if not exists devices_owner_idx on public.devices(owner_id);

-- Hashed device keys live in their own table with NO policies -> unreachable from the browser.
create table if not exists public.device_secrets (
  device_id  uuid primary key references public.devices(id) on delete cascade,
  key_hash   text not null unique,                      -- sha256 hex of the device key
  rotated_at timestamptz not null default now()
);

create table if not exists public.events (
  id         bigint generated always as identity primary key,
  device_id  uuid not null references public.devices(id) on delete cascade,
  owner_id   uuid not null references auth.users(id) on delete cascade,
  kind       text not null check (kind in ('state','door','alarm','command','online','offline','boot','info')),
  state      text check (state in ('DISARMED','ARMED','ALARM')),
  reason     text,
  door       text check (door in ('opened','closed')),
  motion     boolean,
  light      integer,
  message    text not null,
  created_at timestamptz not null default now()
);

create index if not exists events_device_time_idx on public.events(device_id, created_at desc);
create index if not exists events_owner_time_idx  on public.events(owner_id, created_at desc);

-- ---------- Row Level Security ----------------------------------------------
alter table public.devices        enable row level security;
alter table public.device_secrets enable row level security;   -- no policies: deny all to anon/authenticated
alter table public.events         enable row level security;

drop policy if exists "devices: owner can read"   on public.devices;
drop policy if exists "devices: owner can update" on public.devices;
drop policy if exists "devices: owner can delete" on public.devices;
drop policy if exists "events: owner can read"    on public.events;
drop policy if exists "events: owner can delete"  on public.events;

create policy "devices: owner can read"
  on public.devices for select to authenticated
  using ((select auth.uid()) = owner_id);

create policy "devices: owner can update"
  on public.devices for update to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

create policy "devices: owner can delete"
  on public.devices for delete to authenticated
  using ((select auth.uid()) = owner_id);

create policy "events: owner can read"
  on public.events for select to authenticated
  using ((select auth.uid()) = owner_id);

create policy "events: owner can delete"
  on public.events for delete to authenticated
  using ((select auth.uid()) = owner_id);

-- Column-level privileges: the browser may only rename a device or change its ntfy topic.
-- Everything else (state, key, commands) is written by the server with the service role.
revoke all on public.devices        from anon, authenticated;
revoke all on public.device_secrets from anon, authenticated;
revoke all on public.events         from anon, authenticated;
grant select on public.devices to authenticated;
grant update (name, ntfy_topic) on public.devices to authenticated;
grant delete on public.devices to authenticated;
grant select, delete on public.events to authenticated;

-- ---------- Realtime ---------------------------------------------------------
-- postgres_changes respects RLS, so each user only receives their own rows.
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'devices') then
    alter publication supabase_realtime add table public.devices;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'events') then
    alter publication supabase_realtime add table public.events;
  end if;
end $$;
alter table public.devices replica identity full;

-- ---------- Housekeeping: keep the last 90 days of events --------------------
-- Optional. Requires the pg_cron extension (Database -> Extensions -> pg_cron).
-- select cron.schedule('sdg-prune-events', '17 3 * * *',
--   $$ delete from public.events where created_at < now() - interval '90 days' $$);

-- ---------- Offline detection (optional but recommended) ---------------------
-- Requires pg_cron + pg_net. Replace the URL and secret, then run once:
-- select cron.schedule('sdg-offline-check', '* * * * *', $$
--   select net.http_post(
--     url     := 'https://YOUR-APP.vercel.app/api/cron/offline',
--     headers := jsonb_build_object('Authorization', 'Bearer YOUR_CRON_SECRET')
--   );
-- $$);
