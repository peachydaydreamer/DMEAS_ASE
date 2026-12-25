-- DMEAS | Emergency Responder role, multi-team dispatch, 6-step progress, completion notes & availability
-- Run once in Supabase SQL Editor on an existing DMEAS database (after setup.sql).
begin;

-- 1. Extend dmeas.people: add 'responder' role and team link
alter table dmeas.people
  add column if not exists team uuid references dmeas.teams(id) on delete set null;

do $$
declare
  c record;
begin
  for c in
    select conname
    from pg_constraint
    where conrelid = 'dmeas.people'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%role%'
  loop
    execute format('alter table dmeas.people drop constraint %I', c.conname);
  end loop;
end $$;

alter table dmeas.people
  add constraint people_role_check
  check (role in ('civilian', 'authority', 'responder', 'admin'));

create index if not exists people_by_team on dmeas.people(team);

-- 2. Extend dmeas.teams: add team availability status
alter table dmeas.teams
  add column if not exists availability text not null default 'available';

do $$
declare
  c record;
begin
  for c in
    select conname
    from pg_constraint
    where conrelid = 'dmeas.teams'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%availability%'
  loop
    execute format('alter table dmeas.teams drop constraint %I', c.conname);
  end loop;
end $$;

alter table dmeas.teams
  add constraint teams_availability_check
  check (availability in ('available', 'standby', 'off_duty'));

-- 3. Extend dmeas.assignments: allow multiple teams per incident, 6-step progress & completion notes
drop index if exists dmeas.one_active_incident;

do $$
declare
  c record;
begin
  for c in
    select conname
    from pg_constraint
    where conrelid = 'dmeas.assignments'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%status%'
  loop
    execute format('alter table dmeas.assignments drop constraint %I', c.conname);
  end loop;
end $$;

update dmeas.assignments set status = 'received' where status = 'dispatched';

alter table dmeas.assignments
  alter column status set default 'received',
  add constraint assignments_status_check
    check (status in ('received', 'accepted', 'en_route', 'on_scene', 'in_progress', 'completed', 'cancelled'));

alter table dmeas.assignments
  add column if not exists completion_notes text
    check (completion_notes is null or length(trim(completion_notes)) between 1 and 1000),
  add column if not exists completed_at timestamptz;

-- 4. Allow assigned responders to read incident evidence in private storage
create or replace function dmeas.file_access(k text, operation text) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(
    select 1
    from dmeas.people p
    where p.id = auth.uid()
      and p.enabled
      and case
        when operation = 'read' then (
          split_part(k, '/', 1) = p.id::text
          or (p.role = 'authority' and exists(select 1 from dmeas.incidents i where i.evidence = k))
          or (
            p.role = 'responder'
            and p.team is not null
            and exists(
              select 1
              from dmeas.incidents i
              join dmeas.assignments a on a.incident = i.id
              where i.evidence = k and a.team = p.team
            )
          )
        )
        else
          p.role in ('authority', 'civilian')
          and split_part(k, '/', 1) = p.id::text
          and k ~ '^[a-f0-9-]{36}/[a-f0-9-]{36}[.](jpg|png|webp|mp4|webm)$'
          and not exists(select 1 from dmeas.incidents i where i.evidence = k)
      end
  )
$$;

-- 5. Update dmeas.workspace() with role-scoped data for responders
create or replace function dmeas.workspace() returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  uid uuid := auth.uid();
  me dmeas.people;
  staff boolean;
  officer boolean;
  responder boolean;
