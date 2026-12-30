-- Plant Care app: Supabase schema. Same project as the Chores app (same sign-in). All tables are prefixed plant_,
-- so nothing else is touched. Safe to run again (idempotent). Every row belongs to one user (owner_id = auth.uid());
-- row-level security lets only the owner read or write it, and the anon (logged-out) role has no access at all.
-- The app also adds the starting plants, the conker log entry and the seasonal notes the first time a new account signs in.
create extension if not exists pgcrypto;

-- Plants. section = 'indoor' | 'outdoor'. kind is a free label (e.g. cactus, spider plant, pothos, tree, group);
-- a plant whose kind or name contains "cactus" gets the calm winter dry-rest banner until 28/03/2027.
-- status is an optional gentle label: thriving, ok (default), struggling, dead ("Dead – replace").
create table if not exists public.plant_plants (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  section     text not null default 'indoor' check (section in ('indoor', 'outdoor')),
  name        text not null check (length(btrim(name)) between 1 and 120),
  species     text check (species is null or length(species) <= 120),
  spot        text check (spot is null or length(spot) <= 120),
  kind        text check (kind is null or length(kind) <= 60),
  status      text not null default 'ok' check (status in ('thriving', 'ok', 'struggling', 'dead')),
  height      text check (height is null or length(height) <= 60),
  notes       text check (notes is null or length(notes) <= 1500),
  sort_order  integer not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (id, owner_id)
);
create index if not exists plant_plants_owner_idx on public.plant_plants (owner_id, section, sort_order);

-- Per-plant log. kind = watered | fed | pruned | repotted | note | planted.
-- date_label is an optional free-text date (e.g. "Autumn 2026") shown instead of the exact log_date.
create table if not exists public.plant_logs (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  plant_id    uuid not null,
  kind        text not null check (kind in ('watered', 'fed', 'pruned', 'repotted', 'note', 'planted')),
  log_date    date not null default current_date,
  date_label  text check (date_label is null or length(date_label) <= 60),
  note        text check (note is null or length(note) <= 1000),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  -- the log must belong to the same owner as its plant; removing a plant removes its log
  foreign key (plant_id, owner_id) references public.plant_plants (id, owner_id) on delete cascade
);
create index if not exists plant_logs_plant_idx on public.plant_logs (plant_id, owner_id);
create index if not exists plant_logs_owner_idx on public.plant_logs (owner_id, log_date desc);

