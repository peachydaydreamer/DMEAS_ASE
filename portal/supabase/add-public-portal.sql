-- DMEAS | Public Read-Only Disaster Feed (Unauthenticated Home, Alerts & Disaster Map)
-- Exposes ONLY verified active public incidents, active public alerts, and open shelters/hospitals.
-- Zero private user accounts, phone numbers, SOS callers, messages, or evidence files are exposed.
-- Safe to run once or multiple times in Supabase SQL Editor.

begin;

create or replace function public.dmeas_public_feed() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  pub_reports jsonb;
  pub_alerts jsonb;
  pub_shelters jsonb;
begin
  -- 1. Only verified, non-resolved, non-rejected public incidents (no owner/evidence/private notes)
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', i.id,
      'number', i.number,
      'title', i.title,
      'category', i.category,
      'severity', i.severity,
      'label', i.label,
      'district', i.district,
      'department', i.department,
      'lat', i.lat,
      'lng', i.lng,
      'stage', i.stage,
      'created', i.created
    )
    order by i.created desc
  ), '[]'::jsonb)
  into pub_reports
  from dmeas.incidents i
  where i.stage not in ('pending', 'rejected', 'resolved');

  -- 2. Only active public alerts (verified or active early-warning alerts)
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', al.id,
      'incident', al.incident,
      'title', i.title,
      'category', i.category,
      'body', al.body,
      'severity', i.severity,
      'department', i.department,
      'label', i.label,
      'district', i.district,
      'radius', al.radius,
      'lat', i.lat,
      'lng', i.lng,
      'created', al.created,
      'expires', al.expires,
      'active', true
    )
    order by al.created desc
  ), '[]'::jsonb)
  into pub_alerts
  from dmeas.alerts al
  join dmeas.incidents i on i.id = al.incident
  where al.ended is null
    and al.expires > now()
    and i.stage <> 'rejected';

  -- 3. Only open emergency shelters & hospitals (with evacuation corridors)
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', s.id,
      'name', s.name,
      'kind', s.kind,
      'label', s.label,
      'lat', s.lat,
      'lng', s.lng,
      'capacity', s.capacity,
      'occupied', s.occupied,
      'open', s.open,
      'route', s.route
    )
    order by s.name
  ), '[]'::jsonb)
  into pub_shelters
  from dmeas.shelters s
  where s.open = true;

  return jsonb_build_object(
    'reports', pub_reports,
    'alerts', pub_alerts,
    'shelters', pub_shelters,
    'assignments', '[]'::jsonb,
    'teams', '[]'::jsonb,
    'events', '[]'::jsonb,
    'place', null
  );
end $$;

revoke all on function public.dmeas_public_feed() from public;
grant execute on function public.dmeas_public_feed() to anon, authenticated;

commit;