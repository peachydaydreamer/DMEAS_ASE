-- DMEAS | Tamper-Evident Activity Logs & Authentication Audit Trail
-- Safe to run once or multiple times in Supabase SQL Editor.

begin;

-- 1. Make dmeas.audit append-only (prevent tampering or deletion of security logs)
create or replace function dmeas.protect_audit() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'Audit logs are immutable and cannot be modified or deleted';
end $$;

drop trigger if exists trg_protect_audit on dmeas.audit;
create trigger trg_protect_audit
  before update or delete on dmeas.audit
  for each row execute function dmeas.protect_audit();

-- 2. Record authentication events (login / logout) into dmeas.audit
create or replace function public.dmeas_log_auth(
  p_event text,
  p_detail text default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  clean_event text := lower(trim(coalesce(p_event, '')));
  clean_detail text := nullif(left(trim(coalesce(p_detail, '')), 200), '');
begin
  if uid is null then return; end if;
  if clean_event not in ('login', 'logout', 'password_change') then
    raise exception 'Invalid auth audit event';
  end if;
  if not exists (select 1 from dmeas.people where id = uid) then
    return;
  end if;

  insert into dmeas.audit(actor, action, target, reason)
  values (
    uid,
    clean_event,
    uid,
    coalesce(clean_detail, case clean_event
      when 'login' then 'Authenticated web session started'
      when 'logout' then 'User signed out of session'
      else 'Password updated via recovery'
    end)
  );
end $$;

revoke all on function public.dmeas_log_auth(text, text) from public, anon;
grant execute on function public.dmeas_log_auth(text, text) to authenticated;

commit;