-- Seasonal notes / tasks, each tickable done. starts_on / ends_on are optional.
create table if not exists public.plant_seasonal (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title       text not null check (length(btrim(title)) between 1 and 160),
  detail      text check (detail is null or length(detail) <= 1000),
  starts_on   date,
  ends_on     date,
  done        boolean not null default false,
  sort_order  integer not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists plant_seasonal_owner_idx on public.plant_seasonal (owner_id, sort_order);


-- "Ad hoc tasks" tab: one-off jobs (e.g. from a gardening book or magazine). Starts empty.
-- tag is optional: indoor | outdoor | general. done_on is the date it was ticked off (null = still open).
create table if not exists public.plant_tasks (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title       text not null check (length(btrim(title)) between 1 and 200),
  note        text check (note is null or length(note) <= 1000),
  due_on      date,
  tag         text check (tag is null or tag in ('indoor', 'outdoor', 'general')),
  done_on     date,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists plant_tasks_owner_idx on public.plant_tasks (owner_id, done_on, due_on);

-- updated_at
create or replace function public.plant_touch() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;

-- Row-level security: owner only
do $$
declare t text;
begin
  foreach t in array array['plant_plants','plant_logs','plant_seasonal','plant_tasks'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop trigger if exists %I on public.%I', t || '_touch', t);
    execute format('create trigger %I before update on public.%I for each row execute function public.plant_touch()', t || '_touch', t);
    execute format('drop policy if exists "owner select" on public.%I', t);
    execute format('drop policy if exists "owner insert" on public.%I', t);
    execute format('drop policy if exists "owner update" on public.%I', t);
    execute format('drop policy if exists "owner delete" on public.%I', t);
    execute format('create policy "owner select" on public.%I for select to authenticated using (owner_id = (select auth.uid()))', t);
    execute format('create policy "owner insert" on public.%I for insert to authenticated with check (owner_id = (select auth.uid()))', t);
    execute format('create policy "owner update" on public.%I for update to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()))', t);
    execute format('create policy "owner delete" on public.%I for delete to authenticated using (owner_id = (select auth.uid()))', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('revoke truncate, references, trigger on public.%I from authenticated', t);
  end loop;
end $$;
-- the trigger function is only for triggers, not something the API should expose
revoke execute on function public.plant_touch() from public, anon, authenticated;

-- live updates between devices (ignore if already added)
do $$
declare t text;
begin
  foreach t in array array['plant_plants','plant_logs','plant_seasonal','plant_tasks'] loop
    begin execute format('alter publication supabase_realtime add table public.%I', t);
    exception when others then null; end;
  end loop;
end $$;

-- Starting rows for the owner (fixed ids, so running this again never duplicates or overwrites anything).
insert into public.plant_plants (id, owner_id, section, name, species, spot, kind, status, height, notes, sort_order)
select v.id::uuid, 'aecc629d-c5e3-4549-b902-be668c44c780'::uuid, v.section, v.name, v.species, v.spot, v.kind, v.status, v.height, v.notes, v.sort_order
from (values
  ('b1a7c0de-0001-4a00-8000-000000000001', 'indoor',  'Silver torch cactus',    'Cleistocactus strausii', 'South-facing window', 'cactus',       'ok',         '1.1 m on 20/11/2026', null, 1),
  ('b1a7c0de-0001-4a00-8000-000000000002', 'indoor',  'Other cacti',            null,                     'South-facing',        'cactus',       'ok',         null, 'Group entry – edit as you like.', 2),
  ('b1a7c0de-0001-4a00-8000-000000000003', 'indoor',  'Spider plants',          null,                     null,                  'spider plant', 'ok',         null, 'Group entry – edit as you like.', 3),
  ('b1a7c0de-0001-4a00-8000-000000000004', 'indoor',  'Kitchen pothos',         null,                     'Kitchen',             'pothos',       'struggling', null, 'May be dead — replace in spring if so', 4),
  ('b1a7c0de-0001-4a00-8000-000000000005', 'outdoor', 'Balcony plants',         null,                     'Balcony',             'group',        'ok',         null, 'Group entry – edit as you like.', 1),
  ('b1a7c0de-0001-4a00-8000-000000000006', 'outdoor', 'Front pots',             null,                     'Front of house',      'group',        'ok',         null, 'Group entry – edit as you like.', 2),
  ('b1a7c0de-0001-4a00-8000-000000000007', 'outdoor', 'Horse chestnut (conker)', null,                    'In a pot, outdoors',  'tree',         'ok',         null, 'Planted autumn 2026', 3)
) as v(id, section, name, species, spot, kind, status, height, notes, sort_order)
where exists (select 1 from auth.users u where u.id = 'aecc629d-c5e3-4549-b902-be668c44c780'::uuid)
on conflict (id) do nothing;

insert into public.plant_logs (id, owner_id, plant_id, kind, log_date, date_label, note)
select 'b1a7c0de-0002-4a00-8000-000000000001'::uuid, 'aecc629d-c5e3-4549-b902-be668c44c780'::uuid, 'b1a7c0de-0001-4a00-8000-000000000007'::uuid,
       'planted', date '2026-10-01', 'Autumn 2026', 'Autumn 2026 — planted in pot outdoors'
where exists (select 1 from public.plant_plants p where p.id = 'b1a7c0de-0001-4a00-8000-000000000007'::uuid and p.owner_id = 'aecc629d-c5e3-4549-b902-be668c44c780'::uuid)
on conflict (id) do nothing;

insert into public.plant_seasonal (id, owner_id, title, detail, starts_on, ends_on, sort_order)
select v.id::uuid, 'aecc629d-c5e3-4549-b902-be668c44c780'::uuid, v.title, v.detail, v.starts_on::date, v.ends_on::date, v.sort_order
from (values
  ('b1a7c0de-0003-4a00-8000-000000000001', 'Cacti winter dry rest', 'Cacti winter dry rest — little to no water until the clocks go forward on 28/03/2027.', null, null, 1),
  ('b1a7c0de-0003-4a00-8000-000000000002', 'Spring refresh: prune', 'Prune as needed.', '2027-03-28', null, 2),
  ('b1a7c0de-0003-4a00-8000-000000000003', 'Spring refresh: replace anything dead', 'Replace anything dead, e.g. the kitchen pothos if it hasn’t recovered.', '2027-03-28', null, 3),
  ('b1a7c0de-0003-4a00-8000-000000000004', 'Spring refresh: arrange for summer', 'Arrange things for summer.', '2027-03-28', null, 4)
) as v(id, title, detail, starts_on, ends_on, sort_order)
where exists (select 1 from auth.users u where u.id = 'aecc629d-c5e3-4549-b902-be668c44c780'::uuid)
on conflict (id) do nothing;

notify pgrst, 'reload schema';
