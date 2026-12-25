-- DMEAS | Run once in a new Supabase project's SQL Editor.
-- No sample accounts, locations or operational data. A rerun stops at CREATE SCHEMA.
begin;
create schema dmeas;
revoke all on schema dmeas from public, anon, authenticated;
grant usage on schema dmeas to authenticated;

create table dmeas.people (
  id uuid primary key references auth.users(id) on delete restrict,
  name text not null, role text not null default 'civilian' check(role in ('civilian','authority','admin')),
  enabled boolean not null default true, created timestamptz not null default now()
);
create table dmeas.places (
  person uuid primary key references dmeas.people,
  label text not null check(length(trim(label)) between 1 and 180),
  lat double precision not null check(lat between -90 and 90),
  lng double precision not null check(lng between -180 and 180),
  source text not null check(source in ('gps','map','search')),
  alerts boolean not null default false
);
create table dmeas.incidents (
  id uuid primary key, number bigint generated always as identity unique,
  owner uuid not null references dmeas.people,
  title text not null check(length(trim(title)) between 3 and 150),
  category text not null check(category in ('Flood','Fire','Medical','Landslide','Road accident','Storm','Infrastructure','Tsunami','Earthquake','Other')),
  severity text not null check(severity in ('low','medium','high','critical')),
  description text not null check(length(trim(description)) between 5 and 2500),
  label text not null check(length(trim(label)) between 1 and 180),
  lat double precision not null check(lat between -90 and 90),
  lng double precision not null check(lng between -180 and 180),
  evidence text unique,
  district text not null check(length(trim(district)) between 2 and 80),
  -- Department queues are part of the shared coordination desk.
  department text generated always as (
    case category
      when 'Fire' then 'Fire and rescue'
      when 'Medical' then 'Medical'
      when 'Road accident' then 'Police'
      when 'Infrastructure' then 'Local government'
      else 'Disaster management'
    end
  ) stored,
  stage text not null default 'pending' check(stage in ('pending','verified','rejected','under_investigation','area_evacuated','under_control','resolved')),
  created timestamptz not null default now()
);
create table dmeas.events (
  id bigint generated always as identity primary key, incident uuid not null references dmeas.incidents,
  actor uuid not null references dmeas.people, stage text not null,
  message text not null check(length(trim(message)) between 1 and 500), created timestamptz not null default now()
);
create table dmeas.teams (
  id uuid primary key default gen_random_uuid(), name text not null unique check(length(trim(name)) between 2 and 80),
  department text not null check(length(trim(department)) between 2 and 80), enabled boolean not null default true
);
create table dmeas.assignments (
  id uuid primary key default gen_random_uuid(), incident uuid not null references dmeas.incidents, team uuid not null references dmeas.teams,
  status text not null default 'dispatched' check(status in ('dispatched','en_route','on_scene','completed','cancelled')),
  lat double precision check(lat between -90 and 90), lng double precision check(lng between -180 and 180),
  updated timestamptz, created timestamptz not null default now()
);
create unique index one_active_team on dmeas.assignments(team) where status not in ('completed','cancelled');
create unique index one_active_incident on dmeas.assignments(incident) where status not in ('completed','cancelled');
create table dmeas.messages (
  id bigint generated always as identity primary key, incident uuid not null references dmeas.incidents,
  actor uuid not null references dmeas.people, body text not null check(length(trim(body)) between 1 and 1000), created timestamptz not null default now()
);
create table dmeas.alerts (
  id uuid primary key default gen_random_uuid(), incident uuid not null references dmeas.incidents, actor uuid not null references dmeas.people,
  body text not null check(length(trim(body)) between 1 and 500), radius int not null check(radius between 1 and 100),
  created timestamptz not null default now(), expires timestamptz not null default now()+interval '1 hour', ended timestamptz
);
create table dmeas.inbox (
  person uuid references dmeas.people, alert uuid references dmeas.alerts, seen timestamptz, primary key(person,alert)
);
create table dmeas.shelters (
  id uuid primary key default gen_random_uuid(), name text not null check(length(trim(name)) between 2 and 100),
  label text not null check(length(trim(label)) between 1 and 180), lat double precision not null check(lat between -90 and 90),
  lng double precision not null check(lng between -180 and 180), capacity int not null check(capacity between 1 and 1000000),
  occupied int not null check(occupied between 0 and capacity), open boolean not null default true, revision int not null default 1,
  kind text not null default 'Shelter' check (kind in ('Shelter','Hospital')),
  route jsonb not null default '[]'::jsonb check(jsonb_typeof(route)='array' and jsonb_array_length(route)<=15),
  unique(name,label,kind)
);
create table dmeas.audit (
  id bigint generated always as identity primary key, actor uuid not null references dmeas.people,
  action text not null, target uuid, reason text, created timestamptz not null default now()
);
create index reports_by_owner on dmeas.incidents(owner,created);
create index incident_timeline on dmeas.events(incident,id);
create index incident_chat on dmeas.messages(incident,id);
create index notices_by_incident on dmeas.alerts(incident);
create index event_authors on dmeas.events(actor);
create index message_authors on dmeas.messages(actor);
create index notice_authors on dmeas.alerts(actor);
create index notice_inbox on dmeas.inbox(alert);
create index audit_by_actor on dmeas.audit(actor);
create index dispatch_by_incident on dmeas.assignments(incident);
create index dispatch_by_team on dmeas.assignments(team);
revoke all on all tables in schema dmeas from public,anon,authenticated;
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname='dmeas' loop
    execute format('alter table dmeas.%I enable row level security', t);
  end loop;
