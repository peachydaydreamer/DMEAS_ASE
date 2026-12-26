-- DMEAS | Emergency SOS Reporting, Authority Alerting & Call-Confirmed Team Dispatch
-- Run once in Supabase SQL Editor (safe to run even if add-features.sql was partially run earlier).
begin;

-- 1. Ensure dmeas.sos and dmeas.sms tables exist with all required columns
create table if not exists dmeas.sos (
  id bigint generated always as identity primary key,
  category text not null,
  phone text not null check (phone ~ '^\+?[0-9]{9,15}$'),
  place text,
  lat double precision,
  lng double precision,
  handled boolean not null default false,
  incident_id uuid references dmeas.incidents(id),
  created timestamptz not null default now(),
  check ((lat is not null and lng is not null) or length(trim(coalesce(place, ''))) > 0)
);

alter table dmeas.sos add column if not exists handled boolean not null default false;
alter table dmeas.sos add column if not exists incident_id uuid references dmeas.incidents(id);
alter table dmeas.sos add column if not exists created timestamptz not null default now();

create table if not exists dmeas.sms (
  id bigint generated always as identity primary key,
  phone text not null,
  body text not null,
  created timestamptz not null default now()
);

revoke all on table dmeas.sos, dmeas.sms from public, anon, authenticated;
alter table dmeas.sos enable row level security;
alter table dmeas.sms enable row level security;

-- 2. Public SOS submission (works with or without login)
create or replace function public.dmeas_sos(
  category text,
  phone text,
  place text,
  lat double precision,
  lng double precision
) returns bigint
language plpgsql security definer set search_path='' as $$
declare
  n bigint;
  p text := regexp_replace(coalesce(phone, ''), '[\s-]', '', 'g');
  clean_place text := nullif(left(trim(coalesce(place, '')), 200), '');
  clean_cat text := nullif(trim(coalesce(category, '')), '');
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

    if (select count(*) from dmeas.sos s where s.created > now() - interval '10 minutes' and s.phone = p) >= 3
     or (select count(*) from dmeas.sos s where s.created > now() - interval '10 minutes') >= 100
  then
    raise exception 'Too many reports. Please call 119.';
  end if;

  insert into dmeas.sos(category, phone, place, lat, lng)
  values (clean_cat, p, clean_place, lat, lng)
  returning id into n;

  insert into dmeas.sms(phone, body)
  values (
    p,
    'DMEAS: Your emergency complaint #' || n || ' is received. An officer will call you soon to confirm and dispatch the rescue team.'
  );

  return n;
end $$;

-- 3. Authority/Admin SOS alert list (and dismiss false alarm when done is passed)
create or replace function public.dmeas_sos_list(done bigint default null)
returns setof dmeas.sos
language plpgsql security definer set search_path='' as $$
begin
  if not exists (
    select 1 from dmeas.people where id = auth.uid() and enabled and role in ('authority', 'admin')
  ) then
    raise exception 'Not allowed';
  end if;

  if done is not null then
    update dmeas.sos set handled = true where id = done;
  end if;

  return query
    select * from dmeas.sos
    where not handled
    order by created desc;
end $$;

-- 4. Authority confirms SOS call -> creates verified critical incident & dispatches selected team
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

  insert into dmeas.incidents(id, owner, title, category, severity, description, label, lat, lng, district, stage)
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
    'Verified emergency near ' || inc.label || '. Follow official instructions and check the timeline.',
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

revoke all on function public.dmeas_sos(text, text, text, double precision, double precision),
  public.dmeas_sos_list(bigint),
  public.dmeas_sos_confirm(bigint, text, text, text, uuid)
  from public, anon, authenticated;

grant execute on function public.dmeas_sos(text, text, text, double precision, double precision)
  to anon, authenticated;
grant execute on function public.dmeas_sos_list(bigint),
  public.dmeas_sos_confirm(bigint, text, text, text, uuid)
  to authenticated;

commit;
