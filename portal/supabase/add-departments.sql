-- DMEAS | 5 Dedicated Department Portals (Police, Hospital & Ambulance, Fire & Rescue, Local Govt, DMC)
-- Workflow: Civilian reports -> Central Authority verifies & forwards to Department(s) -> Department Portal assigns ONLY its own teams -> Responder executes 6-step response
-- Run once in Supabase SQL Editor (after setup.sql, add-responders.sql, and add-sos-media-auto-alerts.sql).
begin;

-- 1. Extend dmeas.people: add 'department' role and assigned department column
alter table dmeas.people
  add column if not exists department text;

do $$
declare
  c record;
begin
  for c in
    select conname
    from pg_constraint
    where conrelid = 'dmeas.people'::regclass
      and contype = 'c'
      and (pg_get_constraintdef(oid) ilike '%role%' or pg_get_constraintdef(oid) ilike '%department%')
  loop
    execute format('alter table dmeas.people drop constraint %I', c.conname);
  end loop;
end $$;

alter table dmeas.people
  add constraint people_role_check
    check (role in ('civilian', 'authority', 'department', 'responder', 'admin')),
  add constraint people_department_check
    check (
      department is null
      or department in (
        'Police Department',
        'Hospital and Ambulance Service',
        'Fire and Rescue Service',
        'Local Government Authority',
        'Disaster Management Centre'
      )
    );

create index if not exists people_by_department on dmeas.people(department);

-- 2. Normalize existing dmeas.teams department values into the 5 official portals
update dmeas.teams
set department = case
  when department ilike '%fire%' then 'Fire and Rescue Service'
  when department ilike '%medical%' or department ilike '%hospital%' or department ilike '%ambulance%' then 'Hospital and Ambulance Service'
  when department ilike '%police%' or department ilike '%traffic%' then 'Police Department'
  when department ilike '%local%' then 'Local Government Authority'
  else 'Disaster Management Centre'
end;

do $$
declare
  c record;
begin
  for c in
    select conname
    from pg_constraint
    where conrelid = 'dmeas.teams'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%department%'
  loop
    execute format('alter table dmeas.teams drop constraint %I', c.conname);
  end loop;
end $$;

alter table dmeas.teams
  add constraint teams_department_check
  check (
    department in (
      'Police Department',
      'Hospital and Ambulance Service',
      'Fire and Rescue Service',
      'Local Government Authority',
      'Disaster Management Centre'
    )
  );

-- 3. Add assigned_departments array to dmeas.incidents (multi-agency forwarding & backup requests)
alter table dmeas.incidents
  add column if not exists assigned_departments text[] not null default '{}'::text[];

create index if not exists incidents_by_assigned_departments
  on dmeas.incidents using gin(assigned_departments);

-- Backfill already-verified historical incidents so their matching department portal can see them
update dmeas.incidents
set assigned_departments = array[
  case category
    when 'Fire' then 'Fire and Rescue Service'
    when 'Medical' then 'Hospital and Ambulance Service'
    when 'Road accident' then 'Police Department'
    when 'Infrastructure' then 'Local Government Authority'
    else 'Disaster Management Centre'
  end
]
where stage <> 'pending'
  and stage <> 'rejected'
  and coalesce(array_length(assigned_departments, 1), 0) = 0;

-- 4. Update dmeas.file_access so Department Officers can view evidence on incidents forwarded to their department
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
          or (
            p.role = 'authority'
            and (
              exists(select 1 from dmeas.incidents i where i.evidence = k)
              or exists(select 1 from dmeas.sos s where s.evidence = k)
            )
          )
          or (
            p.role = 'department'
            and p.department is not null
            and exists(
              select 1
              from dmeas.incidents i
              where i.evidence = k and p.department = any(i.assigned_departments)
            )
          )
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