end $$;

-- Only a recipient can subscribe to their inbox. No private report is broadcast.
create function dmeas.can_receive() returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select from dmeas.people where id=auth.uid() and enabled and role='civilian')
$$;
grant select on dmeas.inbox to authenticated;
create policy inbox_recipient on dmeas.inbox for select to authenticated
 using (person=(select auth.uid()) and (select dmeas.can_receive()));
do $$
begin
 if exists(select from pg_publication where pubname='supabase_realtime' and not puballtables)
 and not exists(select from pg_publication_tables where pubname='supabase_realtime' and schemaname='dmeas' and tablename='inbox') then
  execute 'alter publication supabase_realtime add table dmeas.inbox';
 end if;
end $$;

-- Private bucket. Only a report owner or an active authority can read evidence.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('dmeas-evidence','dmeas-evidence',false,8388608,array['image/jpeg','image/png','image/webp','video/mp4','video/webm']);
create function dmeas.file_access(k text, operation text) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from dmeas.people p where p.id=auth.uid() and p.enabled and
  case when operation='read' then
   (split_part(k,'/',1)=p.id::text or (p.role='authority' and exists(select from dmeas.incidents i where i.evidence=k)))
  else p.role in ('authority','civilian') and split_part(k,'/',1)=p.id::text
   and k ~ '^[a-f0-9-]{36}/[a-f0-9-]{36}[.](jpg|png|webp|mp4|webm)$'
   and not exists(select from dmeas.incidents i where i.evidence=k) end)
$$;
create policy dmeas_read on storage.objects for select to authenticated
 using (bucket_id='dmeas-evidence' and dmeas.file_access(name,'read'));
create policy dmeas_upload on storage.objects for insert to authenticated
 with check (bucket_id='dmeas-evidence' and dmeas.file_access(name,'write'));
create policy dmeas_unattached on storage.objects for delete to authenticated
 using (bucket_id='dmeas-evidence' and dmeas.file_access(name,'write'));

-- Restrict each response to the current account. User metadata never grants a role.
create function dmeas.workspace() returns jsonb language plpgsql security definer set search_path='' as $$
declare
 uid uuid:=auth.uid(); me dmeas.people; staff boolean; officer boolean;
