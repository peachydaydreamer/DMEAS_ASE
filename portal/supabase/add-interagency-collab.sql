"Harden RBAC admin panel, append-only audit logs, and login/logout tracking"
git push-- DMEAS | Inter-Agency Command Room, Emergency Announcements & Notification Sharing
-- Safe to run once or multiple times in Supabase SQL Editor.

begin;

-- 1. Extend dmeas.direct_messages to support 'coordination' (Inter-Agency Command Room)
do $$
declare-- DMEAS | Complete Messaging Hub, Inter-Agency Command Room, Emergency Announcements & Notification Sharing
-- Self-contained & idempotent: safe to run on a fresh database (after setup.sql & add-departments.sql)
-- or on an existing database where add-messages.sql was already run.

begin;

-- 1. Ensure base messaging tables exist (dmeas.direct_messages & dmeas.dm_reads)
create table if not exists dmeas.direct_messages (
  id bigint generated always as identity primary key,
  kind text not null,
  civilian_id uuid references dmeas.people(id) on delete cascade,
  team_id uuid references dmeas.teams(id) on delete cascade,
  sender uuid not null references dmeas.people(id) on delete restrict,
  body text not null,
  created timestamptz not null default now()
);

create table if not exists dmeas.dm_reads (
  person uuid not null references dmeas.people(id) on delete cascade,
  thread_key text not null,
  last_read_id bigint not null default 0,
  updated timestamptz not null default now(),
  primary key (person, thread_key)
);

revoke all on table dmeas.direct_messages, dmeas.dm_reads from public, anon, authenticated;
alter table dmeas.direct_messages enable row level security;
alter table dmeas.dm_reads enable row level security;

-- 2. Normalize constraints on dmeas.direct_messages to support 'helpdesk', 'team', and 'coordination'
do $$
declare
  c record;
begin
  for c in
    select conname
    from pg_constraint
    where conrelid = 'dmeas.direct_messages'::regclass
      and contype = 'c'
  loop
    execute format('alter table dmeas.direct_messages drop constraint %I', c.conname);
  end loop;
end $$;

alter table dmeas.direct_messages
  add constraint dm_kind_valid check (kind in ('helpdesk', 'team', 'coordination')),
  add constraint dm_body_valid check (length(trim(body)) between 1 and 1000),
  add constraint dm_target_valid check (
    (kind = 'helpdesk' and civilian_id is not null and team_id is null)
    or (kind = 'team' and team_id is not null and civilian_id is null)
    or (kind = 'coordination' and civilian_id is null and team_id is null)
  );

create index if not exists dm_by_civilian on dmeas.direct_messages(civilian_id, id) where kind = 'helpdesk';
create index if not exists dm_by_team on dmeas.direct_messages(team_id, id) where kind = 'team';
create index if not exists dm_by_sender on dmeas.direct_messages(sender);
create index if not exists dm_coordination_idx on dmeas.direct_messages(id desc) where kind = 'coordination';

-- 3. Create dmeas.announcements for internal emergency broadcasts & shared incident briefings
create table if not exists dmeas.announcements (
  id bigint generated always as identity primary key,
  author uuid not null references dmeas.people(id) on delete restrict,
  title text not null check (length(trim(title)) between 3 and 140),
  body text not null check (length(trim(body)) between 3 and 1500),
  priority text not null default 'urgent' check (priority in ('normal', 'urgent', 'critical')),
  audience text not null default 'All Agencies & Teams',
  incident uuid references dmeas.incidents(id) on delete set null,
  active boolean not null default true,
  created timestamptz not null default now()
);

create index if not exists announcements_active_created
  on dmeas.announcements (created desc)
  where active = true;

revoke all on table dmeas.announcements from public, anon, authenticated;
alter table dmeas.announcements enable row level security;

-- Helper functions (idempotent)
create or replace function dmeas.my_role() returns text
language sql stable security definer set search_path = '' as $$
  select role from dmeas.people where id = auth.uid() and enabled = true
