-- DMEAS | User Profile Editing & Interactive Preparedness Gamification (XP, Levels, Quizzes, Checklist, Streak & Leaderboard)
-- Run once in Supabase SQL Editor (after setup.sql and add-responders.sql).
begin;

-- 1. Extend dmeas.people with editable profile fields
alter table dmeas.people
  add column if not exists phone text,
  add column if not exists district text,
  add column if not exists address text,
  add column if not exists emergency_contact_name text,
  add column if not exists emergency_contact_phone text,
  add column if not exists avatar_color text not null default '#006d66',
  add column if not exists show_on_leaderboard boolean not null default true;

-- 2. Preparedness gamification progress table (one row per user)
create table if not exists dmeas.gamify (
  person uuid primary key references dmeas.people(id) on delete cascade,
  checklist jsonb not null default '[]'::jsonb,
  quiz_scores jsonb not null default '{}'::jsonb,
  streak int not null default 0 check (streak >= 0),
  last_checkin date,
  updated timestamptz not null default now()
);

revoke all on table dmeas.gamify from public, anon, authenticated;
alter table dmeas.gamify enable row level security;

-- 3. Server-side XP calculator (combines profile, checklist, quizzes, streak & real DMEAS activity)
create or replace function dmeas.compute_xp(p_uid uuid) returns int
language plpgsql stable security definer set search_path='' as $$
declare
  p dmeas.people;
  g dmeas.gamify;
  xp int := 0;
  quiz_key text;
  quiz_val jsonb;
  q_score int;
  q_total int;
  v_reports int := 0;
  v_alerts int := 0;
  v_missions int := 0;
  v_reviews int := 0;
begin
  select * into p from dmeas.people where id = p_uid;
  if not found then return 0; end if;

  select * into g from dmeas.gamify where person = p_uid;

  -- Profile completeness bonus (+50 XP)
  if nullif(trim(coalesce(p.phone, '')), '') is not null
     and nullif(trim(coalesce(p.district, '')), '') is not null
     and nullif(trim(coalesce(p.emergency_contact_phone, '')), '') is not null then
    xp := xp + 50;
  end if;

  -- Saved alert location (+60 XP)
  if exists (select 1 from dmeas.places pl where pl.person = p_uid and pl.alerts) then
    xp := xp + 60;
  end if;

  -- Emergency kit & safety checklist (+15 XP per item, max 12 items = 180 XP)
  if g.person is not null and jsonb_typeof(g.checklist) = 'array' then
    xp := xp + least(jsonb_array_length(g.checklist), 12) * 15;
  end if;

  -- Interactive quizzes (+20 XP per correct answer + 25 XP perfect score bonus)
  if g.person is not null and jsonb_typeof(g.quiz_scores) = 'object' then
    for quiz_key, quiz_val in select * from jsonb_each(g.quiz_scores) loop
      q_score := coalesce((quiz_val->>'score')::int, 0);
      q_total := coalesce((quiz_val->>'total')::int, 0);
      xp := xp + greatest(q_score, 0) * 20;
      if q_total > 0 and q_score >= q_total then
        xp := xp + 25;
      end if;
    end loop;
  end if;

  -- Daily check-in streak (+10 XP per day, up to 300 XP)
  if g.person is not null then
    xp := xp + least(coalesce(g.streak, 0), 30) * 10;
  end if;

  -- Real DMEAS platform contributions
  select count(*) into v_reports
  from dmeas.incidents i
  where i.owner = p_uid and i.stage not in ('pending', 'rejected');
  xp := xp + least(v_reports, 10) * 50;

  select count(*) into v_alerts
  from dmeas.inbox b
  where b.person = p_uid and b.seen is not null;
  xp := xp + least(v_alerts, 20) * 10;

  if p.role = 'responder' and p.team is not null then
    select count(*) into v_missions
    from dmeas.assignments a
    where a.team = p.team and a.status = 'completed';
    xp := xp + least(v_missions, 20) * 80;
  end if;

  if p.role = 'authority' then
    select count(*) into v_reviews
    from dmeas.events e
    where e.actor = p_uid and e.stage in ('verified', 'resolved');
    xp := xp + least(v_reviews, 20) * 25;
  end if;

  return xp;
end $$;

