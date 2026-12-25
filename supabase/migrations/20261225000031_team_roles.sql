-- Job roles for the team, and the superadmin above them.
--
-- A job role says, for each part of the admin site, whether its people may see it or also change
-- things there. A superadmin may do everything, and is the only one who manages the team, the job
-- roles, and whether payments are on. The main account, made by private.make_owner(), cannot be
-- changed or removed from the site by anyone, so nobody can lock the business out.

create function private.are_rights(p jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(p) = 'object' then not exists (
    select 1 from jsonb_each_text(p)
    where value not in ('see', 'change') or key not in ('prices', 'services', 'bookings',
      'cleaners', 'reviews', 'payments', 'accounting', 'promotions')) else false end;
$$;

create table public.job_roles (
  id uuid primary key default gen_random_uuid(),
  name_en text not null check (length(name_en) between 1 and 60),
  name_fr text not null check (length(name_fr) between 1 and 60),
  -- {"bookings": "change", "payments": "see"}: a part that is not named stays closed.
  rights jsonb not null check (private.are_rights(rights)),
  created_at timestamptz not null default clock_timestamp()
);

insert into public.job_roles (name_en, name_fr, rights) values
  ('Administrator', 'Administrateur', '{"prices": "change", "services": "change",
    "bookings": "change", "cleaners": "change", "reviews": "change", "payments": "change",
    "accounting": "change", "promotions": "change"}'),
  ('Operator', 'Opérateur', '{"prices": "see", "services": "see", "bookings": "see",
    "cleaners": "see", "reviews": "see", "payments": "see", "promotions": "see"}'),
  ('Customer support', 'Service à la clientèle', '{"prices": "see", "services": "see",
    "bookings": "change", "cleaners": "see", "reviews": "change", "payments": "see"}'),
  ('Cleaner recruitment', 'Recrutement des préposés', '{"bookings": "see", "cleaners": "change",
    "reviews": "see"}'),
  ('Marketing', 'Marketing', '{"prices": "see", "services": "see", "reviews": "see",
    "promotions": "change"}'),
  ('Accountant', 'Comptable', '{"payments": "see", "accounting": "change"}');

alter table public.admin_users
  add column name text not null default '' check (length(name) <= 80),
  add column position text not null default '' check (length(position) <= 80),
  add column superadmin boolean not null default false,
  add column main_account boolean not null default false,
  add column job_role_id uuid references public.job_roles (id);

update public.admin_users set superadmin = (role = 'owner');
update public.admin_users set main_account = true
where user_id = (select user_id from public.admin_users where superadmin order by created_at limit 1);

-- Operators keep what they could do, in a job role made for each mix of extra rights. One thing is
-- less: ending and creating promotions now comes with sending them, which operators could not do.
insert into public.job_roles (name_en, name_fr, rights)
select distinct
  'Operator' || case when can_edit_prices then ' + prices' else '' end
    || case when can_review_cleaners then ' + cleaners' else '' end
    || case when can_keep_books then ' + accounting' else '' end,
  'Opérateur' || case when can_edit_prices then ' + prix' else '' end
    || case when can_review_cleaners then ' + préposés' else '' end
    || case when can_keep_books then ' + comptabilité' else '' end,
  (select rights from public.job_roles where name_en = 'Operator')
    || case when can_edit_prices then '{"prices": "change"}'::jsonb else '{}' end
    || case when can_review_cleaners then '{"cleaners": "change"}'::jsonb else '{}' end
    || case when can_keep_books then '{"accounting": "change"}'::jsonb else '{}' end
from public.admin_users
where not superadmin and (can_edit_prices or can_review_cleaners or can_keep_books);
update public.admin_users a set job_role_id = r.id from public.job_roles r
where not a.superadmin and r.name_en =
  'Operator' || case when a.can_edit_prices then ' + prices' else '' end
    || case when a.can_review_cleaners then ' + cleaners' else '' end
    || case when a.can_keep_books then ' + accounting' else '' end;

alter table public.admin_users
  add check (superadmin or job_role_id is not null),
  add check (superadmin or not main_account);

-- People added before they ever signed in. They join when they first open the admin site.
create table public.admin_invites (
  email text primary key check (email = lower(email) and email like '%_@_%' and length(email) <= 254),
  name text not null check (length(name) <= 80),
  position text not null check (length(position) <= 80),
  superadmin boolean not null,
  job_role_id uuid references public.job_roles (id),
  created_at timestamptz not null default now(),
  check (superadmin or job_role_id is not null)
);

alter table public.job_roles enable row level security;
alter table public.admin_invites enable row level security;
revoke all on public.job_roles, public.admin_invites from anon, authenticated;

-- ------------------------------------------------------------- who may what

-- Everyone signs in with an emailed code, or with Google or Apple. Anybody could register someone
-- else's address with a password, so such a sign-in never opens the admin site.
create function private.proved_their_email() returns boolean
language sql stable set search_path = '' as $$
  select not coalesce((select auth.jwt()) -> 'amr' @> '[{"method": "password"}]', false);
$$;

create or replace function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select private.proved_their_email()
    and exists (select 1 from public.admin_users where user_id = (select auth.uid()));
$$;

create function private.is_superadmin() returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_admin() and exists (
    select 1 from public.admin_users where user_id = (select auth.uid()) and superadmin);
$$;

-- p_level: 'see' or 'change'. Whoever may change something also sees it.
create function private.can(p_part text, p_level text) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_admin() and exists (
    select 1 from public.admin_users a left join public.job_roles r on r.id = a.job_role_id
    where a.user_id = (select auth.uid())
      and (a.superadmin or r.rights ->> p_part in (p_level, 'change')));
$$;

create or replace function private.can_edit_prices() returns boolean
language sql stable security definer set search_path = '' as $$
  select private.can('prices', 'change');
$$;
create or replace function private.can_review_cleaners() returns boolean
language sql stable security definer set search_path = '' as $$
  select private.can('cleaners', 'change');
$$;
create or replace function private.can_keep_books() returns boolean
language sql stable security definer set search_path = '' as $$
  select private.can('accounting', 'change');
$$;

-- These functions stay as they are, except for the line that says who may call them.
do $$
declare
  f record;
  body text;
begin
  for f in select * from (values
    ('set_service_status(text, text, text)', 'is_owner()', $r$can('services', 'change')$r$),
    ('resolve_problem(uuid, text)', 'is_owner()', $r$can('bookings', 'change')$r$),
    ('block_customer(uuid, text)', 'is_owner()', $r$can('bookings', 'change')$r$),
    ('get_blocked_customers()', 'is_admin()', $r$can('bookings', 'see')$r$),
    ('hide_review(uuid, text, text)', 'is_owner()', $r$can('reviews', 'change')$r$),
    ('get_payments()', 'is_admin()', $r$can('payments', 'see')$r$),
    ('refund_payment(uuid, integer, text)', 'is_owner()', $r$can('payments', 'change')$r$),
    ('set_payment_mode(text)', 'is_owner()', 'is_superadmin()'),
    ('get_promotions()', 'is_admin()', $r$can('promotions', 'see')$r$),
    ('create_promotion(jsonb)', 'can_edit_prices()', $r$can('promotions', 'change')$r$),
    ('stop_promotion(uuid)', 'can_edit_prices()', $r$can('promotions', 'change')$r$),
    ('save_mailing_address(text)', 'is_owner()', $r$can('promotions', 'change')$r$),
    ('send_promotion(uuid, text, text, text, boolean)', 'is_owner()', $r$can('promotions', 'change')$r$),
    ('get_books(date, date, boolean)', 'can_keep_books()', $r$can('accounting', 'see')$r$)
  ) as x (name, was, now_is) loop
    body := pg_get_functiondef(('public.' || f.name)::regprocedure);
    if (length(body) - length(replace(body, 'private.' || f.was, ''))) <> length('private.' || f.was) then
      raise exception 'The check in % is not where it was', f.name;
    end if;
    execute replace(body, 'private.' || f.was, 'private.' || f.now_is);
  end loop;
end;
$$;

-- Names, for whoever sees a page that shows them.
create or replace function public.get_cleaner_summaries() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (private.can('cleaners', 'see') or private.can('bookings', 'see')
    or private.can('reviews', 'see')) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return (select coalesce(jsonb_agg(jsonb_build_object(
    'user_id', c.user_id, 'name', coalesce(c.display_name, ''), 'status', c.status,
    'jobs_finished', (select count(*) from public.bookings b
      where b.cleaner_id = c.user_id and b.status = 'finished'),
    'recent_cancellations', private.recent_cancellations(c.user_id))), '[]')
    from public.cleaners c);
end;
$$;

-- With the booking's number, which someone who only sees reviews could not read otherwise.
create function public.get_all_reviews() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.can('reviews', 'see') then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return (
    select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc), '[]') from (
      select r.booking_id, r.author, r.cleaner_id, r.rating, r.comment, r.created_at,
        r.hidden_reason, b.reference
      from public.reviews r join public.bookings b on b.id = r.booking_id
      order by r.created_at desc limit 200) x);