begin
  if uid is null then raise exception 'Sign in first'; end if;

  insert into dmeas.people(id, name)
  select u.id, coalesce(nullif(left(trim(u.raw_user_meta_data->>'full_name'), 100), ''), 'Member')
  from auth.users u where u.id = uid
  on conflict do nothing;

  select * into strict me from dmeas.people where id = uid;
  if not me.enabled then raise exception 'Account suspended'; end if;

  staff := me.role in ('authority', 'admin');
  officer := me.role = 'authority';
  responder := me.role = 'responder';

  return jsonb_build_object(
    'me', to_jsonb(me),
    'place', (select to_jsonb(p) from dmeas.places p where p.person = uid),
    'reports', (
      select jsonb_agg(
        (to_jsonb(i) - 'owner' - 'evidence') || jsonb_build_object(
          'evidence', case when officer or i.owner = uid or responder then i.evidence end
          )
        order by i.number desc
      )
      from dmeas.incidents i
      where staff
         or i.owner = uid
         or (
           responder
           and me.team is not null
           and exists(select 1 from dmeas.assignments a where a.incident = i.id and a.team = me.team)
         )
          ),
    'events', (
      select jsonb_agg(to_jsonb(e) - 'actor' order by e.id)
      from dmeas.events e
      join dmeas.incidents i on i.id = e.incident
      where staff
         or i.owner = uid
         or exists(select 1 from dmeas.alerts al join dmeas.inbox b on b.alert = al.id where al.incident = i.id and b.person = uid)
         or (
           responder
           and me.team is not null
           and exists(select 1 from dmeas.assignments a where a.incident = i.id and a.team = me.team)
         )
    ),
    'alerts', (
      select jsonb_agg(
        (to_jsonb(al) - 'actor') || jsonb_build_object(
          'title', i.title,
          'label', i.label,
          'severity', i.severity,
          'department', i.department,
          'lat', i.lat,
          'lng', i.lng,
          'seen', b.seen,
          'active', al.ended is null and al.expires > now(),
          'recipients', case when staff then (select count(*) from dmeas.inbox n where n.alert = al.id) end
        )
        order by al.created desc
      )
      from dmeas.alerts al
      join dmeas.incidents i on al.incident = i.id
      left join dmeas.inbox b on b.alert = al.id and b.person = uid
      where staff
         or b.person = uid
         or (
           responder
           and me.team is not null
           and exists(select 1 from dmeas.assignments a where a.incident = al.incident and a.team = me.team)
         )
    ),
    'shelters', (
      select jsonb_agg(to_jsonb(s) order by s.name)
      from dmeas.shelters s
      where staff or s.open
    ),
    'teams', case
      when staff then (select jsonb_agg(to_jsonb(t) order by t.name) from dmeas.teams t)
      when responder and me.team is not null then (
        select jsonb_agg(to_jsonb(t) order by t.name)
        from dmeas.teams t
        where t.id = me.team
           or exists(
             select 1
             from dmeas.assignments a1
             join dmeas.assignments a2 on a1.incident = a2.incident
             where a1.team = me.team and a2.team = t.id
           )
      )
    end,
    'assignments', case
      when staff then (select jsonb_agg(to_jsonb(a) order by a.created desc) from dmeas.assignments a)
      when responder and me.team is not null then (
        select jsonb_agg(to_jsonb(a) order by a.created desc)
        from dmeas.assignments a
        where a.team = me.team
           or exists(select 1 from dmeas.assignments mine where mine.incident = a.incident and mine.team = me.team)
      )
      end,
    'messages', case
      when officer then (
        select jsonb_agg((to_jsonb(m) - 'actor') || jsonb_build_object('name', p.name, 'role', p.role) order by m.id)
        from dmeas.messages m
        join dmeas.people p on p.id = m.actor
      )
      when responder and me.team is not null then (
        select jsonb_agg((to_jsonb(m) - 'actor') || jsonb_build_object('name', p.name, 'role', p.role) order by m.id)
        from dmeas.messages m
        join dmeas.people p on p.id = m.actor
        where exists(select 1 from dmeas.assignments a where a.incident = m.incident and a.team = me.team)
      )
    end,
    'people', case
      when me.role = 'admin' then (
        select jsonb_agg(to_jsonb(p) || jsonb_build_object('email', u.email) order by p.created desc)
        from dmeas.people p
        join auth.users u on u.id = p.id
      )
    end,
    'logs', case
      when me.role = 'admin' then (
        select jsonb_agg(to_jsonb(l) order by l.id desc)
        from (select * from dmeas.audit order by id desc limit 200) l
      )
    end
       end
  );