$$;

create or replace function dmeas.my_department() returns text
language sql stable security definer set search_path = '' as $$
  select department from dmeas.people where id = auth.uid() and enabled = true
$$;

create or replace function dmeas.my_team() returns uuid
language sql stable security definer set search_path = '' as $$
  select team from dmeas.people where id = auth.uid() and enabled = true
$$;

-- Role-scoped Realtime SELECT policies (civilians cannot read internal channels or announcements)
grant select on dmeas.direct_messages to authenticated;
drop policy if exists dm_participants_realtime on dmeas.direct_messages;
create policy dm_participants_realtime on dmeas.direct_messages
  for select to authenticated
  using (
    (select dmeas.my_role()) in ('authority', 'admin', 'department')
    or (
      (select dmeas.my_role()) = 'civilian'
      and kind = 'helpdesk'
      and civilian_id = (select auth.uid())
    )
    or (
      (select dmeas.my_role()) = 'responder'
      and (
        kind = 'coordination'
        or (kind = 'team' and team_id = (select dmeas.my_team()))
      )
    )
  );

grant select on dmeas.announcements to authenticated;
drop policy if exists announcements_staff_realtime on dmeas.announcements;
create policy announcements_staff_realtime on dmeas.announcements
  for select to authenticated
  using ((select dmeas.my_role()) in ('authority', 'admin', 'department', 'responder'));

-- Register dmeas.announcements & dmeas.direct_messages in supabase_realtime
do $$
declare
  tbl text;
begin
  if exists (
    select 1 from pg_publication where pubname = 'supabase_realtime' and not puballtables
  ) then
    foreach tbl in array array['direct_messages', 'announcements'] loop
      if not exists (
        select 1 from pg_publication_tables
        where pubname = 'supabase_realtime' and schemaname = 'dmeas' and tablename = tbl
      ) then
        execute format('alter publication supabase_realtime add table dmeas.%I', tbl);
      end if;
    end loop;
  end if;
end $$;