-- 4. Fetch current user's profile, stats & gamification state
create or replace function public.dmeas_profile_get() returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  uid uuid := auth.uid();
  p dmeas.people;
  g dmeas.gamify;
  u_email text;
  t_name text;
  t_dept text;
  today_lk date := (now() at time zone 'Asia/Colombo')::date;
  v_reports int := 0;
  v_verified int := 0;
  v_alerts int := 0;
  v_missions int := 0;
  v_reviews int := 0;
  has_place boolean := false;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  select * into p from dmeas.people where id = uid and enabled;
  if not found then raise exception 'Account unavailable'; end if;

  insert into dmeas.gamify(person) values (uid) on conflict do nothing;
  select * into g from dmeas.gamify where person = uid;

  select email into u_email from auth.users where id = uid;
  if p.team is not null then
    select name, department into t_name, t_dept from dmeas.teams where id = p.team;
  end if;

  select count(*), count(*) filter (where stage not in ('pending', 'rejected'))
    into v_reports, v_verified
    from dmeas.incidents where owner = uid;

  select count(*) into v_alerts from dmeas.inbox where person = uid and seen is not null;
  select exists(select 1 from dmeas.places where person = uid and alerts) into has_place;

  if p.role = 'responder' and p.team is not null then
    select count(*) into v_missions from dmeas.assignments where team = p.team and status = 'completed';
  end if;
  if p.role = 'authority' then
    select count(*) into v_reviews from dmeas.events where actor = uid and stage in ('verified', 'resolved');
  end if;

  return jsonb_build_object(
    'profile', jsonb_build_object(
      'id', p.id,
      'name', p.name,
      'email', u_email,
      'role', p.role,
      'team', p.team,
      'team_name', t_name,
      'team_department', t_dept,
      'phone', coalesce(p.phone, ''),
      'district', coalesce(p.district, ''),
      'address', coalesce(p.address, ''),
      'emergency_contact_name', coalesce(p.emergency_contact_name, ''),
      'emergency_contact_phone', coalesce(p.emergency_contact_phone, ''),
      'avatar_color', coalesce(p.avatar_color, '#006d66'),
      'show_on_leaderboard', coalesce(p.show_on_leaderboard, true),
      'created', p.created
    ),
    'stats', jsonb_build_object(
      'reports_submitted', v_reports,
      'verified_reports', v_verified,
      'alerts_read', v_alerts,
      'missions_completed', v_missions,
      'reviews_done', v_reviews,
      'has_alert_location', has_place
    ),
    'gamify', jsonb_build_object(
      'checklist', coalesce(g.checklist, '[]'::jsonb),
      'quiz_scores', coalesce(g.quiz_scores, '{}'::jsonb),
      'streak', coalesce(g.streak, 0),
      'last_checkin', g.last_checkin,
      'checked_in_today', (g.last_checkin = today_lk),
      'xp', dmeas.compute_xp(uid)
    )
  );
end $$;