end $$;
-- 6. Update dmeas.change() for responder role, team assignment, availability & 6-step progress
create or replace function dmeas.change(op text, payload jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare
  uid uuid := auth.uid();
  kind text;
  my_team uuid;
  ref uuid := nullif(payload->>'id', '')::uuid;
  target_team uuid := nullif(payload->>'team', '')::uuid;
  team_name text;
  i dmeas.incidents;
  a dmeas.assignments;
  next_stage text := payload->>'stage';
  next_avail text := payload->>'availability';
  note text := nullif(trim(payload->>'message'), '');
  file_key text := payload->>'evidence';
  route_data jsonb := coalesce(payload->'route', '[]'::jsonb);
  lat1 double precision := (payload->>'lat')::double precision;
  lng1 double precision := (payload->>'lng')::double precision;
begin
select role, team into kind, my_team from dmeas.people where id = uid and enabled for share;
  if kind is null then raise exception 'Account unavailable'; end if;
  
  if op = 'save_location' and kind = 'civilian' then
    insert into dmeas.places values(uid, payload->>'label', lat1, lng1, payload->>'source', (payload->>'alerts')::boolean)
      on conflict(person) do update set
        label = excluded.label, lat = excluded.lat, lng = excluded.lng,
        source = excluded.source, alerts = excluded.alerts;
    return;

  elsif op = 'forget_location' and kind = 'civilian' then
    delete from dmeas.places where person = uid;
    return;

  elsif op = 'read' and kind = 'civilian' then
    update dmeas.inbox set seen = coalesce(seen, now()) where person = uid and alert = ref;
    return;

  elsif op = 'report' and kind in ('civilian', 'authority') then
    if file_key is not null and (
      split_part(file_key, '/', 1) <> uid::text
      or not exists(select 1 from storage.objects where bucket_id = 'dmeas-evidence' and name = file_key)
    ) then
    raise exception 'Evidence upload missing';
     end if;
    insert into dmeas.incidents(id, owner, title, category, severity, description, label, lat, lng, evidence, district)
    values(ref, uid, payload->>'title', payload->>'category', payload->>'severity', payload->>'description', payload->>'label', lat1, lng1, file_key, initcap(trim(payload->>'district')));
    insert into dmeas.events(incident, actor, stage, message) values(ref, uid, 'pending', 'Report submitted');
  
  elsif op = 'account' and kind = 'admin' then
    if note is null or length(note) > 250 or coalesce(payload->>'role', '') not in ('civilian', 'authority', 'responder') then
      raise exception 'Choose a valid role and provide a reason';
    end if;
    if payload->>'role' = 'responder' then
      if target_team is null then
        raise exception 'Select a verified response team for an emergency responder';
      end if;
      select name into team_name from dmeas.teams where id = target_team and enabled;
      if team_name is null then
        raise exception 'Selected response team does not exist';
      end if;
    else
      target_team := null;
    end if;
    update dmeas.people
      set enabled = (payload->>'enabled')::boolean,
          role = payload->>'role',
          team = target_team
        where id = ref and role <> 'admin' and id <> uid;
    if not found then raise exception 'Account cannot be edited'; end if;
    note := concat(
      payload->>'role',
      case when team_name is not null then ' (' || team_name || ')' else '' end,
      ' / enabled=', payload->>'enabled',
      ' / ', note
    );

  elsif op = 'team_availability' and kind = 'responder' then
    if my_team is null then raise exception 'Your account is not linked to a response team'; end if;
    if coalesce(next_avail, '') not in ('available', 'standby', 'off_duty') then
      raise exception 'Choose a valid availability status';
    end if;
    if next_avail = 'off_duty' and exists(
      select 1 from dmeas.assignments where team = my_team and status not in ('completed', 'cancelled')
    ) then
      raise exception 'Complete your active assignment before going off duty';
    end if;
    update dmeas.teams set availability = next_avail where id = my_team;
    ref := my_team;
    note := next_avail;

    elsif kind = 'responder' then
    if my_team is null then raise exception 'Your account is not linked to a response team'; end if;
    select * into i from dmeas.incidents where id = ref for update;
    if not found or i.stage in ('pending', 'resolved', 'rejected') then
      raise exception 'This incident is unavailable or closed';
    end if;

    if op = 'message' then
      if note is null or length(note) > 1000 then raise exception 'Enter a valid message'; end if;
      if not exists(select 1 from dmeas.assignments where incident = ref and team = my_team) then
        raise exception 'Your team is not assigned to this incident';
      end if;
      insert into dmeas.messages(incident, actor, body) values(ref, uid, note);

    elsif op in ('progress', 'position') then
      select * into a from dmeas.assignments
        where incident = ref
          and id = (payload->>'assignment')::uuid
          and team = my_team
          and status not in ('completed', 'cancelled')
            for update;
      if not found then raise exception 'No active assignment for your team'; end if;
      select name into team_name from dmeas.teams where id = a.team;
      
      if op = 'position' and lat1 is not null and lng1 is not null then
        update dmeas.assignments set lat = lat1, lng = lng1, updated = now() where id = a.id;
      elsif op = 'progress' and next_stage = case a.status
        when 'received' then 'accepted'
        when 'accepted' then 'en_route'
        when 'en_route' then 'on_scene'
        when 'on_scene' then 'in_progress'
        when 'in_progress' then 'completed'
        else null
      end then
        if next_stage = 'completed' then
          if note is null or length(note) > 1000 then
            raise exception 'Provide completion notes before completing the response';
          end if;
          update dmeas.assignments
            set status = 'completed', lat = null, lng = null,
                completion_notes = note, completed_at = now(), updated = now()
            where id = a.id;
          insert into dmeas.events(incident, actor, stage, message)
          values(ref, uid, 'completed', left(team_name || ' completed response: ' || note, 500));
        else
          update dmeas.assignments set status = next_stage, updated = now() where id = a.id;
          insert into dmeas.events(incident, actor, stage, message)
          values(
            ref, uid, next_stage,
            team_name || ': ' || case next_stage
              when 'accepted' then 'Assignment accepted'
              when 'en_route' then 'En route'
              when 'on_scene' then 'Arrived on scene'
              when 'in_progress' then 'Response in progress'
              else replace(next_stage, '_', ' ')
            end
          );
        end if;
      else
        raise exception 'Invalid response progress update';
      end if;
    else
      raise exception 'Insufficient permissions';
    end if;

    elsif kind <> 'authority' then
        raise exception 'Insufficient permissions';

    elsif op = 'team' then
        insert into dmeas.teams(name, department)
        values(trim(payload->>'name'), trim(payload->>'department'))
        returning id into ref;
    
    elsif op = 'shelter' then
    if jsonb_typeof(route_data) <> 'array' then raise exception 'Invalid route'; end if;
    if jsonb_array_length(route_data) > 15 or exists (
      select 1 from jsonb_array_elements(route_data) as pts(pt)
      where not coalesce(
        jsonb_typeof(pt->'lat') = 'number' and jsonb_typeof(pt->'lng') = 'number'
        and (pt->>'lat')::numeric between -90 and 90 and (pt->>'lng')::numeric between -180 and 180,
        false
      )
    ) then raise exception 'Check the route points'; end if;

    if ref is null then
      insert into dmeas.shelters(name, label, lat, lng, capacity, occupied, open, kind, route)
      values(payload->>'name', payload->>'label', lat1, lng1, (payload->>'capacity')::int, (payload->>'occupied')::int, (payload->>'open')::boolean, payload->>'kind', route_data)
      returning id into ref;
    else
      update dmeas.shelters
        set name = payload->>'name', label = payload->>'label', lat = lat1, lng = lng1,
            capacity = (payload->>'capacity')::int, occupied = (payload->>'occupied')::int,
            open = (payload->>'open')::boolean, kind = payload->>'kind', route = route_data,
            revision = revision + 1
        where id = ref and revision = (payload->>'revision')::int;
      if not found then raise exception 'Shelter changed. Refresh before editing.'; end if;
    end if;

    else
    select * into i from dmeas.incidents where id = ref for update;
    if not found or i.stage in ('resolved', 'rejected') then
      raise exception 'This incident is unavailable or closed';
    end if;

    if op = 'review' and i.stage = 'pending' and next_stage in ('verified', 'rejected') then
      if note is null or length(note) > 500 then raise exception 'Provide a review reason'; end if;
      update dmeas.incidents set stage = next_stage where id = ref;
      insert into dmeas.events(incident, actor, stage, message) values(ref, uid, next_stage, 'Report ' || next_stage);
      if next_stage = 'verified' then
        perform dmeas.broadcast(
          i,
          'Verified incident near ' || i.label || '. Check the incident timeline for updates.',
          case i.severity when 'critical' then 20 when 'high' then 10 when 'medium' then 5 else 2 end
        );
      end if;

      elsif i.stage = 'pending' then
      raise exception 'Review the report first';

      elsif op = 'message' then
      insert into dmeas.messages(incident, actor, body) values(ref, uid, note);

      elsif op = 'alert' then
      perform dmeas.broadcast(i, note, (payload->>'radius')::int);

      elsif op = 'end_alert' then
      update dmeas.alerts set ended = now()
        where incident = ref and id = (payload->>'alert')::uuid and ended is null and expires > now();
      if not found then raise exception 'This alert is already inactive'; end if;

      elsif op = 'assign' then
      select name into team_name from dmeas.teams where id = target_team and enabled and availability = 'available';
      if team_name is null then raise exception 'Team unavailable'; end if;
      insert into dmeas.assignments(incident, team, status) values(ref, target_team, 'received');
      insert into dmeas.events(incident, actor, stage, message)
      values(ref, uid, 'received', team_name || ': Assignment received');

      elsif op in ('progress', 'position') then
      select * into a from dmeas.assignments
        where incident = ref and id = (payload->>'assignment')::uuid and status not in ('completed', 'cancelled')
        for update;
      if not found then raise exception 'No active assignment'; end if;
      select name into team_name from dmeas.teams where id = a.team;

      if op = 'position' and lat1 is not null and lng1 is not null then
        update dmeas.assignments set lat = lat1, lng = lng1, updated = now() where id = a.id;
      elsif op = 'progress' and (
        next_stage = 'cancelled'
        or next_stage = case a.status
          when 'received' then 'accepted'
          when 'accepted' then 'en_route'
          when 'en_route' then 'on_scene'
          when 'on_scene' then 'in_progress'
          when 'in_progress' then 'completed'
          else null
        end
      ) then
        if next_stage = 'completed' then
          if note is null or length(note) > 1000 then
            raise exception 'Provide completion notes before completing the response';
          end if;
          update dmeas.assignments
            set status = 'completed', lat = null, lng = null,
                completion_notes = note, completed_at = now(), updated = now()
            where id = a.id;
          insert into dmeas.events(incident, actor, stage, message)
          values(ref, uid, 'completed', left(team_name || ' completed response: ' || note, 500));
        lsif next_stage = 'cancelled' then
          update dmeas.assignments set status = 'cancelled', lat = null, lng = null, updated = now() where id = a.id;
          insert into dmeas.events(incident, actor, stage, message)
          values(ref, uid, 'cancelled', team_name || ': Dispatch cancelled');
        else
          update dmeas.assignments set status = next_stage, updated = now() where id = a.id;
          insert into dmeas.events(incident, actor, stage, message)
          values(
            ref, uid, next_stage,
            team_name || ': ' || case next_stage
              when 'accepted' then 'Assignment accepted'
              when 'en_route' then 'En route'
              when 'on_scene' then 'Arrived on scene'
              when 'in_progress' then 'Response in progress'
              else replace(next_stage, '_', ' ')
            end
          );
        end if;
      else
        raise exception 'Invalid team update';
      end if;

      elsif op = 'stage' then
      if not coalesce(
        (i.stage = 'verified' and next_stage in ('under_investigation', 'area_evacuated', 'under_control'))
        or (i.stage = 'under_investigation' and next_stage in ('area_evacuated', 'under_control'))
        or (i.stage = 'area_evacuated' and next_stage = 'under_control')
        or (i.stage = 'under_control' and next_stage = 'resolved'),
        false
      ) then
        raise exception 'Refresh the timeline and choose a valid stage';
      end if;
      if next_stage = 'resolved' and (
        exists(select 1 from dmeas.assignments where incident = ref and status not in ('completed', 'cancelled'))
        or exists(select 1 from dmeas.alerts where incident = ref and expires > now() and ended is null)
      ) then
        raise exception 'Finish all team assignments and end active alerts before resolving';
      end if;
      update dmeas.incidents set stage = next_stage where id = ref;
      insert into dmeas.events(incident, actor, stage, message) values(ref, uid, next_stage, note);

      else
      raise exception 'Unknown action';
    end if;
  end if;

  insert into dmeas.audit(actor, action, target, reason)
  values(uid, op, ref, case when op in ('account', 'review', 'team_availability') then note end);
end $$;

commit;