-- 4. Fetch visible threads, messages, announcements, and unread read-receipts
create or replace function public.dmeas_dm_list() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  me dmeas.people;
  staff boolean;
  dept_user boolean;
  team_dept text;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  select * into me from dmeas.people where id = uid and enabled;
  if not found then raise exception 'Account unavailable'; end if;

  staff := me.role in ('authority', 'admin');
  dept_user := me.role = 'department';
  if me.role = 'responder' and me.team is not null then
    select department into team_dept from dmeas.teams where id = me.team;
  end if;

  return jsonb_build_object(
    'me', to_jsonb(me),
    'messages', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', m.id,
          'kind', m.kind,
          'civilian_id', m.civilian_id,
          'team_id', m.team_id,
          'thread_key', case
            when m.kind = 'coordination' then 'coordination:all'
            when m.kind = 'helpdesk' then 'helpdesk:' || m.civilian_id::text
            else 'team:' || m.team_id::text
          end,
          'sender', m.sender,
          'sender_name', p.name,
          'sender_role', p.role,
          'sender_department', p.department,
          'mine', m.sender = uid,
          'body', m.body,
          'created', m.created
        )
        order by m.id asc
      )
      from dmeas.direct_messages m
      join dmeas.people p on p.id = m.sender
      where staff
         or (me.role <> 'civilian' and m.kind = 'coordination')
         or (me.role = 'civilian' and m.kind = 'helpdesk' and m.civilian_id = uid)
         or (me.role = 'responder' and me.team is not null and m.kind = 'team' and m.team_id = me.team)
         or (dept_user and me.department is not null and m.kind = 'team' and exists(
           select 1 from dmeas.teams t where t.id = m.team_id and t.department = me.department
         ))
    ), '[]'::jsonb),
    'announcements', case
      when me.role = 'civilian' then '[]'::jsonb
      else coalesce((
        select jsonb_agg(
          jsonb_build_object(
            'id', a.id,
            'title', a.title,
            'body', a.body,
            'priority', a.priority,
            'audience', a.audience,
            'incident', a.incident,
            'incident_title', i.title,
            'incident_number', i.number,
            'author', a.author,
            'author_name', p.name,
            'author_role', p.role,
            'author_department', p.department,
            'mine', a.author = uid,
            'created', a.created
          )
          order by
            case a.priority when 'critical' then 1 when 'urgent' then 2 else 3 end,
            a.created desc
        )
        from dmeas.announcements a
        join dmeas.people p on p.id = a.author
        left join dmeas.incidents i on i.id = a.incident
        where a.active
          and (
            staff
            or a.audience = 'All Agencies & Teams'
            or (dept_user and a.audience = me.department)
            or (me.role = 'responder' and a.audience = team_dept)
            or a.author = uid
          )
      ), '[]'::jsonb)
    end,
    'civilians', case
      when staff then coalesce((
        select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name) order by p.name)
        from dmeas.people p
        where p.role = 'civilian' and p.enabled
      ), '[]'::jsonb)
      else '[]'::jsonb
    end,
    'teams', case
      when staff then coalesce((
        select jsonb_agg(
          jsonb_build_object('id', t.id, 'name', t.name, 'department', t.department, 'availability', t.availability)
          order by t.name
        )
        from dmeas.teams t where t.enabled
      ), '[]'::jsonb)
      when dept_user and me.department is not null then coalesce((
        select jsonb_agg(
          jsonb_build_object('id', t.id, 'name', t.name, 'department', t.department, 'availability', t.availability)
          order by t.name
        )
        from dmeas.teams t where t.enabled and t.department = me.department
      ), '[]'::jsonb)
      when me.role = 'responder' and me.team is not null then coalesce((
        select jsonb_agg(
          jsonb_build_object('id', t.id, 'name', t.name, 'department', t.department, 'availability', t.availability)
        )
        from dmeas.teams t where t.id = me.team
      ), '[]'::jsonb)
      else '[]'::jsonb
    end,
    'reads', coalesce((
      select jsonb_object_agg(r.thread_key, r.last_read_id)
      from dmeas.dm_reads r where r.person = uid
    ), '{}'::jsonb)
  );
end $$;

-- 5. Send a message on helpdesk, team, or coordination channel
create or replace function public.dmeas_dm_send(
  p_kind text,
  p_target uuid,
  p_body text
) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  me dmeas.people;
  clean_body text := nullif(trim(coalesce(p_body, '')), '');
  civ uuid := null;
  tm uuid := null;
  tkey text;
  msg_id bigint;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  select * into me from dmeas.people where id = uid and enabled for share;
  if not found then raise exception 'Account unavailable'; end if;
  if clean_body is null or length(clean_body) > 1000 then
    raise exception 'Enter a message between 1 and 1000 characters';
  end if;

  if p_kind = 'coordination' then
    if me.role not in ('authority', 'department', 'responder') then
      raise exception 'Only operational agencies and emergency teams can post in the Inter-Agency Command Room';
    end if;
    tkey := 'coordination:all';

  elsif me.role = 'civilian' then
    if p_kind <> 'helpdesk' then raise exception 'Insufficient permissions'; end if;
    civ := uid;
    tkey := 'helpdesk:' || civ::text;

  elsif me.role = 'responder' then
    if p_kind <> 'team' then raise exception 'Insufficient permissions'; end if;
    if me.team is null then raise exception 'Your account is not linked to a response team'; end if;
    tm := me.team;
    tkey := 'team:' || tm::text;

  elsif me.role = 'department' then
    if p_kind <> 'team' or me.department is null then raise exception 'Insufficient permissions'; end if;
    if p_target is null or not exists(
      select 1 from dmeas.teams where id = p_target and enabled and department = me.department
    ) then
      raise exception 'You can only message teams in your own department';
    end if;
    tm := p_target;
    tkey := 'team:' || tm::text;

  elsif me.role = 'authority' then
    if p_kind = 'helpdesk' then
      if p_target is null or not exists(select 1 from dmeas.people where id = p_target and role = 'civilian' and enabled) then
        raise exception 'Selected civilian account is unavailable';
      end if;
      civ := p_target;
      tkey := 'helpdesk:' || civ::text;
    elsif p_kind = 'team' then
      if p_target is null or not exists(select 1 from dmeas.teams where id = p_target and enabled) then
        raise exception 'Selected response team is unavailable';
      end if;
      tm := p_target;
      tkey := 'team:' || tm::text;
    else
      raise exception 'Invalid message channel';
    end if;

  else
    raise exception 'System administrators have read-only oversight of messages';
  end if;

  insert into dmeas.direct_messages(kind, civilian_id, team_id, sender, body)
  values(p_kind, civ, tm, uid, clean_body)
  returning id into msg_id;

  insert into dmeas.dm_reads(person, thread_key, last_read_id, updated)
  values(uid, tkey, msg_id, now())
  on conflict(person, thread_key) do update
    set last_read_id = greatest(dmeas.dm_reads.last_read_id, excluded.last_read_id),
        updated = now();

  return msg_id;
