-- Adds an email column to pj_profiles so the app can notify a clerk/admin
-- directly when their account is activated, instead of relying on someone
-- telling them in person. Backfills existing rows from auth.users (run as
-- the SQL Editor's postgres role, which can read auth.users; the app's own
-- anon/authenticated roles never get that access).

alter table pj_profiles add column if not exists email text;

update pj_profiles p
set email = u.email
from auth.users u
where u.id = p.id and p.email is null;