-- 5. Update dmeas.workspace() with role-scoped data for the 5 Department Portals
create or replace function dmeas.workspace() returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  uid uuid := auth.uid();
  me dmeas.people;
  staff boolean;
  officer boolean;
  dept_user boolean;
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
  dept_user := me.role = 'department';
  responder := me.role = 'responder';

  return jsonb_build_object(
    'me', to_jsonb(me),
    'place', (select to_jsonb(p) from dmeas.places p where p.person = uid),
    'reports', (
      select jsonb_agg(
        (to_jsonb(i) - 'owner' - 'evidence') || jsonb_build_object(
          'evidence', case when officer or i.owner = uid or dept_user or responder then i.evidence end
        )
        order by i.number desc
      )
      from dmeas.incidents i
      where staff
         or i.owner = uid
         or (
           dept_user
           and me.department is not null
           and me.department = any(i.assigned_departments)
         )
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
           dept_user
           and me.department is not null
           and me.department = any(i.assigned_departments)
         )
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
           dept_user
           and me.department is not null
           and me.department = any(i.assigned_departments)
         )
         or (
           responder
           and me.team is not null
           and exists(select 1 from dmeas.assignments a where a.incident = al.incident and a.team = me.team)
         )
    ),
    'shelters', (
      select jsonb_agg(to_jsonb(s) order by s.name)
      from dmeas.shelters s
      where staff or dept_user or s.open
    ),
    'teams', case
      when staff then (select jsonb_agg(to_jsonb(t) order by t.name) from dmeas.teams t)
      when dept_user and me.department is not null then (
        select jsonb_agg(to_jsonb(t) order by t.name)
        from dmeas.teams t
        where t.department = me.department
           or exists(
             select 1
             from dmeas.assignments a
             join dmeas.incidents i on i.id = a.incident
             where a.team = t.id and me.department = any(i.assigned_departments)
           )
      )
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
      when dept_user and me.department is not null then (
        select jsonb_agg(to_jsonb(a) order by a.created desc)
        from dmeas.assignments a
        join dmeas.teams t on t.id = a.team
        join dmeas.incidents i on i.id = a.incident
        where t.department = me.department
           or me.department = any(i.assigned_departments)
      )
      when responder and me.team is not null then (
        select jsonb_agg(to_jsonb(a) order by a.created desc)
        from dmeas.assignments a
        where a.team = me.team
           or exists(select 1 from dmeas.assignments mine where mine.incident = a.incident and mine.team = me.team)
      )
    end,
    'messages', case
      when officer then (
        select jsonb_agg(
          (to_jsonb(m) - 'actor') || jsonb_build_object('name', p.name, 'role', p.role, 'department', p.department)
          order by m.id
        )
        from dmeas.messages m
        join dmeas.people p on p.id = m.actor
      )
      when dept_user and me.department is not null then (
        select jsonb_agg(
          (to_jsonb(m) - 'actor') || jsonb_build_object('name', p.name, 'role', p.role, 'department', p.department)
          order by m.id
        )
        from dmeas.messages m
        join dmeas.people p on p.id = m.actor
        join dmeas.incidents i on i.id = m.incident
        where me.department = any(i.assigned_departments)
      )
      when responder and me.team is not null then (
        select jsonb_agg(
          (to_jsonb(m) - 'actor') || jsonb_build_object('name', p.name, 'role', p.role, 'department', p.department)
          order by m.id
        )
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
  );
end $$;