-- 5. Update current user's own profile (strictly self-only, cannot alter role or team)
create or replace function public.dmeas_profile_update(payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  uid uuid := auth.uid();
  clean_name text := left(trim(coalesce(payload->>'name', '')), 100);
  clean_phone text := nullif(regexp_replace(coalesce(payload->>'phone', ''), '[\s-]', '', 'g'), '');
  clean_district text := nullif(left(trim(coalesce(payload->>'district', '')), 80), '');
  clean_address text := nullif(left(trim(coalesce(payload->>'address', '')), 200), '');
  clean_ec_name text := nullif(left(trim(coalesce(payload->>'emergency_contact_name', '')), 100), '');
  clean_ec_phone text := nullif(regexp_replace(coalesce(payload->>'emergency_contact_phone', ''), '[\s-]', '', 'g'), '');
  clean_color text := coalesce(nullif(trim(payload->>'avatar_color'), ''), '#006d66');
  clean_lb boolean := coalesce((payload->>'show_on_leaderboard')::boolean, true);
begin
  if uid is null then raise exception 'Sign in first'; end if;
  if not exists (select 1 from dmeas.people where id = uid and enabled) then
    raise exception 'Account unavailable';
  end if;

  if length(clean_name) < 2 then
    raise exception 'Full name must be at least 2 characters.';
  end if;
  if clean_phone is not null and clean_phone !~ '^\+?[0-9]{9,15}$' then
    raise exception 'Enter a valid mobile number (9-15 digits).';
  end if;
  if clean_ec_phone is not null and clean_ec_phone !~ '^\+?[0-9]{9,15}$' then
    raise exception 'Enter a valid emergency contact phone number (9-15 digits).';
  end if;
  if clean_color !~ '^#[0-9a-fA-F]{6}$' then
    clean_color := '#006d66';
  end if;

  update dmeas.people
  set name = clean_name,
      phone = clean_phone,
      district = clean_district,
      address = clean_address,
      emergency_contact_name = clean_ec_name,
      emergency_contact_phone = clean_ec_phone,
      avatar_color = clean_color,
      show_on_leaderboard = clean_lb
  where id = uid;

  return public.dmeas_profile_get();
end $$;

-- 6. Save Emergency Kit & Safety Checklist items
create or replace function public.dmeas_gamify_save_checklist(p_items jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  uid uuid := auth.uid();
  allowed text[] := array[
    'water','first_aid','flashlight','powerbank','documents','medicine',
    'numbers','meeting_point','shutoff','evacuation','alert_loc','ec_contact'
  ];
  cleaned jsonb;
begin
  if uid is null or not exists (select 1 from dmeas.people where id = uid and enabled) then
    raise exception 'Account unavailable';
  end if;
  if jsonb_typeof(coalesce(p_items, '[]'::jsonb)) <> 'array' then
    raise exception 'Invalid checklist format';
  end if;

  select coalesce(jsonb_agg(distinct val), '[]'::jsonb) into cleaned
  from jsonb_array_elements_text(p_items) as t(val)
  where val = any(allowed);

  insert into dmeas.gamify(person, checklist, updated)
  values (uid, cleaned, now())
  on conflict (person) do update
    set checklist = excluded.checklist, updated = now();

  return public.dmeas_profile_get();
end $$;

-- 7. Save best quiz score for a disaster scenario
create or replace function public.dmeas_gamify_save_quiz(p_topic text, p_score int, p_total int) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  uid uuid := auth.uid();
  existing jsonb;
  prev_score int := 0;
  best_score int;
begin
  if uid is null or not exists (select 1 from dmeas.people where id = uid and enabled) then
    raise exception 'Account unavailable';
  end if;
  if coalesce(p_topic, '') not in ('flood', 'fire', 'landslide', 'first_aid') then
    raise exception 'Unknown quiz topic';
  end if;
  if p_total is null or p_total < 1 or p_total > 10 or p_score is null or p_score < 0 or p_score > p_total then
    raise exception 'Invalid quiz score';
  end if;

  insert into dmeas.gamify(person) values (uid) on conflict do nothing;
  select quiz_scores into existing from dmeas.gamify where person = uid for update;
  prev_score := coalesce((existing->p_topic->>'score')::int, 0);
  best_score := greatest(prev_score, p_score);

  update dmeas.gamify
  set quiz_scores = coalesce(existing, '{}'::jsonb) || jsonb_build_object(
        p_topic, jsonb_build_object('score', best_score, 'total', p_total, 'updated', now())
      ),
      updated = now()
  where person = uid;

  return public.dmeas_profile_get();
end $$;

-- 8. Daily preparedness check-in streak (Sri Lanka timezone)
create or replace function public.dmeas_gamify_checkin() returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  uid uuid := auth.uid();
  g dmeas.gamify;
  today_lk date := (now() at time zone 'Asia/Colombo')::date;
  new_streak int;
begin
  if uid is null or not exists (select 1 from dmeas.people where id = uid and enabled) then
    raise exception 'Account unavailable';
  end if;

  insert into dmeas.gamify(person) values (uid) on conflict do nothing;
  select * into g from dmeas.gamify where person = uid for update;

  if g.last_checkin = today_lk then
    return public.dmeas_profile_get();
  end if;

  if g.last_checkin = today_lk - 1 then
    new_streak := coalesce(g.streak, 0) + 1;
  else
    new_streak := 1;
  end if;

  update dmeas.gamify
  set streak = new_streak, last_checkin = today_lk, updated = now()
  where person = uid;

  return public.dmeas_profile_get();
end $$;

-- 9. Preparedness Leaderboard (opt-in active users)
create or replace function public.dmeas_leaderboard() returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null or not exists (select 1 from dmeas.people where id = uid and enabled) then
    raise exception 'Account unavailable';
  end if;

  return coalesce((
    select jsonb_agg(row_to_json(ranked))
    from (
      select
        p.id,
        p.name,
        p.role,
        coalesce(p.avatar_color, '#006d66') as avatar_color,
        t.name as team_name,
        (p.id = uid) as is_me,
        dmeas.compute_xp(p.id) as xp,
        coalesce(g.streak, 0) as streak,
        case when g.checklist is not null and jsonb_typeof(g.checklist) = 'array'
          then jsonb_array_length(g.checklist) else 0 end as checklist_count,
        case when g.quiz_scores is not null and jsonb_typeof(g.quiz_scores) = 'object'
          then (select count(*) from jsonb_object_keys(g.quiz_scores)) else 0 end as quizzes_done
      from dmeas.people p
      left join dmeas.gamify g on g.person = p.id
      left join dmeas.teams t on t.id = p.team
      where p.enabled and coalesce(p.show_on_leaderboard, true)
      order by dmeas.compute_xp(p.id) desc, p.created asc
      limit 20
    ) ranked
  ), '[]'::jsonb);
end $$;

revoke all on function dmeas.compute_xp(uuid),
  public.dmeas_profile_get(),
  public.dmeas_profile_update(jsonb),
  public.dmeas_gamify_save_checklist(jsonb),
  public.dmeas_gamify_save_quiz(text, int, int),
  public.dmeas_gamify_checkin(),
  public.dmeas_leaderboard()
  from public, anon, authenticated;

grant execute on function
  public.dmeas_profile_get(),
  public.dmeas_profile_update(jsonb),
  public.dmeas_gamify_save_checklist(jsonb),
  public.dmeas_gamify_save_quiz(text, int, int),
  public.dmeas_gamify_checkin(),
  public.dmeas_leaderboard()
  to authenticated;

commit;