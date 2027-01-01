-- DMEAS | Non-Functional Requirements Hardening:
--   1. Multi-district & nationwide scalability indexes
--   2. Role-scoped Real-Time push notifications (RLS + supabase_realtime)
--   3. Verified Row-Level Security across all tables in schema dmeas
-- Safe to run multiple times in Supabase SQL Editor.

begin;

-- ============================================================================
-- 1. SCALABILITY INDEXES (Multi-district & nationwide emergency load)
-- ============================================================================
create index if not exists incidents_by_district_stage
  on dmeas.incidents (district, stage, created desc);

create index if not exists incidents_by_stage_created
  on dmeas.incidents (stage, created desc);

create index if not exists alerts_active_expires
  on dmeas.alerts (expires desc)
  where ended is null;

create index if not exists places_geo_alerts
  on dmeas.places (lat, lng)
  where alerts = true;

create index if not exists sos_unhandled_created
  on dmeas.sos (created desc)
  where handled = false;

create index if not exists shelters_open_kind
  on dmeas.shelters (kind)
  where open = true;

create index if not exists audit_created_desc
  on dmeas.audit (created desc);

-- ============================================================================
-- 2. VERIFY ROW-LEVEL SECURITY ON EVERY TABLE IN SCHEMA dmeas
-- ============================================================================
do $$
declare
  t text;
begin
  for t in select tablename from pg_tables where schemaname = 'dmeas' loop
    execute format('alter table dmeas.%I enable row level security', t);
  end loop;
end $$;

-- ============================================================================
-- 3. ROLE-SCOPED REALTIME SELECT POLICIES (No direct client writes allowed)
--    All INSERT/UPDATE/DELETE operations remain locked inside SECURITY DEFINER RPCs.
-- ============================================================================

-- Helper functions (SECURITY DEFINER so RLS policies avoid recursive table reads)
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

-- 3a. SOS alerts -> real-time push for Authorities & Admins only
grant select on dmeas.sos to authenticated;
drop policy if exists sos_staff_realtime on dmeas.sos;
create policy sos_staff_realtime on dmeas.sos
  for select to authenticated
  using ((select dmeas.my_role()) in ('authority', 'admin'));

-- 3b. Incidents -> real-time push for Authorities, Admins, and routed Departments
grant select on dmeas.incidents to authenticated;
drop policy if exists incidents_staff_realtime on dmeas.incidents;
create policy incidents_staff_realtime on dmeas.incidents
  for select to authenticated
  using (
    (select dmeas.my_role()) in ('authority', 'admin')
    or (
      (select dmeas.my_role()) = 'department'
      and (select dmeas.my_department()) = any(assigned_departments)
    )
  );

-- 3c. Assignments -> real-time push for Staff and the assigned Responder team
grant select on dmeas.assignments to authenticated;
drop policy if exists assignments_realtime on dmeas.assignments;
create policy assignments_realtime on dmeas.assignments
  for select to authenticated
  using (
    (select dmeas.my_role()) in ('authority', 'admin', 'department')
    or (
      (select dmeas.my_role()) = 'responder'
      and team = (select dmeas.my_team())
    )
  );

-- 3d. Direct Messages (Messages Hub) -> real-time push for authorized participants only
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
      and kind = 'team'
      and team_id = (select dmeas.my_team())
    )
  );

-- ============================================================================
-- 4. REGISTER TABLES IN supabase_realtime PUBLICATION
-- ============================================================================
do $$
declare
  tbl text;
begin
  if exists (
    select 1 from pg_publication
    where pubname = 'supabase_realtime' and not puballtables
  ) then
    foreach tbl in array array['inbox', 'sos', 'incidents', 'assignments', 'direct_messages'] loop
      if not exists (
        select 1 from pg_publication_tables
        where pubname = 'supabase_realtime'
          and schemaname = 'dmeas'
          and tablename = tbl
      ) then
        execute format('alter publication supabase_realtime add table dmeas.%I', tbl);
      end if;
    end loop;
  end if;
end $$;

commit;