end $$;

-- 6. Mark a message thread as read up to the latest message ID
create or replace function public.dmeas_dm_read(
  p_thread_key text,
  p_last_id bigint
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Sign in first'; end if;
  if not exists(select 1 from dmeas.people where id = uid and enabled) then
    raise exception 'Account unavailable';
  end if;
  if nullif(trim(coalesce(p_thread_key, '')), '') is null or coalesce(p_last_id, 0) <= 0 then
    return;
  end if;

  insert into dmeas.dm_reads(person, thread_key, last_read_id, updated)
  values(uid, p_thread_key, p_last_id, now())
  on conflict(person, thread_key) do update
    set last_read_id = greatest(dmeas.dm_reads.last_read_id, excluded.last_read_id),
        updated = now();
end $$;

-- 7. Publish & close internal emergency announcements / shared incident briefings
create or replace function public.dmeas_announce(
  p_title text,
  p_body text,
  p_priority text default 'urgent',
  p_audience text default 'All Agencies & Teams',
  p_incident uuid default null
) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  me dmeas.people;
  clean_title text := nullif(trim(coalesce(p_title, '')), '');
  clean_body text := nullif(trim(coalesce(p_body, '')), '');
  clean_priority text := lower(trim(coalesce(p_priority, 'urgent')));
  clean_audience text := coalesce(nullif(trim(coalesce(p_audience, '')), ''), 'All Agencies & Teams');
  valid_audiences text[] := array[
    'All Agencies & Teams',
    'Police Department',
    'Hospital and Ambulance Service',
    'Fire and Rescue Service',
    'Local Government Authority',
    'Disaster Management Centre'
  ];
  new_id bigint;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  select * into me from dmeas.people where id = uid and enabled for share;
  if not found or me.role not in ('authority', 'department') then
    raise exception 'Only Authorities and Department Officers can publish emergency announcements';
  end if;
  if clean_title is null or length(clean_title) < 3 or length(clean_title) > 140 then
    raise exception 'Enter an announcement title between 3 and 140 characters';
  end if;
  if clean_body is null or length(clean_body) < 3 or length(clean_body) > 1500 then
    raise exception 'Enter announcement details between 3 and 1500 characters';
  end if;
  if clean_priority not in ('normal', 'urgent', 'critical') then
    raise exception 'Choose a valid priority level';
  end if;
  if not (clean_audience = any(valid_audiences)) then
    raise exception 'Select a valid target audience';
  end if;
  if p_incident is not null and not exists(select 1 from dmeas.incidents where id = p_incident) then
    raise exception 'Linked incident does not exist';
  end if;

  insert into dmeas.announcements(author, title, body, priority, audience, incident)
  values (uid, clean_title, clean_body, clean_priority, clean_audience, p_incident)
  returning id into new_id;

  insert into dmeas.audit(actor, action, target, reason)
  values (uid, 'announce', p_incident, upper(clean_priority) || ' -> ' || clean_audience || ': ' || left(clean_title, 120));

  return new_id;
end $$;

create or replace function public.dmeas_announce_close(p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  me dmeas.people;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  select * into me from dmeas.people where id = uid and enabled for share;
  if not found or me.role not in ('authority', 'admin', 'department') then
    raise exception 'Insufficient permissions';
  end if;

  update dmeas.announcements
  set active = false
  where id = p_id
    and active = true
    and (me.role in ('authority', 'admin') or author = uid);

  if not found then
    raise exception 'Announcement not found or cannot be archived';
  end if;
end $$;

revoke all on function public.dmeas_dm_list() from public, anon;
revoke all on function public.dmeas_dm_send(text, uuid, text) from public, anon;
revoke all on function public.dmeas_dm_read(text, bigint) from public, anon;
revoke all on function public.dmeas_announce(text, text, text, text, uuid) from public, anon;
revoke all on function public.dmeas_announce_close(bigint) from public, anon;

grant execute on function public.dmeas_dm_list() to authenticated;
grant execute on function public.dmeas_dm_send(text, uuid, text) to authenticated;
grant execute on function public.dmeas_dm_read(text, bigint) to authenticated;
grant execute on function public.dmeas_announce(text, text, text, text, uuid) to authenticated;
grant execute on function public.dmeas_announce_close(bigint) to authenticated;

commit;
  c record;
begin
  for c in
    select conname
    from pg_constraint
    where conrelid = 'dmeas.direct_messages'::regclass
      and contype = 'c'
  loop
    execute format('alter table dmeas.direct_messages drop constraint %I', c.conname);
  end loop;
end $$;

alter table dmeas.direct_messages
  add constraint dm_kind_valid check (kind in ('helpdesk', 'team', 'coordination')),
  add constraint dm_body_valid check (length(trim(body)) between 1 and 1000),
  add constraint dm_target_valid check (
    (kind = 'helpdesk' and civilian_id is not null and team_id is null)
    or (kind = 'team' and team_id is not null and civilian_id is null)
    or (kind = 'coordination' and civilian_id is null and team_id is null)
  );

create index if not exists dm_coordination_idx
  on dmeas.direct_messages (id desc)
  where kind = 'coordination';

-- 2. Create dmeas.announcements for internal emergency broadcasts & shared incident briefings
create table if not exists dmeas.announcements (
  id bigint generated always as identity primary key,
  author uuid not null references dmeas.people(id) on delete restrict,
  title text not null check (length(trim(title)) between 3 and 140),
  body text not null check (length(trim(body)) between 3 and 1500),
  priority text not null default 'urgent' check (priority in ('normal', 'urgent', 'critical')),
  audience text not null default 'All Agencies & Teams',
  incident uuid references dmeas.incidents(id) on delete set null,
  active boolean not null default true,
  created timestamptz not null default now()
);

create index if not exists announcements_active_created
  on dmeas.announcements (created desc)
  where active = true;

revoke all on table dmeas.announcements from public, anon, authenticated;
alter table dmeas.announcements enable row level security;

-- Helper functions (idempotent in case harden-nfr.sql has not been run yet)
create or replace function dmeas.my_role() returns text
language sql stable security definer set search_path = '' as $$
  select role from dmeas.people where id = auth.uid() and enabled = true
$$;

create or replace function dmeas.my_department() returns text
language sql stable security definer set search_path = '' as $$
  select department from dmeas.people where id = auth.uid() and enabled = true
$$;

create or replace function dmeas.my_team() returns uuid
language sql stable security definer set search_path = '' as $$
  select team from dmeas.people where id = auth.uid() and enabled = true
$$;

-- Role-scoped Realtime SELECT policies (civilians cannot read internal channels or announcements)
grant select on dmeas.direct_messages to authenticated;
drop policy if exists dm_participants_realtime on dmeas.direct_messages;
create policy dm_participants_realtime on dmeas.direct_messages
  for select to authenticated
  using (
    (select dmeas.my_role()) in ('authority', 'admin', 'department')
    or (
      (select dmeas.my_role()) = 'civilian'
      and kind = 'helpdesk'
      and civilian_id = (select auth.uid())
    )
    or (
      (select dmeas.my_role()) = 'responder'
      and (
        kind = 'coordination'
        or (kind = 'team' and team_id = (select dmeas.my_team()))
      )
    )
  );

grant select on dmeas.announcements to authenticated;
drop policy if exists announcements_staff_realtime on dmeas.announcements;
create policy announcements_staff_realtime on dmeas.announcements
  for select to authenticated
  using ((select dmeas.my_role()) in ('authority', 'admin', 'department', 'responder'));

-- Register dmeas.announcements & dmeas.direct_messages in supabase_realtime
do $$
declare
  tbl text;
begin
  if exists (
    select 1 from pg_publication where pubname = 'supabase_realtime' and not puballtables
  ) then
    foreach tbl in array array['direct_messages', 'announcements'] loop
      if not exists (
        select 1 from pg_publication_tables
        where pubname = 'supabase_realtime' and schemaname = 'dmeas' and tablename = tbl
      ) then
        execute format('alter publication supabase_realtime add table dmeas.%I', tbl);
      end if;
    end loop;
  end if;
end $$;

-- 3. Update public.dmeas_dm_list() to include coordination room + internal emergency announcements
create or replace function public.dmeas_dm_list() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  me dmeas.people;
  staff boolean;
  dept_user boolean;
  team_dept text;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  select * into me from dmeas.people where id = uid and enabled;
  if not found then raise exception 'Account unavailable'; end if;

  staff := me.role in ('authority', 'admin');
  dept_user := me.role = 'department';
  if me.role = 'responder' and me.team is not null then
    select department into team_dept from dmeas.teams where id = me.team;
  end if;

  return jsonb_build_object(
    'me', to_jsonb(me),
    'messages', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', m.id,
          'kind', m.kind,
          'civilian_id', m.civilian_id,
          'team_id', m.team_id,
          'thread_key', case
            when m.kind = 'coordination' then 'coordination:all'
            when m.kind = 'helpdesk' then 'helpdesk:' || m.civilian_id::text
            else 'team:' || m.team_id::text
          end,
          'sender', m.sender,
          'sender_name', p.name,
          'sender_role', p.role,
          'sender_department', p.department,
          'mine', m.sender = uid,
          'body', m.body,
          'created', m.created
        )
        order by m.id asc
      )
      from dmeas.direct_messages m
      join dmeas.people p on p.id = m.sender
      where staff
         or (me.role <> 'civilian' and m.kind = 'coordination')
         or (me.role = 'civilian' and m.kind = 'helpdesk' and m.civilian_id = uid)
         or (me.role = 'responder' and me.team is not null and m.kind = 'team' and m.team_id = me.team)
         or (dept_user and me.department is not null and m.kind = 'team' and exists(
           select 1 from dmeas.teams t where t.id = m.team_id and t.department = me.department
         ))
    ), '[]'::jsonb),
    'announcements', case
      when me.role = 'civilian' then '[]'::jsonb
      else coalesce((
        select jsonb_agg(
          jsonb_build_object(
            'id', a.id,
            'title', a.title,
            'body', a.body,
            'priority', a.priority,
            'audience', a.audience,
            'incident', a.incident,
            'incident_title', i.title,
            'incident_number', i.number,
            'author', a.author,
            'author_name', p.name,
            'author_role', p.role,
            'author_department', p.department,
            'mine', a.author = uid,
            'created', a.created
          )
          order by
            case a.priority when 'critical' then 1 when 'urgent' then 2 else 3 end,
            a.created desc
        )
        from dmeas.announcements a
        join dmeas.people p on p.id = a.author
        left join dmeas.incidents i on i.id = a.incident
        where a.active
          and (
            staff
            or a.audience = 'All Agencies & Teams'
            or (dept_user and a.audience = me.department)
            or (me.role = 'responder' and a.audience = team_dept)
            or a.author = uid
          )
      ), '[]'::jsonb)
    end,
    'civilians', case
      when staff then coalesce((
        select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name) order by p.name)
        from dmeas.people p
        where p.role = 'civilian' and p.enabled
      ), '[]'::jsonb)
      else '[]'::jsonb
    end,
    'teams', case
      when staff then coalesce((
        select jsonb_agg(
          jsonb_build_object('id', t.id, 'name', t.name, 'department', t.department, 'availability', t.availability)
          order by t.name
        )
        from dmeas.teams t where t.enabled
      ), '[]'::jsonb)
      when dept_user and me.department is not null then coalesce((
        select jsonb_agg(
          jsonb_build_object('id', t.id, 'name', t.name, 'department', t.department, 'availability', t.availability)
          order by t.name
        )
        from dmeas.teams t where t.enabled and t.department = me.department
      ), '[]'::jsonb)
      when me.role = 'responder' and me.team is not null then coalesce((
        select jsonb_agg(
          jsonb_build_object('id', t.id, 'name', t.name, 'department', t.department, 'availability', t.availability)
        )
        from dmeas.teams t where t.id = me.team
      ), '[]'::jsonb)
      else '[]'::jsonb
    end,
    'reads', coalesce((
      select jsonb_object_agg(r.thread_key, r.last_read_id)
      from dmeas.dm_reads r where r.person = uid
    ), '{}'::jsonb)
  );