-- 6. Update dmeas.change(): Authority verifies & forwards; ONLY respective Department Portal registers & assigns its own teams
create or replace function dmeas.change(op text, payload jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare
  uid uuid := auth.uid();
  kind text;
  my_team uuid;
  my_dept text;
  valid_depts text[] := array[
    'Police Department',
    'Hospital and Ambulance Service',
    'Fire and Rescue Service',
    'Local Government Authority',
    'Disaster Management Centre'
  ];
  ref uuid := nullif(payload->>'id', '')::uuid;
  target_team uuid := nullif(payload->>'team', '')::uuid;
  target_dept text := nullif(trim(coalesce(payload->>'department', '')), '');
  depts_to_assign text[];
  team_name text;
  team_dept text;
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
  select role, team, department into kind, my_team, my_dept
  from dmeas.people where id = uid and enabled for share;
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
    if note is null or length(note) > 250 or coalesce(payload->>'role', '') not in ('civilian', 'authority', 'department', 'responder') then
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
      target_dept := null;
    elsif payload->>'role' = 'department' then
      if target_dept is null or not (target_dept = any(valid_depts)) then
        raise exception 'Select one of the 5 official departments for this officer';
      end if;
      target_team := null;
    else
      target_team := null;
      target_dept := null;
    end if;

    update dmeas.people
      set enabled = (payload->>'enabled')::boolean,
          role = payload->>'role',
          team = target_team,
          department = target_dept
      where id = ref and role <> 'admin' and id <> uid;
    if not found then raise exception 'Account cannot be edited'; end if;

    note := concat(
      payload->>'role',
      case
        when team_name is not null then ' (' || team_name || ')'
        when target_dept is not null then ' (' || target_dept || ')'
        else ''
      end,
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
      elsif op = 'progress' and next_stage = (case a.status
        when 'received' then 'accepted'
        when 'accepted' then 'en_route'
        when 'en_route' then 'on_scene'
        when 'on_scene' then 'in_progress'
        when 'in_progress' then 'completed'
        else null
      end) then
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

  elsif kind = 'department' then
    if my_dept is null or not (my_dept = any(valid_depts)) then
      raise exception 'Your account is not linked to one of the 5 official departments';
    end if;

    if op = 'team' then
      insert into dmeas.teams(name, department)
      values(trim(payload->>'name'), my_dept)
      returning id into ref;

    else
      select * into i from dmeas.incidents where id = ref for update;
      if not found or i.stage in ('pending', 'resolved', 'rejected') then
        raise exception 'This incident is unavailable or closed';
      end if;
      if not (my_dept = any(i.assigned_departments)) then
        raise exception 'This incident has not been forwarded to your department';
      end if;

      if op = 'message' then
        if note is null or length(note) > 1000 then raise exception 'Enter a valid message'; end if;
        insert into dmeas.messages(incident, actor, body) values(ref, uid, note);

      elsif op = 'request_backup' then
        if target_dept is null or not (target_dept = any(valid_depts)) then
          raise exception 'Choose a valid department for backup';
        end if;
        if target_dept = any(i.assigned_departments) then
          raise exception 'That department is already assigned to this incident';
        end if;
        update dmeas.incidents
          set assigned_departments = array_append(assigned_departments, target_dept)
          where id = ref;
        insert into dmeas.events(incident, actor, stage, message)
        values(
          ref, uid, i.stage,
          left(my_dept || ' requested backup from ' || target_dept || coalesce(': ' || note, ''), 500)
        );
        note := my_dept || ' -> ' || target_dept || coalesce(' / ' || note, '');

      elsif op = 'assign' then
        select name, department into team_name, team_dept
        from dmeas.teams
        where id = target_team and enabled and availability = 'available';
        if team_name is null then
          raise exception 'Team unavailable';
        end if;
        if team_dept <> my_dept then
          raise exception 'You can only assign response teams belonging to your own department';
        end if;
        insert into dmeas.assignments(incident, team, status) values(ref, target_team, 'received');
        insert into dmeas.events(incident, actor, stage, message)
        values(ref, uid, 'received', team_name || ' (' || my_dept || '): Assignment received');

      elsif op in ('progress', 'position') then
        select a.* into a
        from dmeas.assignments a
        join dmeas.teams t on t.id = a.team
        where a.incident = ref
          and a.id = (payload->>'assignment')::uuid
          and t.department = my_dept
          and a.status not in ('completed', 'cancelled')
        for update of a;
        if not found then raise exception 'No active assignment for your department'; end if;
        select name into team_name from dmeas.teams where id = a.team;

        if op = 'position' and lat1 is not null and lng1 is not null then
          update dmeas.assignments set lat = lat1, lng = lng1, updated = now() where id = a.id;
        elsif op = 'progress' and (
          next_stage = 'cancelled'
          or next_stage = (case a.status
            when 'received' then 'accepted'
            when 'accepted' then 'en_route'
            when 'en_route' then 'on_scene'
            when 'on_scene' then 'in_progress'
            when 'in_progress' then 'completed'
            else null
          end)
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
          elsif next_stage = 'cancelled' then
            update dmeas.assignments set status = 'cancelled', lat = null, lng = null, updated = now() where id = a.id;
            insert into dmeas.events(incident, actor, stage, message)
            values(ref, uid, 'cancelled', team_name || ': Dispatch cancelled by ' || my_dept);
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
      else
        raise exception 'Insufficient permissions';
      end if;
    end if;

  elsif kind <> 'authority' then
    raise exception 'Insufficient permissions';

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

  elsif op in ('team', 'assign', 'progress', 'position') then
    raise exception 'Response teams are registered and dispatched from their respective Department Portal.';

  else
    select * into i from dmeas.incidents where id = ref for update;
    if not found or i.stage in ('resolved', 'rejected') then
      raise exception 'This incident is unavailable or closed';
    end if;

    if op = 'review' and i.stage = 'pending' and next_stage in ('verified', 'rejected') then
      if note is null or length(note) > 500 then raise exception 'Provide a review reason'; end if;

      if next_stage = 'verified' then
        if jsonb_typeof(payload->'departments') = 'array' then
          select coalesce(array_agg(distinct d), '{}'::text[]) into depts_to_assign
          from jsonb_array_elements_text(payload->'departments') as t(d)
          where d = any(valid_depts);
        end if;
        if coalesce(array_length(depts_to_assign, 1), 0) = 0 then
          depts_to_assign := array[
            case i.category
              when 'Fire' then 'Fire and Rescue Service'
              when 'Medical' then 'Hospital and Ambulance Service'
              when 'Road accident' then 'Police Department'
              when 'Infrastructure' then 'Local Government Authority'
              else 'Disaster Management Centre'
            end
          ];
        end if;

        update dmeas.incidents
          set stage = 'verified', assigned_departments = depts_to_assign
          where id = ref;

        insert into dmeas.events(incident, actor, stage, message)
        values(ref, uid, 'verified', 'Report verified and forwarded to: ' || array_to_string(depts_to_assign, ', '));

        perform dmeas.broadcast(
          i,
          'Confirmed emergency near ' || i.label || ', ' || i.district || '. Forwarded to '
            || array_to_string(depts_to_assign, ', ') || '.',
          case i.severity when 'critical' then 20 when 'high' then 10 when 'medium' then 5 else 2 end
        );
      else
        update dmeas.incidents set stage = 'rejected' where id = ref;
        insert into dmeas.events(incident, actor, stage, message) values(ref, uid, 'rejected', 'Report rejected');
      end if;

    elsif i.stage = 'pending' then
      raise exception 'Review the report first';

    elsif op = 'forward_department' then
      if target_dept is null or not (target_dept = any(valid_depts)) then
        raise exception 'Choose one of the 5 official departments';
      end if;
      if target_dept = any(i.assigned_departments) then
        raise exception 'Incident is already forwarded to that department';
      end if;
      update dmeas.incidents
        set assigned_departments = array_append(assigned_departments, target_dept)
        where id = ref;
      insert into dmeas.events(incident, actor, stage, message)
      values(ref, uid, i.stage, left('Authority forwarded incident to ' || target_dept || coalesce(': ' || note, ''), 500));
      note := target_dept || coalesce(' / ' || note, '');

    elsif op = 'message' then
      insert into dmeas.messages(incident, actor, body) values(ref, uid, note);

    elsif op = 'alert' then
      perform dmeas.broadcast(i, note, (payload->>'radius')::int);

    elsif op = 'end_alert' then
      update dmeas.alerts set ended = now()
        where incident = ref and id = (payload->>'alert')::uuid and ended is null and expires > now();
      if not found then raise exception 'This alert is already inactive'; end if;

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
  values(
    uid, op, ref,
    case
      when op in ('account', 'review', 'team_availability', 'forward_department', 'request_backup')
        or (op = 'progress' and next_stage = 'completed')
      then note
    end
  );
end $$;

-- 7. Update dmeas_sos_confirm so Authority forwards confirmed SOS to the respective Department Portal
drop function if exists public.dmeas_sos_confirm(bigint, text, text, text, uuid);
create or replace function public.dmeas_sos_confirm(
  p_sos_id bigint,
  p_district text,
  p_place text,
  p_notes text,
  p_department text default null
) returns uuid
language plpgsql security definer set search_path='' as $$
declare
  uid uuid := auth.uid();
  s dmeas.sos;
  new_id uuid := gen_random_uuid();
  mapped_cat text;
  valid_depts text[] := array[
    'Police Department',
    'Hospital and Ambulance Service',
    'Fire and Rescue Service',
    'Local Government Authority',
    'Disaster Management Centre'
  ];
  target_dept text := nullif(trim(coalesce(p_department, '')), '');
  clean_district text := initcap(trim(coalesce(p_district, '')));
  clean_place text := left(trim(coalesce(p_place, '')), 180);
  clean_notes text := left(trim(coalesce(p_notes, '')), 500);
  lat_val double precision;
  lng_val double precision;
  inc dmeas.incidents;
begin
  if uid is null or not exists (
    select 1 from dmeas.people where id = uid and enabled and role = 'authority'
  ) then
    raise exception 'Only an active Authority officer can confirm SOS reports.';
  end if;

  select * into s from dmeas.sos where id = p_sos_id and not handled for update;
  if not found then
    raise exception 'This SOS report has already been handled.';
  end if;

  if length(clean_district) < 2 then
    raise exception 'Enter the district confirmed on the call.';
  end if;
  if length(clean_place) < 1 then
    clean_place := coalesce(nullif(trim(coalesce(s.place, '')), ''), 'Confirmed SOS location');
  end if;
  if length(clean_notes) < 5 then
    clean_notes := 'Emergency SOS #' || s.id || ' confirmed by phone call with ' || s.phone || '.';
  end if;

  mapped_cat := case s.category
    when 'Accident' then 'Road accident'
    when 'Flood' then 'Flood'
    when 'Fire' then 'Fire'
    when 'Medical' then 'Medical'
    when 'Landslide' then 'Landslide'
    when 'Storm' then 'Storm'
    when 'Infrastructure' then 'Infrastructure'
    when 'Tsunami' then 'Tsunami'
    when 'Earthquake' then 'Earthquake'
    else 'Other'
  end;

  if target_dept is null or not (target_dept = any(valid_depts)) then
    target_dept := case mapped_cat
      when 'Fire' then 'Fire and Rescue Service'
      when 'Medical' then 'Hospital and Ambulance Service'
      when 'Road accident' then 'Police Department'
      when 'Infrastructure' then 'Local Government Authority'
      else 'Disaster Management Centre'
    end;
  end if;

  lat_val := coalesce(s.lat, 7.8731);
  lng_val := coalesce(s.lng, 80.7718);

  insert into dmeas.incidents(id, owner, title, category, severity, description, label, lat, lng, evidence, district, stage, assigned_departments)
  values (
    new_id,
    uid,
    left('SOS: ' || mapped_cat || ' in ' || clean_district, 150),
    mapped_cat,
    'critical',
    'Caller phone: ' || s.phone || E'\n' || clean_notes,
    clean_place,
    lat_val,
    lng_val,
    s.evidence,
    clean_district,
    'verified',
    array[target_dept]
  )
  returning * into inc;

  insert into dmeas.events(incident, actor, stage, message)
  values (new_id, uid, 'pending', 'Emergency SOS #' || s.id || ' received from caller ' || s.phone);

  insert into dmeas.events(incident, actor, stage, message)
  values (new_id, uid, 'verified', 'Confirmed by phone call and forwarded to ' || target_dept || '. ' || clean_notes);

  perform dmeas.broadcast(
    inc,
    'Confirmed emergency near ' || inc.label || ', ' || inc.district || ' (20 km affected zone). Forwarded to ' || target_dept || '.',
    20
  );

  update dmeas.sos set handled = true, incident_id = new_id where id = s.id;

  insert into dmeas.sms(phone, body)
  values (
    s.phone,
    'DMEAS: Your emergency #' || s.id || ' has been confirmed and forwarded to ' || target_dept || ' for immediate rescue dispatch.'
  );

  insert into dmeas.audit(actor, action, target, reason)
  values (uid, 'sos_confirm', new_id, left('SOS #' || s.id || ' -> ' || target_dept || ' / ' || clean_notes, 250));

  return new_id;
end $$;

revoke all on function public.dmeas_sos_confirm(bigint, text, text, text, text) from public, anon, authenticated;
grant execute on function public.dmeas_sos_confirm(bigint, text, text, text, text) to authenticated;

-- 8. If Messages Hub is installed, allow Department Officers to message their own department's teams
do $$
begin
  if exists (select 1 from pg_tables where schemaname = 'dmeas' and tablename = 'direct_messages') then
    execute $fn$
      create or replace function public.dmeas_dm_list() returns jsonb
      language plpgsql security definer set search_path='' as $body$
      declare
        uid uuid := auth.uid();
        me dmeas.people;
        staff boolean;
        dept_user boolean;
      begin
        if uid is null then raise exception 'Sign in first'; end if;
        select * into me from dmeas.people where id = uid and enabled;
        if not found then raise exception 'Account unavailable'; end if;

        staff := me.role in ('authority', 'admin');
        dept_user := me.role = 'department';

        return jsonb_build_object(
          'me', to_jsonb(me),
          'messages', coalesce((
            select jsonb_agg(
              jsonb_build_object(
                'id', m.id,
                'kind', m.kind,
                'civilian_id', m.civilian_id,
                'team_id', m.team_id,
                'thread_key', case when m.kind = 'helpdesk' then 'helpdesk:' || m.civilian_id::text else 'team:' || m.team_id::text end,
                'sender', m.sender,
                'sender_name', p.name,
                'sender_role', p.role,
                'mine', m.sender = uid,
                'body', m.body,
                'created', m.created
              )
              order by m.id asc
            )
            from dmeas.direct_messages m
            join dmeas.people p on p.id = m.sender
            where staff
               or (me.role = 'civilian' and m.kind = 'helpdesk' and m.civilian_id = uid)
               or (me.role = 'responder' and me.team is not null and m.kind = 'team' and m.team_id = me.team)
               or (dept_user and me.department is not null and m.kind = 'team' and exists(
                 select 1 from dmeas.teams t where t.id = m.team_id and t.department = me.department
               ))
          ), '[]'::jsonb),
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
      end $body$;
    $fn$;

    execute $fn2$
      create or replace function public.dmeas_dm_send(p_kind text, p_target uuid, p_body text) returns bigint
      language plpgsql security definer set search_path='' as $body$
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

        if me.role = 'civilian' then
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
      end $body$;
    $fn2$;
  end if;
end $$;

commit;