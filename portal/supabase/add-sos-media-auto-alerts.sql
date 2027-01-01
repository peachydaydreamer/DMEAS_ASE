-- DMEAS | Emergency SOS Photo/Video Upload + Automatic Geo-Targeted Real-Time Alerts on Report
-- Run once in Supabase SQL Editor (after setup.sql, add-responders.sql, and add-sos-workflow.sql).
begin;

-- 1. Add evidence column to dmeas.sos
alter table dmeas.sos
  add column if not exists evidence text unique;

-- 2. Allow anonymous & authenticated uploads ONLY into the sos/ folder of dmeas-evidence
drop policy if exists dmeas_sos_upload on storage.objects;
create policy dmeas_sos_upload on storage.objects
  for insert to anon, authenticated
  with check (
    bucket_id = 'dmeas-evidence'
    and name ~ '^sos/[a-f0-9-]{36}[.](jpg|png|webp|mp4|webm)$'
  );

-- 3. Update dmeas.file_access so Authorities can view SOS evidence and assigned Responders can view incident evidence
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

-- 4. Update public.dmeas_sos to accept optional photo/video evidence
drop function if exists public.dmeas_sos(text, text, text, double precision, double precision);
create or replace function public.dmeas_sos(
  category text,
  phone text,
  place text,
  lat double precision,
  lng double precision,
  evidence text default null
) returns bigint
language plpgsql security definer set search_path='' as $$
declare
  n bigint;
  p text := regexp_replace(coalesce(phone, ''), '[\s-]', '', 'g');
  clean_place text := nullif(left(trim(coalesce(place, '')), 200), '');
  clean_cat text := nullif(trim(coalesce(category, '')), '');
  clean_evidence text := nullif(trim(coalesce(evidence, '')), '');
begin
  if clean_cat is null then
    raise exception 'Please select what is happening.';
  end if;
  if p !~ '^\+?[0-9]{9,15}$' then
    raise exception 'Enter a valid phone number (e.g. 07X XXX XXXX).';
  end if;
  if (lat is null or lng is null) and clean_place is null then
    raise exception 'Enter your town or landmark, or allow GPS location.';
  end if;

  if clean_evidence is not null then
    if clean_evidence !~ '^sos/[a-f0-9-]{36}[.](jpg|png|webp|mp4|webm)$'
       or not exists(select 1 from storage.objects where bucket_id = 'dmeas-evidence' and name = clean_evidence)
    then
      raise exception 'Uploaded photo or video could not be verified. Please try again.';
    end if;
  end if;

  if (select count(*) from dmeas.sos s where s.created > now() - interval '10 minutes' and s.phone = p) >= 3
     or (select count(*) from dmeas.sos s where s.created > now() - interval '10 minutes') >= 100
  then
    raise exception 'Too many reports. Please call 119.';
  end if;

  insert into dmeas.sos(category, phone, place, lat, lng, evidence)
  values (clean_cat, p, clean_place, lat, lng, clean_evidence)
  returning id into n;

  insert into dmeas.sms(phone, body)
  values (
    p,
    'DMEAS: Your emergency complaint #' || n || ' is received. An officer will call you soon to confirm and dispatch the rescue team.'
  );

  return n;
end $$;

-- 5. Update public.dmeas_sos_confirm so SOS photo/video transfers onto the confirmed incident
create or replace function public.dmeas_sos_confirm(
  p_sos_id bigint,
  p_district text,
  p_place text,
  p_notes text,
  p_team uuid default null
) returns uuid
language plpgsql security definer set search_path='' as $$
declare
  uid uuid := auth.uid();
  s dmeas.sos;
  new_id uuid := gen_random_uuid();
  mapped_cat text;
  clean_district text := initcap(trim(coalesce(p_district, '')));
  clean_place text := left(trim(coalesce(p_place, '')), 180);
  clean_notes text := left(trim(coalesce(p_notes, '')), 500);
  lat_val double precision;
  lng_val double precision;
  inc dmeas.incidents;
  team_name text;
