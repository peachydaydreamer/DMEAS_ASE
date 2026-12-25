-- Run in the SQL Editor AFTER you register, confirm your email and sign in once.
-- Replace the email below with your verified email. Never put a password here.
do $$
declare admin_email text := 'REPLACE_WITH_YOUR_EMAIL';
begin
 lock table dmeas.people in share row exclusive mode;
 if exists(select from dmeas.people where role='admin') then raise exception 'Administrator already exists'; end if;
 update dmeas.people set role='admin' where id=(
   select id from auth.users where lower(email)=lower(trim(admin_email)) and email_confirmed_at is not null
 ) and enabled;
 if not found then raise exception 'Check the email, verify the account and sign in once first'; end if;
end $$;