end;
$$;

create or replace function private.can_see_job_photo(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.can('bookings', 'see') or exists (
    select 1 from public.bookings b
    where b.id::text = split_part(p_name, '/', 1)
      and (select auth.uid()) in (b.customer_id, b.cleaner_id));
$$;

-- The commission is on the prices page, and the promotions page compares discounts with it.
alter policy "public definitions" on public.setting_definitions
  using (is_public or (select private.can('prices', 'see')) or (select private.can('promotions', 'see')));
alter policy "public settings" on public.settings
  using ((select private.can('prices', 'see')) or (select private.can('promotions', 'see'))
    or exists (
      select 1 from public.setting_definitions d
      where d.category_id = settings.category_id and d.key = settings.key and d.is_public));
alter policy "admins read history" on public.change_history
  using ((select private.can('prices', 'see')));
alter policy "customers read their bookings" on public.bookings
  using (customer_id = (select auth.uid()) or (select private.can('bookings', 'see')));
alter policy "customers read their plans" on public.repeat_plans
  using (customer_id = (select auth.uid()) or (select private.can('bookings', 'see')));
alter policy "customers read their reports" on public.problems
  using (reported_by = (select auth.uid()) or (select private.can('bookings', 'see')));
alter policy "admins read chats" on public.chat_messages
  using ((select private.can('bookings', 'see')));
alter policy "customers and admins see photos" on storage.objects
  using (bucket_id = 'booking-photos' and ((storage.foldername(name))[1] = (select auth.uid())::text
    or (select private.can('bookings', 'see'))));
alter policy "admins read reviews" on public.reviews
  using ((select private.can('reviews', 'see')));
alter policy "customers read their payments" on public.payments
  using ((select private.can('payments', 'see')) or exists (
    select 1 from public.bookings b where b.id = booking_id and b.customer_id = (select auth.uid())));
alter policy "bookkeepers read the tax settings" on public.tax_settings
  using ((select private.can('accounting', 'see')));
alter policy "bookkeepers read expenses" on public.expenses
  using ((select private.can('accounting', 'see')));
alter policy "bookkeepers see receipts" on storage.objects
  using (bucket_id = 'receipts' and (select private.can('accounting', 'see')));

-- ----------------------------------------------------------------- the team

drop function public.save_admin(text, text, boolean, boolean, boolean);
drop function public.remove_admin(uuid);
drop function private.is_owner();
alter table public.admin_users
  drop column role, drop column can_edit_prices, drop column can_review_cleaners,
  drop column can_keep_books;

-- Run from the SQL editor, after signing in to the admin site for the first time:
--   select private.make_owner('you@example.com');
create or replace function private.make_owner(p_email text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.admin_users (user_id, email, superadmin, main_account)
  select id, email, true, true from auth.users where lower(email) = lower(p_email)
  on conflict (user_id) do update set superadmin = true, main_account = true, job_role_id = null;
  if not found then
    raise exception 'no_such_user';
  end if;
end;
$$;

-- Who is looking at the admin site, or null. The first visit of someone invited lets them in.
create function public.open_admin() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  invite public.admin_invites;
begin
  if not private.proved_their_email() then
    return null;
  end if;
  delete from public.admin_invites i using auth.users u
  where u.id = uid and lower(u.email) = i.email and u.email_confirmed_at is not null
  returning i.* into invite;
  if found then
    insert into public.admin_users (user_id, email, name, position, superadmin, job_role_id)
    values (uid, invite.email, invite.name, invite.position, invite.superadmin, invite.job_role_id)
    on conflict (user_id) do nothing;
  end if;
  return (
    select to_jsonb(a) - 'created_at' - 'job_role_id' || jsonb_build_object('job_role',
      (select to_jsonb(r) - 'created_at' from public.job_roles r where r.id = a.job_role_id))
    from public.admin_users a where a.user_id = uid);
end;
$$;

-- Everyone on the team sees who else is. Only a superadmin sees who has not signed in yet.
create function public.get_team() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'people', (
      select coalesce(jsonb_agg(to_jsonb(x) - 'job_role_id' || jsonb_build_object('job_role',
          (select to_jsonb(r) - 'created_at' from public.job_roles r where r.id = x.job_role_id))
        order by x.main_account desc, x.superadmin desc, x.created_at), '[]')
      from (
        select user_id, email, name, position, superadmin, main_account, job_role_id, created_at
        from public.admin_users
        union all
        select null, email, name, position, superadmin, false, job_role_id, created_at
        from public.admin_invites where private.is_superadmin()) x),
    'job_roles', (
      select coalesce(jsonb_agg(to_jsonb(r) - 'created_at' order by r.created_at), '[]')
      from public.job_roles r));
end;
$$;

-- Adds someone, or changes them. p: email, name, position, superadmin, job_role_id.
create function public.save_admin(p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  address text := lower(trim(p ->> 'email'));
  boss boolean := coalesce((p ->> 'superadmin')::boolean, false);
  job uuid := case when boss then null else (p ->> 'job_role_id')::uuid end;
  them uuid;
begin
  if not private.is_superadmin() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  -- An address may have changed since they joined, so the team's own list comes first.
  select user_id into them from public.admin_users where lower(email) = address;
  if not found then
    select id into them from auth.users where lower(email) = address;
  end if;
  if them = (select auth.uid()) then
    raise exception 'not_yourself';
  end if;
  if exists (select 1 from public.admin_users where user_id = them and main_account) then
    raise exception 'main_account';
  end if;
  if them is null then
    insert into public.admin_invites (email, name, position, superadmin, job_role_id)
    values (address, trim(p ->> 'name'), trim(p ->> 'position'), boss, job)
    on conflict (email) do update set name = excluded.name, position = excluded.position,
      superadmin = excluded.superadmin, job_role_id = excluded.job_role_id;
    return;
  end if;
  insert into public.admin_users (user_id, email, name, position, superadmin, job_role_id)
  values (them, address, trim(p ->> 'name'), trim(p ->> 'position'), boss, job)
  on conflict (user_id) do update set name = excluded.name, position = excluded.position,
    superadmin = excluded.superadmin, job_role_id = excluded.job_role_id;
  delete from public.admin_invites where email = address;
exception when check_violation or not_null_violation or foreign_key_violation then
  raise exception 'value_out_of_range';
end;
$$;

create function public.remove_admin(p_email text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  a public.admin_users;
begin
  if not private.is_superadmin() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select * into a from public.admin_users where lower(email) = lower(p_email);
  if a.user_id = (select auth.uid()) then
    raise exception 'not_yourself';
  end if;
  if a.main_account then
    raise exception 'main_account';
  end if;
  delete from public.admin_users where user_id = a.user_id;
  delete from public.admin_invites where email = lower(p_email);
end;
$$;

-- Adds a job role when p_id is null. A change counts at once for everyone who has it.
create function public.save_job_role(p_id uuid, p_name_en text, p_name_fr text, p_rights jsonb)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_superadmin() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_id is null then
    insert into public.job_roles (name_en, name_fr, rights)
    values (trim(p_name_en), trim(p_name_fr), p_rights);
    return;
  end if;
  update public.job_roles set name_en = trim(p_name_en), name_fr = trim(p_name_fr), rights = p_rights
  where id = p_id;
  if not found then
    raise exception 'job_changed';
  end if;
exception when check_violation or not_null_violation then
  raise exception 'value_out_of_range';
end;
$$;

create function public.delete_job_role(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_superadmin() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  delete from public.job_roles where id = p_id;
exception when foreign_key_violation then
  raise exception 'job_role_in_use';
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array['open_admin()', 'get_team()', 'save_admin(jsonb)', 'remove_admin(text)',
    'save_job_role(uuid, text, text, jsonb)', 'delete_job_role(uuid)', 'get_all_reviews()'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end;
$$;