begin
 if uid is null then raise exception 'Sign in first'; end if;
 insert into dmeas.people(id,name)
 select u.id,coalesce(nullif(left(trim(u.raw_user_meta_data->>'full_name'),100),''),'Member')
 from auth.users u where u.id=uid on conflict do nothing;
 select * into strict me from dmeas.people where id=uid;
 if not me.enabled then raise exception 'Account suspended'; end if;
 staff:=me.role in ('authority','admin'); officer:=me.role='authority';
 return jsonb_build_object(
  'me',to_jsonb(me),
  'place',(select to_jsonb(p) from dmeas.places p where p.person=uid),
  'reports',(select jsonb_agg((to_jsonb(i)-'owner'-'evidence') || jsonb_build_object('evidence',case when officer or i.owner=uid then i.evidence end)
      order by i.number desc) from dmeas.incidents i where staff or i.owner=uid),
  'events',(select jsonb_agg(to_jsonb(e)-'actor' order by e.id)
      from dmeas.events e join dmeas.incidents i on i.id=e.incident where staff or i.owner=uid
      or exists(select from dmeas.alerts a join dmeas.inbox b on b.alert=a.id where a.incident=i.id and b.person=uid)),
  'alerts',(select jsonb_agg((to_jsonb(a)-'actor') || jsonb_build_object('title',i.title,'label',i.label,'severity',i.severity,'department',i.department,
       'lat',i.lat,'lng',i.lng,'seen',b.seen,'active',a.ended is null and a.expires>now(),
       'recipients',case when staff then (select count(*) from dmeas.inbox n where n.alert=a.id) end) order by a.created desc)
       from dmeas.alerts a join dmeas.incidents i on a.incident=i.id left join dmeas.inbox b on b.alert=a.id and b.person=uid
       where staff or b.person=uid),
  'shelters',(select jsonb_agg(to_jsonb(s) order by s.name) from dmeas.shelters s where staff or s.open),
  'teams',case when staff then (select jsonb_agg(to_jsonb(t) order by t.name) from dmeas.teams t) end,
  'assignments',case when staff then (select jsonb_agg(to_jsonb(a) order by a.created desc) from dmeas.assignments a) end,
  'messages',case when officer then (select jsonb_agg((to_jsonb(m)-'actor')||jsonb_build_object('name',p.name) order by m.id)
     from dmeas.messages m join dmeas.people p on p.id=m.actor) end,
  'people',case when me.role='admin' then (select jsonb_agg(to_jsonb(p)||jsonb_build_object('email',u.email) order by p.created desc)
     from dmeas.people p join auth.users u on u.id=p.id) end,
  'logs',case when me.role='admin' then (select jsonb_agg(to_jsonb(l) order by l.id desc) from
    (select * from dmeas.audit order by id desc limit 200) l) end
 );
end $$;

-- A single database transaction creates the alert and delivers it to eligible inboxes.
create function dmeas.broadcast(i dmeas.incidents, body text, km int) returns void
language plpgsql set search_path='' as $$
declare aid uuid;
begin
 insert into dmeas.alerts(incident,actor,body,radius) values (i.id,auth.uid(),body,km) returning id into aid;
 insert into dmeas.inbox(person,alert)
 select l.person,aid from dmeas.places l join dmeas.people p on p.id=l.person
 where p.enabled and p.role='civilian' and l.alerts and
  6371*acos(least(1.0,greatest(-1.0,sin(radians(i.lat))*sin(radians(l.lat))+
   cos(radians(i.lat))*cos(radians(l.lat))*cos(radians(i.lng-l.lng)))))<=km;
end $$;

