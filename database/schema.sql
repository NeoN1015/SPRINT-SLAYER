-- Sprint Slayer database. Run once in Supabase: SQL Editor > New query > paste > Run.
-- Safe to run again.

create table if not exists public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  code text not null unique default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)),
  created_at timestamptz not null default now()
);

create table if not exists public.team_members (
  team_id uuid not null references public.teams (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (team_id, user_id)
);
create index if not exists team_members_user on public.team_members (user_id);

-- One row per task, sprint, check-in, member or private role.
-- space is the person's id for their solo board and roles, or the team's id for the team board.
create table if not exists public.docs (
  space uuid not null,
  kind text not null check (kind in ('tasks', 'sprints', 'logs', 'members', 'roles')),
  id text not null check (char_length(id) between 1 and 120),
  data jsonb not null check (jsonb_typeof(data) = 'object' and octet_length(data::text) < 65536),
  updated_at timestamptz not null default now(),
  primary key (space, kind, id)
);

-- The one rule everything uses: you may touch your own space and your teams' spaces.
create or replace function public.can_use(s text) returns boolean
language sql stable security definer set search_path = '' as $$
  select s = (select auth.uid())::text
    or exists (select 1 from public.team_members m
               where m.team_id::text = s and m.user_id = (select auth.uid()))
$$;

alter table public.teams enable row level security;
alter table public.team_members enable row level security;
alter table public.docs enable row level security;

drop policy if exists "members see their team" on public.teams;
create policy "members see their team" on public.teams for select to authenticated using (public.can_use(id::text));

drop policy if exists "people see their own memberships" on public.team_members;
create policy "people see their own memberships" on public.team_members for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "own and team boards" on public.docs;
create policy "own and team boards" on public.docs for all to authenticated
  using (public.can_use(space::text)) with check (public.can_use(space::text));

revoke all on public.teams, public.team_members, public.docs from anon, authenticated;
grant select on public.teams, public.team_members to authenticated;
grant select, insert, update, delete on public.docs to authenticated;

-- Changes only the fields that are sent, so two people editing one task don't undo each other.
create or replace function public.patch_doc(p_space uuid, p_kind text, p_id text, p_data jsonb) returns integer
language plpgsql security invoker set search_path = '' as $$
declare n integer;
begin
  update public.docs set data = data || p_data, updated_at = now()
    where space = p_space and kind = p_kind and id = p_id;
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function public.create_team(p_name text, p_me text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare t uuid; u uuid := auth.uid();
begin
  if u is null then raise exception 'Sign in first'; end if;
  if exists (select 1 from public.team_members where user_id = u) then raise exception 'Leave your current team first'; end if;
  insert into public.teams (name) values (trim(p_name)) returning id into t;
  insert into public.team_members (team_id, user_id) values (t, u);
  insert into public.docs (space, kind, id, data) values (t, 'members', u::text, jsonb_build_object('name', left(p_me, 60)));
  return t;
end $$;

create or replace function public.join_team(p_code text, p_me text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare t uuid; u uuid := auth.uid();
begin
  if u is null then raise exception 'Sign in first'; end if;
  if exists (select 1 from public.team_members where user_id = u) then raise exception 'Leave your current team first'; end if;
  select id into t from public.teams where code = upper(trim(p_code));
  if t is null then raise exception 'No team has that code'; end if;
  insert into public.team_members (team_id, user_id) values (t, u);
  insert into public.docs (space, kind, id, data) values (t, 'members', u::text, jsonb_build_object('name', left(p_me, 60)))
    on conflict do nothing;
  return t;
end $$;

-- The board stays for the others. When the last person leaves, the team and its board are deleted.
create or replace function public.leave_team() returns void
language plpgsql security definer set search_path = '' as $$
declare t uuid; u uuid := auth.uid();
begin
  delete from public.team_members where user_id = u returning team_id into t;
  if t is not null and not exists (select 1 from public.team_members where team_id = t) then
    delete from public.docs where space = t;
    delete from public.teams where id = t;
  end if;
end $$;

revoke execute on function public.can_use(text), public.patch_doc(uuid, text, text, jsonb),
  public.create_team(text, text), public.join_team(text, text), public.leave_team() from public, anon;
grant execute on function public.can_use(text), public.patch_doc(uuid, text, text, jsonb),
  public.create_team(text, text), public.join_team(text, text), public.leave_team() to authenticated;

-- Live updates on other devices.
do $$ begin
  if not exists (select 1 from pg_publication_tables
                 where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'docs') then
    alter publication supabase_realtime add table public.docs;
  end if;
end $$;

-- Private photo storage: files live in a folder named after the space.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('proof', 'proof', false, 3145728, array['image/jpeg'])
  on conflict (id) do update set public = false, file_size_limit = 3145728, allowed_mime_types = array['image/jpeg'];

drop policy if exists "proof read" on storage.objects;
create policy "proof read" on storage.objects for select to authenticated
  using (bucket_id = 'proof' and public.can_use((storage.foldername(name))[1]));
drop policy if exists "proof add" on storage.objects;
create policy "proof add" on storage.objects for insert to authenticated
  with check (bucket_id = 'proof' and public.can_use((storage.foldername(name))[1]));
drop policy if exists "proof delete" on storage.objects;
create policy "proof delete" on storage.objects for delete to authenticated
  using (bucket_id = 'proof' and public.can_use((storage.foldername(name))[1]));