end $$;

-- 4. Update public.dmeas_dm_send() to allow 'coordination' inter-agency messaging
create or replace function public.dmeas_dm_send(
  p_kind text,
  p_target uuid,
  p_body text
) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  me dmeas.people;
  clean_body text := nullif(trim(coalesce(p_body, '')), '');
  civ uuid := null;
  tm uuid := null;
  tkey text;
  msg_id bigint;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  select * into me from dmeas.people where id = uid and enabled for share;
  if not found then raise exception 'Account unavailable'; end if;
  if clean_body is null or length(clean_body) > 1000 then
    raise exception 'Enter a message between 1 and 1000 characters';
  end if;

  if p_kind = 'coordination' then
    if me.role not in ('authority', 'department', 'responder') then
      raise exception 'Only operational agencies and emergency teams can post in the Inter-Agency Command Room';
    end if;
    tkey := 'coordination:all';

  elsif me.role = 'civilian' then
    if p_kind <> 'helpdesk' then raise exception 'Insufficient permissions'; end if;
    civ := uid;
    tkey := 'helpdesk:' || civ::text;

  elsif me.role = 'responder' then
    if p_kind <> 'team' then raise exception 'Insufficient permissions'; end if;
    if me.team is null then raise exception 'Your account is not linked to a response team'; end if;
    tm := me.team;
    tkey := 'team:' || tm::text;

  elsif me.role = 'department' then
    if p_kind <> 'team' or me.department is null then raise exception 'Insufficient permissions'; end if;
    if p_target is null or not exists(
      select 1 from dmeas.teams where id = p_target and enabled and department = me.department
    ) then
      raise exception 'You can only message teams in your own department';
    end if;
    tm := p_target;
    tkey := 'team:' || tm::text;

  elsif me.role = 'authority' then
    if p_kind = 'helpdesk' then
      if p_target is null or not exists(select 1 from dmeas.people where id = p_target and role = 'civilian' and enabled) then
        raise exception 'Selected civilian account is unavailable';
      end if;
      civ := p_target;
      tkey := 'helpdesk:' || civ::text;
    elsif p_kind = 'team' then
      if p_target is null or not exists(select 1 from dmeas.teams where id = p_target and enabled) then
        raise exception 'Selected response team is unavailable';
      end if;
      tm := p_target;
      tkey := 'team:' || tm::text;
    else
      raise exception 'Invalid message channel';
    end if;

  else
    raise exception 'System administrators have read-only oversight of messages';
  end if;

  insert into dmeas.direct_messages(kind, civilian_id, team_id, sender, body)
  values(p_kind, civ, tm, uid, clean_body)
  returning id into msg_id;

  insert into dmeas.dm_reads(person, thread_key, last_read_id, updated)
  values(uid, tkey, msg_id, now())
  on conflict(person, thread_key) do update
    set last_read_id = greatest(dmeas.dm_reads.last_read_id, excluded.last_read_id),
        updated = now();

  return msg_id;
