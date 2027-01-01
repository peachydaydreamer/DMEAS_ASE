-- DMEAS | Enable Real-Time Disaster Reporting for Civilians, Authorities & Department Officers
-- Safe to run once or multiple times in Supabase SQL Editor.

begin;

-- 1. Allow Department Officers (alongside Civilians & Authorities) to upload evidence files
create or replace function dmeas.file_access(k text, operation text) returns boolean
language sql stable security definer set search_path = '' as $$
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
              where i.evidence = k
                and (i.owner = p.id or p.department = any(i.assigned_departments))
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
          p.role in ('authority', 'civilian', 'department')
          and split_part(k, '/', 1) = p.id::text
          and k ~ '^[a-f0-9-]{36}/[a-f0-9-]{36}[.](jpg|png|webp|mp4|webm)$'
          and not exists(select 1 from dmeas.incidents i where i.evidence = k)
      end
  )
$$;

-- 2. Dedicated reporting RPC supporting Civilians, Authorities, and all 5 Department Portals
create or replace function public.dmeas_report(payload jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  kind text;
  my_dept text;
  ref uuid := nullif(payload->>'id', '')::uuid;
  file_key text := nullif(payload->>'evidence', '');
  lat1 double precision := (payload->>'lat')::double precision;
  lng1 double precision := (payload->>'lng')::double precision;
  depts text[] := '{}'::text[];
begin
  select role, department into kind, my_dept
  from dmeas.people where id = uid and enabled for share;

  if kind is null then
    raise exception 'Account unavailable';
  end if;
  if kind not in ('civilian', 'authority', 'department') then
    raise exception 'Your role cannot submit new disaster reports';
  end if;
  if ref is null then
    ref := gen_random_uuid();
  end if;

  if file_key is not null and (
    split_part(file_key, '/', 1) <> uid::text
    or not exists(select 1 from storage.objects where bucket_id = 'dmeas-evidence' and name = file_key)
  ) then
    raise exception 'Evidence upload missing';
  end if;

  if kind = 'department' and my_dept is not null then
    depts := array[my_dept];
  end if;

  insert into dmeas.incidents(
    id, owner, title, category, severity, description, label, lat, lng, evidence, district, assigned_departments
  ) values (
    ref,
    uid,
    payload->>'title',
    payload->>'category',
    payload->>'severity',
    payload->>'description',
    payload->>'label',
    lat1,
    lng1,
    file_key,
    initcap(trim(payload->>'district')),
    depts
  );

  insert into dmeas.events(incident, actor, stage, message)
  values (
    ref,
    uid,
    'pending',
    case
      when kind = 'department' and my_dept is not null then 'Field report submitted by ' || my_dept
      when kind = 'authority' then 'Report submitted by Authority officer'
      else 'Report submitted'
    end
  );

  insert into dmeas.audit(actor, action, target, reason)
  values (uid, 'report', ref, payload->>'category' || ' · ' || initcap(trim(payload->>'district')));

  return ref;
end $$;

revoke all on function public.dmeas_report(jsonb) from public, anon;
grant execute on function public.dmeas_report(jsonb) to authenticated;

commit;