begin
  if uid is null or not exists (
    select 1 from dmeas.people where id = uid and enabled and role = 'authority'
  ) then
    raise exception 'Only an active Authority officer can confirm SOS reports and dispatch teams.';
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

  lat_val := coalesce(s.lat, 7.8731);
  lng_val := coalesce(s.lng, 80.7718);

  insert into dmeas.incidents(id, owner, title, category, severity, description, label, lat, lng, evidence, district, stage)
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
    'verified'
  )
  returning * into inc;

  insert into dmeas.events(incident, actor, stage, message)
  values (new_id, uid, 'pending', 'Emergency SOS #' || s.id || ' received from caller ' || s.phone);

  insert into dmeas.events(incident, actor, stage, message)
  values (new_id, uid, 'verified', 'Confirmed by phone call with caller. ' || clean_notes);

  perform dmeas.broadcast(
    inc,
    'Confirmed emergency near ' || inc.label || ', ' || inc.district || ' (20 km affected zone). Follow official instructions.',
    20
  );

  if p_team is not null then
    select name into team_name
    from dmeas.teams
    where id = p_team and enabled and availability = 'available';
    if team_name is null then
      raise exception 'Selected team is unavailable. Choose another available team or confirm without dispatching.';
    end if;

    insert into dmeas.assignments(incident, team, status)
    values (new_id, p_team, 'received');

    insert into dmeas.events(incident, actor, stage, message)
    values (new_id, uid, 'received', team_name || ': Assignment received');
  end if;

  update dmeas.sos set handled = true, incident_id = new_id where id = s.id;

  insert into dmeas.sms(phone, body)
  values (
    s.phone,
    'DMEAS: Your emergency #' || s.id || ' has been confirmed.'
      || case when team_name is not null then ' ' || team_name || ' has been dispatched.' else ' A response team is being dispatched shortly.' end
  );

  insert into dmeas.audit(actor, action, target, reason)
  values (uid, 'sos_confirm', new_id, left('SOS #' || s.id || ' (' || s.phone || ') / ' || clean_notes, 250));

  return new_id;
end $$;

-- 6. Automatic geo-targeted real-time alert trigger when any disaster report is submitted
create or replace function dmeas.auto_geo_alert() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  km int;
  aid uuid;
  n int := 0;
begin
  -- Only trigger automatic early warning on newly submitted 'pending' reports
  -- (SOS confirmations insert directly as 'verified' and broadcast their own confirmed alert)
  if new.stage <> 'pending' then
    return new;
  end if;

  km := case new.severity
    when 'critical' then 20
    when 'high' then 10
    when 'medium' then 5
    else 2
  end;

  if new.category in ('Tsunami', 'Earthquake') then
    km := greatest(km, 25);
  end if;

  insert into dmeas.alerts(incident, actor, body, radius)
  values (
    new.id,
    new.owner,
    'Early warning (' || upper(new.severity) || '): ' || new.category || ' reported near '
      || new.label || ', ' || new.district || ' (' || km
      || ' km affected area). Stay alert and follow official updates.',
    km
  )
  returning id into aid;

  insert into dmeas.inbox(person, alert)
  select l.person, aid
  from dmeas.places l
  join dmeas.people p on p.id = l.person
  where p.enabled
    and p.role = 'civilian'
    and l.alerts
    and 6371 * acos(least(1.0, greatest(-1.0,
          sin(radians(new.lat)) * sin(radians(l.lat)) +
          cos(radians(new.lat)) * cos(radians(l.lat)) * cos(radians(new.lng - l.lng))
        ))) <= km
  on conflict do nothing;

  get diagnostics n = row_count;

  insert into dmeas.events(incident, actor, stage, message)
  values (
    new.id,
    new.owner,
    'pending',
    'Affected geographical area identified (' || km || ' km radius around '
      || new.label || ', ' || new.district || '). Real-time alert sent to '
      || n || ' nearby civilian(s).'
  );

  return new;
end $$;

drop trigger if exists trg_auto_geo_alert on dmeas.incidents;
create trigger trg_auto_geo_alert
  after insert on dmeas.incidents
  for each row execute function dmeas.auto_geo_alert();

-- 7. Automatically end active early-warning alerts if an Authority rejects a false report
create or replace function dmeas.end_alerts_on_reject() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.stage = 'rejected' and old.stage <> 'rejected' then
    update dmeas.alerts
    set ended = now()
    where incident = new.id and ended is null and expires > now();
  end if;
  return new;
end $$;

drop trigger if exists trg_end_alerts_on_reject on dmeas.incidents;
create trigger trg_end_alerts_on_reject
  after update of stage on dmeas.incidents
  for each row execute function dmeas.end_alerts_on_reject();

-- 8. Ensure dmeas.inbox is in supabase_realtime publication for instant push
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime' and not puballtables)
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'dmeas' and tablename = 'inbox'
     ) then
    execute 'alter publication supabase_realtime add table dmeas.inbox';
  end if;
end $$;

revoke all on function public.dmeas_sos(text, text, text, double precision, double precision, text)
  from public, anon, authenticated;
grant execute on function public.dmeas_sos(text, text, text, double precision, double precision, text)
  to anon, authenticated;

commit;