end $$;

-- 5. Publish & close internal emergency announcements / shared incident briefings
create or replace function public.dmeas_announce(
  p_title text,
  p_body text,
  p_priority text default 'urgent',
  p_audience text default 'All Agencies & Teams',
  p_incident uuid default null
) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  me dmeas.people;
  clean_title text := nullif(trim(coalesce(p_title, '')), '');
  clean_body text := nullif(trim(coalesce(p_body, '')), '');
  clean_priority text := lower(trim(coalesce(p_priority, 'urgent')));
  clean_audience text := coalesce(nullif(trim(coalesce(p_audience, '')), ''), 'All Agencies & Teams');
  valid_audiences text[] := array[
    'All Agencies & Teams',
    'Police Department',
    'Hospital and Ambulance Service',
    'Fire and Rescue Service',
    'Local Government Authority',
    'Disaster Management Centre'
  ];
  new_id bigint;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  select * into me from dmeas.people where id = uid and enabled for share;
  if not found or me.role not in ('authority', 'department') then
    raise exception 'Only Authorities and Department Officers can publish emergency announcements';
  end if;
  if clean_title is null or length(clean_title) < 3 or length(clean_title) > 140 then
    raise exception 'Enter an announcement title between 3 and 140 characters';
  end if;
  if clean_body is null or length(clean_body) < 3 or length(clean_body) > 1500 then
    raise exception 'Enter announcement details between 3 and 1500 characters';
  end if;
  if clean_priority not in ('normal', 'urgent', 'critical') then
    raise exception 'Choose a valid priority level';
  end if;
  if not (clean_audience = any(valid_audiences)) then
    raise exception 'Select a valid target audience';
  end if;
  if p_incident is not null and not exists(select 1 from dmeas.incidents where id = p_incident) then
    raise exception 'Linked incident does not exist';
  end if;

  insert into dmeas.announcements(author, title, body, priority, audience, incident)
  values (uid, clean_title, clean_body, clean_priority, clean_audience, p_incident)
  returning id into new_id;

  insert into dmeas.audit(actor, action, target, reason)
  values (uid, 'announce', p_incident, upper(clean_priority) || ' -> ' || clean_audience || ': ' || left(clean_title, 120));

  return new_id;
end $$;

create or replace function public.dmeas_announce_close(p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  me dmeas.people;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  select * into me from dmeas.people where id = uid and enabled for share;
  if not found or me.role not in ('authority', 'admin', 'department') then
    raise exception 'Insufficient permissions';
  end if;

  update dmeas.announcements
  set active = false
  where id = p_id
    and active = true
    and (me.role in ('authority', 'admin') or author = uid);

  if not found then
    raise exception 'Announcement not found or cannot be archived';
  end if;
end $$;

revoke all on function public.dmeas_dm_list() from public, anon;
revoke all on function public.dmeas_dm_send(text, uuid, text) from public, anon;
revoke all on function public.dmeas_announce(text, text, text, text, uuid) from public, anon;
revoke all on function public.dmeas_announce_close(bigint) from public, anon;

grant execute on function public.dmeas_dm_list() to authenticated;
grant execute on function public.dmeas_dm_send(text, uuid, text) to authenticated;
grant execute on function public.dmeas_announce(text, text, text, text, uuid) to authenticated;
grant execute on function public.dmeas_announce_close(bigint) to authenticated;

commit;