create function dmeas.change(op text, payload jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare
 uid uuid:=auth.uid(); kind text; ref uuid:=(payload->>'id')::uuid;
 i dmeas.incidents; a dmeas.assignments; next_stage text:=payload->>'stage';
 note text:=nullif(trim(payload->>'message'),''); file_key text:=payload->>'evidence';
 route_data jsonb:=coalesce(payload->'route','[]'::jsonb);
 lat1 double precision:=(payload->>'lat')::double precision; lng1 double precision:=(payload->>'lng')::double precision;
begin
 select role into kind from dmeas.people where id=uid and enabled for share;
 if kind is null then raise exception 'Account unavailable'; end if;
 if op='save_location' and kind='civilian' then
   insert into dmeas.places values(uid,payload->>'label',lat1,lng1,payload->>'source',(payload->>'alerts')::boolean)
    on conflict(person) do update set label=excluded.label,lat=excluded.lat,lng=excluded.lng,source=excluded.source,alerts=excluded.alerts;
   return;
 elsif op='forget_location' and kind='civilian' then
   delete from dmeas.places where person=uid;
   return;
 elsif op='read' and kind='civilian' then
   update dmeas.inbox set seen=coalesce(seen,now()) where person=uid and alert=ref;
   return;
 elsif op='report' and kind in ('civilian','authority') then
   if file_key is not null and (split_part(file_key,'/',1)<>uid::text or
      not exists(select from storage.objects where bucket_id='dmeas-evidence' and name=file_key)) then
     raise exception 'Evidence upload missing'; end if;
   insert into dmeas.incidents(id,owner,title,category,severity,description,label,lat,lng,evidence,district)
   values(ref,uid,payload->>'title',payload->>'category',payload->>'severity',payload->>'description',payload->>'label',lat1,lng1,file_key,initcap(trim(payload->>'district')));
   insert into dmeas.events(incident,actor,stage,message) values(ref,uid,'pending','Report submitted');
 elsif op='account' and kind='admin' then
   if note is null or length(note)>250 or coalesce(payload->>'role','') not in ('civilian','authority') then
     raise exception 'Choose a valid role and provide a reason'; end if;
   update dmeas.people set enabled=(payload->>'enabled')::boolean, role=payload->>'role'
     where id=ref and role<>'admin' and id<>uid;
   if not found then raise exception 'Account cannot be edited'; end if;
   note:=concat(payload->>'role',' / enabled=',payload->>'enabled',' / ',note);
 elsif kind<>'authority' then raise exception 'Insufficient permissions';
 elsif op='team' then
   insert into dmeas.teams(name,department) values(trim(payload->>'name'),trim(payload->>'department')) returning id into ref;
 elsif op='shelter' then
   if jsonb_typeof(route_data)<>'array' then raise exception 'Invalid route'; end if;
   if jsonb_array_length(route_data)>15 or exists (
     select 1 from jsonb_array_elements(route_data) as pts(pt)
     where not coalesce(jsonb_typeof(pt->'lat')='number' and jsonb_typeof(pt->'lng')='number'
       and (pt->>'lat')::numeric between -90 and 90 and (pt->>'lng')::numeric between -180 and 180,false)
   ) then raise exception 'Check the route points'; end if;
   if ref is null then
    insert into dmeas.shelters(name,label,lat,lng,capacity,occupied,open,kind,route)
    values(payload->>'name',payload->>'label',lat1,lng1,(payload->>'capacity')::int,(payload->>'occupied')::int,(payload->>'open')::boolean,payload->>'kind',route_data)
    returning id into ref;
   else
    update dmeas.shelters set name=payload->>'name',label=payload->>'label',lat=lat1,lng=lng1,
      capacity=(payload->>'capacity')::int,occupied=(payload->>'occupied')::int,open=(payload->>'open')::boolean,kind=payload->>'kind',route=route_data,revision=revision+1
      where id=ref and revision=(payload->>'revision')::int;
    if not found then raise exception 'Shelter changed. Refresh before editing.'; end if;
   end if;
 else
   select * into i from dmeas.incidents where id=ref for update;
   if not found or i.stage in ('resolved','rejected') then raise exception 'This incident is unavailable or closed'; end if;
   if op='review' and i.stage='pending' and next_stage in ('verified','rejected') then
     if note is null or length(note)>500 then raise exception 'Provide a review reason'; end if;
     update dmeas.incidents set stage=next_stage where id=ref;
     insert into dmeas.events(incident,actor,stage,message) values(ref,uid,next_stage,'Report '||next_stage);
     if next_stage='verified' then
       perform dmeas.broadcast(i,'Verified incident near '||i.label||'. Check the incident timeline for updates.',
        case i.severity when 'critical' then 20 when 'high' then 10 when 'medium' then 5 else 2 end);
     end if;
   elsif i.stage='pending' then raise exception 'Review the report first';
   elsif op='message' then
     insert into dmeas.messages(incident,actor,body) values(ref,uid,note);
   elsif op='alert' then
     perform dmeas.broadcast(i,note,(payload->>'radius')::int);
   elsif op='end_alert' then
     update dmeas.alerts set ended=now() where incident=ref and id=(payload->>'alert')::uuid and ended is null and expires>now();
     if not found then raise exception 'This alert is already inactive'; end if;
   elsif op='assign' then
     insert into dmeas.assignments(incident,team) select ref,t.id from dmeas.teams t where t.id=(payload->>'team')::uuid and t.enabled;
     if not found then raise exception 'Team unavailable'; end if;
     insert into dmeas.events(incident,actor,stage,message) values(ref,uid,'dispatched','Response team assigned');
   elsif op in ('progress','position') then
     select * into a from dmeas.assignments where incident=ref and id=(payload->>'assignment')::uuid
       and status not in ('completed','cancelled') for update;
     if not found then raise exception 'No active assignment'; end if;
     if op='position' and lat1 is not null and lng1 is not null then
       update dmeas.assignments set lat=lat1,lng=lng1,updated=now() where id=a.id;
     elsif op='progress' and (next_stage='cancelled' or next_stage=case a.status when 'dispatched' then 'en_route' when 'en_route' then 'on_scene' else 'completed' end) then
       update dmeas.assignments set status=next_stage,lat=null,lng=null where id=a.id and next_stage in ('completed','cancelled');
       update dmeas.assignments set status=next_stage where id=a.id and next_stage in ('en_route','on_scene');
       insert into dmeas.events(incident,actor,stage,message) values(ref,uid,next_stage,'Team '||replace(next_stage,'_',' '));
     else raise exception 'Invalid team update'; end if;
   elsif op='stage' then
     if not coalesce((i.stage='verified' and next_stage in ('under_investigation','area_evacuated','under_control'))
       or (i.stage='under_investigation' and next_stage in ('area_evacuated','under_control'))
       or (i.stage='area_evacuated' and next_stage='under_control') or (i.stage='under_control' and next_stage='resolved'),false)
       then raise exception 'Refresh the timeline and choose a valid stage'; end if;
     if next_stage='resolved' and (
        exists(select from dmeas.assignments where incident=ref and status not in ('completed','cancelled'))
        or exists(select from dmeas.alerts where incident=ref and expires>now() and ended is null))
       then raise exception 'Finish the team assignment and end active alerts before resolving'; end if;
     update dmeas.incidents set stage=next_stage where id=ref;
     insert into dmeas.events(incident,actor,stage,message) values(ref,uid,next_stage,note);
   else raise exception 'Unknown action'; end if;
 end if;
 insert into dmeas.audit(actor,action,target,reason) values(uid,op,ref,case when op in ('account','review') then note end);
end $$;

-- Only two data API functions. Keep dmeas out of the exposed schemas list.
create function public.dmeas_workspace() returns jsonb language sql security invoker set search_path=''
 as $$select dmeas.workspace()$$;
create function public.dmeas_change(op text,payload jsonb) returns void language sql security invoker set search_path=''
 as $$select dmeas.change(op,payload)$$;
revoke execute on all functions in schema dmeas from public,anon,authenticated;
revoke execute on function public.dmeas_workspace(),public.dmeas_change(text,jsonb) from public,anon,authenticated;
grant execute on function dmeas.can_receive(),dmeas.file_access(text,text),dmeas.workspace(),dmeas.change(text,jsonb),
 public.dmeas_workspace(),public.dmeas_change(text,jsonb) to authenticated;
commit;
