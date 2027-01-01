-- DMEAS | Automatic Verified Multi-Channel Alerts (In-App, Push, SMS & Email Queues)
-- Safe to run once or multiple times in Supabase SQL Editor.

begin;

-- 1. Ensure phone column and SMS & Email outbox tables exist with strict RLS
alter table dmeas.people add column if not exists phone text;
alter table dmeas.sms add column if not exists alert uuid references dmeas.alerts(id);

create table if not exists dmeas.email_outbox (
  id bigint generated always as identity primary key,
  alert uuid references dmeas.alerts(id),
  person uuid references dmeas.people(id),
  email text not null,
  subject text not null,
  body text not null,
  status text not null default 'queued',
  created timestamptz not null default now()
);

create index if not exists email_outbox_by_alert on dmeas.email_outbox (alert);
create index if not exists sms_by_alert on dmeas.sms (alert);

revoke all on table dmeas.email_outbox from public, anon, authenticated;
alter table dmeas.email_outbox enable row level security;

-- 2. Hazard-specific immediate safety & evacuation guidance
create or replace function dmeas.safety_guidance(cat text) returns text
language sql immutable set search_path = '' as $$
  select case cat
    when 'Flood' then 'Move to higher ground immediately. Avoid walking or driving through floodwater and disconnect mains electricity.'
    when 'Fire' then 'Evacuate upwind immediately, stay low below smoke, do not use elevators, and keep roads clear for Fire & Rescue.'
    when 'Landslide' then 'Move away from steep slopes, cracked ground, and riverbanks immediately. Head to the nearest open shelter.'
    when 'Tsunami' then 'Move inland and to high ground immediately. Stay away from coastal areas until authorities declare all-clear.'
    when 'Earthquake' then 'Drop, Cover, and Hold On. Move to an open area away from damaged buildings, walls, and power lines.'
    when 'Storm' then 'Stay indoors away from windows, secure loose objects, and avoid trees, flooded roads, and downed power lines.'
    when 'Road accident' then 'Avoid the affected road section, follow Police diversions, and keep emergency lanes clear for ambulances.'
    when 'Medical' then 'Keep the area clear for Hospital & Ambulance crews and follow instructions from medical responders.'
    when 'Infrastructure' then 'Stay clear of damaged bridges, roads, or downed utility lines and use alternative routes.'
    else 'Avoid the affected area, prepare essential items, and follow official evacuation guidance or call 119 if in danger.'
  end
$$;

-- 3. Automatic verified multi-channel alert broadcast when an Authority verifies a disaster
create or replace function dmeas.verified_geo_alert() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  km int;
  aid uuid;
  guidance text;
  alert_text text;
  n_inbox int := 0;
  n_sms int := 0;
  n_email int := 0;
  uid uuid := coalesce(auth.uid(), new.owner);
begin
  if not (old.stage = 'pending' and new.stage = 'verified') then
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

  guidance := dmeas.safety_guidance(new.category);
  alert_text := 'VERIFIED ' || upper(new.severity) || ' ALERT: ' || new.category
    || ' confirmed near ' || new.label || ', ' || new.district
    || ' (' || km || ' km danger zone). ' || guidance;

  -- Close any preliminary early-warning alert so civilians see the confirmed official warning
  update dmeas.alerts
  set ended = now()
  where incident = new.id and ended is null and expires > now();

  insert into dmeas.alerts(incident, actor, body, radius, expires)
  values (new.id, uid, alert_text, km, now() + interval '3 hours')
  returning id into aid;

  -- Channel 1 & 2: In-app warning + Real-time mobile/browser push via dmeas.inbox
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
  get diagnostics n_inbox = row_count;

  -- Channel 3: SMS outbox for nearby civilians with a mobile number
  insert into dmeas.sms(alert, phone, body)
  select
    aid,
    coalesce(nullif(trim(p.phone), ''), nullif(trim(u.raw_user_meta_data->>'phone'), '')),
    'DMEAS ' || left(alert_text, 280)
  from dmeas.inbox b
  join dmeas.people p on p.id = b.person
  join auth.users u on u.id = b.person
  where b.alert = aid
    and coalesce(nullif(trim(p.phone), ''), nullif(trim(u.raw_user_meta_data->>'phone'), '')) is not null;
  get diagnostics n_sms = row_count;

  -- Channel 4: Email outbox for nearby civilians with a registered email
  insert into dmeas.email_outbox(alert, person, email, subject, body)
  select
    aid,
    b.person,
    u.email,
    '🚨 DMEAS Verified ' || upper(new.severity) || ' Alert: ' || new.category || ' in ' || new.district,
    alert_text || E'\n\nOpen DMEAS to view the danger zone map and nearest open evacuation shelters. If life is in danger, call 119, 1990, 110, or 117.'
  from dmeas.inbox b
  join auth.users u on u.id = b.person
  where b.alert = aid
    and nullif(trim(coalesce(u.email, '')), '') is not null;
  get diagnostics n_email = row_count;

  insert into dmeas.events(incident, actor, stage, message)
  values (
    new.id,
    uid,
    'verified',
    'Verified alert broadcast (' || km || ' km danger zone): '
      || n_inbox || ' in-app/push, ' || n_sms || ' SMS, and ' || n_email || ' email notification(s) dispatched.'
  );

  return new;
end $$;

drop trigger if exists trg_verified_geo_alert on dmeas.incidents;
create trigger trg_verified_geo_alert
  after update of stage on dmeas.incidents
  for each row execute function dmeas.verified_geo_alert();

commit;