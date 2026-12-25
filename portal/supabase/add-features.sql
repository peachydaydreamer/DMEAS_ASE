-- Run once in Supabase SQL Editor, after setup.sql
create table dmeas.sos(id bigint generated always as identity primary key, category text not null,
  phone text not null check(phone ~ '^\+?[0-9]{9,15}$'), place text, lat double precision, lng double precision,
  check((lat is not null and lng is not null) or length(trim(coalesce(place,'')))>0));  check(lat is not null or length(trim(place))>0));
create table dmeas.help(id bigint generated always as identity primary key, incident uuid not null references dmeas.incidents,
  actor uuid not null references dmeas.people, body text not null check(length(trim(body)) between 1 and 1000), created timestamptz not null default now());
-- Simulated SMS: rows wait here until a real gateway sends them
create table dmeas.sms(id bigint generated always as identity primary key, phone text not null, body text not null, created timestamptz not null default now());

create function public.dmeas_sos(category text, phone text, place text, lat double precision, lng double precision)
returns bigint language plpgsql security definer set search_path='' as $$
declare n bigint; p text := regexp_replace(phone,'[\s-]','','g');
begin
  if (select count(*) from dmeas.sos s where s.created > now()-interval '10 minutes' and s.phone=p) >= 3
     or (select count(*) from dmeas.sos s where s.created > now()-interval '10 minutes') >= 100
  then raise exception 'Too many reports. Please call 119.'; end if;
  insert into dmeas.sos(category,phone,place,lat,lng) values(category,p,left(place,200),lat,lng) returning id into n;
  insert into dmeas.sos(category,phone,place,lat,lng) values(category,p,nullif(left(trim(coalesce(place,'')),200),''),lat,lng) returning id into n;
insert into dmeas.sms(phone,body) values(p,'DMEAS: report #'||n||' received. Move somewhere safe. An officer will call you.');
end $$;

create function public.dmeas_sos_list(done bigint default null) returns setof dmeas.sos
language plpgsql security definer set search_path='' as $$
begin
  if not exists(select 1 from dmeas.people where id=auth.uid() and enabled and role in ('authority','admin'))
  then raise exception 'Not allowed'; end if;
  update dmeas.sos set handled=true where id=done;
  return query select * from dmeas.sos where not handled order by created desc;
end $$;

create function public.dmeas_help(report uuid, message text default null) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
  if not exists(select 1 from dmeas.people p join dmeas.incidents i on i.id=report
    where p.id=auth.uid() and p.enabled and (i.owner=p.id or p.role='authority'))
  then raise exception 'Not allowed'; end if;
  if message is not null then insert into dmeas.help(incident,actor,body) values(report,auth.uid(),message); end if;
if nullif(trim(message),'') is not null then insert into dmeas.help(incident,actor,body) values(report,auth.uid(),trim(message)); end if;    from dmeas.help h join dmeas.people p on p.id=h.actor where h.incident=report);
end $$;

create function dmeas.alert_sms() returns trigger language plpgsql security definer set search_path='' as $$
begin
  insert into dmeas.sms(phone,body) select u.raw_user_meta_data->>'phone','DMEAS ALERT near you. Open DMEAS for safety instructions.'
  from auth.users u where u.id=new.person and coalesce(u.raw_user_meta_data->>'phone','')<>'';
  return new;
end $$;
create trigger alert_sms after insert on dmeas.inbox for each row execute function dmeas.alert_sms();

revoke all on function public.dmeas_sos, public.dmeas_sos_list, public.dmeas_help from public;
grant execute on function public.dmeas_sos to anon, authenticated;
grant execute on function public.dmeas_sos_list, public.dmeas_help to authenticated;
