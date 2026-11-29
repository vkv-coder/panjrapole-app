-- Adds a "master_admin" tier above "admin", same pattern as derasar-boli:
--   master_admin: everything an admin can do, PLUS can make someone an
--     Admin, or change/deactivate an existing Admin. Exactly one, ever
--     (this app has a single organization, unlike derasar-boli's
--     multi-tenant one-per-org model).
--   admin: unchanged full access, but can only add/pause/deactivate
--     Accountants now - cannot create another Admin or touch an existing
--     one.
--   clerk (displayed as "Accountant"): unchanged, entry-only.
--
-- pj_is_admin() is updated to treat master_admin as admin-equivalent so
-- every existing RLS policy/RPC gate built on it keeps working for the
-- master admin with zero other changes.

alter table pj_profiles drop constraint pj_profiles_role_check;
alter table pj_profiles add constraint pj_profiles_role_check
  check (role = any (array['master_admin', 'admin', 'clerk']));

create or replace function pj_is_admin()
returns boolean
language sql
stable security definer
set search_path to 'public'
as $$
  select exists(select 1 from pj_profiles where id = auth.uid() and role in ('admin', 'master_admin') and active);
$$;

create or replace function pj_admin_set_profile(p_id uuid, p_role text, p_active boolean)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_caller_role text;
  v_target_role text;
begin
  if not pj_is_admin() then raise exception 'Admin only.'; end if;
  if p_role not in ('clerk', 'admin') then raise exception 'Invalid role.'; end if;

  select role into v_caller_role from pj_profiles where id = auth.uid();
  select role into v_target_role from pj_profiles where id = p_id;

  -- The Master Admin account can never be changed through this screen -
  -- only by direct SQL, same reasoning as derasar-boli: an org (here, the
  -- whole app) must never be left with zero Master Admin by an accidental
  -- click.
  if v_target_role = 'master_admin' then
    raise exception 'The Master Admin account cannot be changed here.';
  end if;

  -- Only the Master Admin can create a new Admin, or touch an existing one
  -- (pause/reactivate/demote back to Accountant). A regular admin's reach
  -- is limited to Accountant accounts.
  if p_role = 'admin' and v_caller_role <> 'master_admin' then
    raise exception 'Only the Master Admin can make someone an Admin.';
  end if;
  if v_target_role = 'admin' and v_caller_role <> 'master_admin' then
    raise exception 'Only the Master Admin can change an existing Admin.';
  end if;

  update pj_profiles set role = p_role, active = p_active where id = p_id;
end;
$$;

revoke all on function pj_admin_set_profile(uuid, text, boolean) from public;
grant execute on function pj_admin_set_profile(uuid, text, boolean) to authenticated;

-- One-time promotion: the sole existing admin (vijay / unigoods2026@gmail.com)
-- becomes Master Admin.
update pj_profiles set role = 'master_admin'
  where id = '3e296978-ec55-484c-a995-0d9ad8a1e433';
