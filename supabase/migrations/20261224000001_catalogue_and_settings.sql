-- Cities, services, prices and fees, and who may change them.
-- Money is stored in cents, percentages in basis points (100 = 1%).

create schema if not exists private;
grant usage on schema private to anon, authenticated;

-- ---------------------------------------------------------------- admins

create table public.admin_users (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  role text not null check (role in ('owner', 'operator')),
  can_edit_prices boolean not null default false,
  created_at timestamptz not null default now()
);

create function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admin_users where user_id = (select auth.uid()));
$$;

create function private.is_owner() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.admin_users
    where user_id = (select auth.uid()) and role = 'owner'
  );
$$;

create function private.can_edit_prices() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.admin_users
    where user_id = (select auth.uid()) and (role = 'owner' or can_edit_prices)
  );
$$;

-- Run once from the SQL editor, after signing in to the admin site for the first time:
--   select private.make_owner('you@example.com');
create function private.make_owner(p_email text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.admin_users (user_id, email, role)
  select id, email, 'owner' from auth.users where lower(email) = lower(p_email)
  on conflict (user_id) do update set role = 'owner';
  if not found then
    raise exception 'no_such_user';
  end if;
end;
$$;
revoke execute on function private.make_owner(text) from public, anon, authenticated;

-- ---------------------------------------------------------------- places

create table public.cities (
  id text primary key,
  name_en text not null,
  name_fr text not null,
  province text not null check (province in ('ON', 'QC')),
  sort smallint not null
);

-- rate is in thousandths of a percent, so 9.975% is 9975.
create table public.province_taxes (
  province text not null check (province in ('ON', 'QC')),
  code text not null,
  name_en text not null,
  name_fr text not null,
  rate integer not null check (rate between 1 and 100000),
  sort smallint not null,
  primary key (province, code)
);

-- The longest matching prefix wins; a null city marks an area we do not serve.
create table public.postal_prefixes (
  prefix text primary key check (prefix ~ '^[A-Z][0-9]?[A-Z]?$'),
  city_id text references public.cities (id)
);

-- -------------------------------------------------------------- services

-- "ready" is turned on by a migration, once the service is completely built.
-- Until then nobody can open it in any city.
create table public.categories (
  id text primary key,
  name_en text not null,
  name_fr text not null,
  sort smallint not null,
  ready boolean not null default false
);

create table public.category_cities (
  category_id text not null references public.categories (id),
  city_id text not null references public.cities (id),
  status text not null default 'coming_soon'
    check (status in ('hidden', 'coming_soon', 'pilot', 'active', 'paused')),
  primary key (category_id, city_id)
);

-- ------------------------------------------------------- prices and fees

create table public.setting_definitions (
  category_id text not null references public.categories (id),
  key text not null,
  per_city boolean not null,
  unit text not null check (unit in ('cents', 'bps', 'hours', 'minutes')),
  is_public boolean not null default true,
  min_value integer not null,
  max_value integer not null,
  primary key (category_id, key)
);

create table public.settings (
  category_id text not null,
  key text not null,
  city_id text references public.cities (id),
  value integer not null,
  updated_at timestamptz not null default now(),
  unique nulls not distinct (category_id, key, city_id),
  foreign key (category_id, key) references public.setting_definitions (category_id, key)
);

create table public.change_history (
  id bigint generated always as identity primary key,
  changed_at timestamptz not null default now(),
  changed_by uuid,
  category_id text not null,
  item text not null,
  city_id text,
  old_value text,
  new_value text not null
);
create index on public.change_history (changed_at desc);

create function private.check_setting() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  d public.setting_definitions;
begin
  select * into strict d from public.setting_definitions
  where category_id = new.category_id and key = new.key;
  if d.per_city <> (new.city_id is not null) then
    raise exception 'wrong_scope';
  end if;
  if new.value not between d.min_value and d.max_value then
    raise exception 'value_out_of_range' using detail = new.key;
  end if;
  new.updated_at := now();
  return new;
end;
$$;
create trigger check_setting before insert or update on public.settings
  for each row execute function private.check_setting();

create function private.record_setting_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.value is distinct from old.value then
    insert into public.change_history
      (changed_by, category_id, item, city_id, old_value, new_value)
    values ((select auth.uid()), new.category_id, new.key, new.city_id, old.value, new.value);
  end if;
  return null;
end;
$$;
create trigger record_setting_change after update on public.settings
  for each row execute function private.record_setting_change();

create function private.record_status_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status is distinct from old.status then
    insert into public.change_history
      (changed_by, category_id, item, city_id, old_value, new_value)
    values ((select auth.uid()), new.category_id, 'status', new.city_id, old.status, new.status);
  end if;
  return null;
end;
$$;
create trigger record_status_change after update on public.category_cities
  for each row execute function private.record_status_change();

-- Saves every edit from the admin page, or none of them.
-- p_changes: [{"key": "base_2", "city_id": "toronto", "old": 19500, "value": 19900}, ...]
create function public.save_settings(p_category text, p_changes jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  c record;
  current_value integer;
  saved integer := 0;
begin
  if not private.can_edit_prices() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  for c in
    select * from jsonb_to_recordset(p_changes)
      as x (key text, city_id text, old integer, value integer)
    order by key, city_id
  loop
    if c.value is null then
      raise exception 'value_out_of_range' using detail = c.key;
    end if;
    select value into current_value from public.settings
    where category_id = p_category and key = c.key and city_id is not distinct from c.city_id
    for update;
    if not found then
      raise exception 'unknown_setting' using detail = c.key;
    end if;
    if current_value is distinct from c.old then
      raise exception 'changed_by_someone_else' using detail = c.key;
    end if;
    update public.settings set value = c.value
    where category_id = p_category and key = c.key and city_id is not distinct from c.city_id;
    saved := saved + 1;
  end loop;

  if exists (
    select 1
    from public.settings fee
    join public.settings share using (category_id, city_id)
    where fee.category_id = p_category
      and fee.key = 'late_cancel_fee' and share.key = 'late_cancel_cleaner_share'
      and share.value > fee.value
  ) then
    raise exception 'cleaner_share_above_fee';
  end if;

  return saved;
end;
$$;

create function public.set_service_status(p_category text, p_city text, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_status in ('pilot', 'active')
    and not exists (select 1 from public.categories where id = p_category and ready) then
    raise exception 'service_not_ready';
  end if;
  update public.category_cities set status = p_status
  where category_id = p_category and city_id = p_city;
  if not found then
    raise exception 'unknown_service';
  end if;
end;
$$;

-- ---------------------------------------------------------------- access

alter table public.admin_users enable row level security;
alter table public.cities enable row level security;
alter table public.province_taxes enable row level security;
alter table public.postal_prefixes enable row level security;
alter table public.categories enable row level security;
alter table public.category_cities enable row level security;
alter table public.setting_definitions enable row level security;
alter table public.settings enable row level security;
alter table public.change_history enable row level security;

revoke all on
  public.admin_users, public.cities, public.province_taxes, public.postal_prefixes,
  public.categories, public.category_cities, public.setting_definitions, public.settings,
  public.change_history
from anon, authenticated;

grant select on
  public.cities, public.province_taxes, public.postal_prefixes, public.categories,
  public.category_cities, public.setting_definitions, public.settings
to anon, authenticated;
grant select on public.admin_users, public.change_history to authenticated;

create policy "anyone reads cities" on public.cities for select using (true);
create policy "anyone reads taxes" on public.province_taxes for select using (true);
create policy "anyone reads postal areas" on public.postal_prefixes for select using (true);
create policy "anyone reads services" on public.categories for select using (true);
create policy "anyone reads services on show" on public.category_cities for select
  using (status <> 'hidden' or (select private.is_admin()));
create policy "public definitions" on public.setting_definitions for select
  using (is_public or (select private.is_admin()));
create policy "public settings" on public.settings for select
  using (
    (select private.is_admin())
    or exists (
      select 1 from public.setting_definitions d
      where d.category_id = settings.category_id and d.key = settings.key and d.is_public
    )
  );
create policy "admins read admins" on public.admin_users for select to authenticated
  using ((select private.is_admin()));
create policy "admins read history" on public.change_history for select to authenticated
  using ((select private.is_admin()));

revoke execute on function public.save_settings(text, jsonb) from public, anon;
revoke execute on function public.set_service_status(text, text, text) from public, anon;
grant execute on function public.save_settings(text, jsonb) to authenticated;
grant execute on function public.set_service_status(text, text, text) to authenticated;

-- ------------------------------------------------------- starting values

insert into public.cities (id, name_en, name_fr, province, sort) values
  ('toronto', 'Toronto', 'Toronto', 'ON', 1),
  ('ottawa', 'Ottawa', 'Ottawa', 'ON', 2),
  ('gatineau', 'Gatineau', 'Gatineau', 'QC', 3),
  ('montreal', 'Montreal', 'Montréal', 'QC', 4);

insert into public.province_taxes (province, code, name_en, name_fr, rate, sort) values
  ('ON', 'hst', 'HST', 'TVH', 13000, 1),
  ('QC', 'gst', 'GST', 'TPS', 5000, 1),
  ('QC', 'qst', 'QST', 'TVQ', 9975, 2);

insert into public.postal_prefixes (prefix, city_id) values
  ('M', 'toronto'),
  ('K1', 'ottawa'), ('K2', 'ottawa'), ('K4A', 'ottawa'), ('K4C', 'ottawa'),
  ('K4M', 'ottawa'), ('K4P', 'ottawa'),
  ('J8L', 'gatineau'), ('J8M', 'gatineau'), ('J8P', 'gatineau'), ('J8R', 'gatineau'),
  ('J8T', 'gatineau'), ('J8V', 'gatineau'), ('J8X', 'gatineau'), ('J8Y', 'gatineau'),
  ('J8Z', 'gatineau'), ('J9A', 'gatineau'), ('J9H', 'gatineau'), ('J9J', 'gatineau'),
  ('H', 'montreal'), ('H7', null); -- H7 is Laval

insert into public.categories (id, name_en, name_fr, sort, ready) values
  ('home_cleaning', 'Home cleaning', 'Ménage à domicile', 1, true),
  ('handyman', 'Handyman', 'Homme à tout faire', 2, false),
  ('lawn_care', 'Lawn care', 'Entretien de pelouse', 3, false),
  ('moving_help', 'Moving help', 'Aide au déménagement', 4, false),
  ('junk_removal', 'Junk removal', 'Ramassage d’encombrants', 5, false);

insert into public.category_cities (category_id, city_id, status)
select c.id, t.id,
  case when c.id = 'home_cleaning' and t.id = 'toronto' then 'pilot' else 'coming_soon' end
from public.categories c cross join public.cities t;

insert into public.setting_definitions
  (category_id, key, per_city, unit, is_public, min_value, max_value) values
  ('home_cleaning', 'base_1', true, 'cents', true, 1, 1000000),
  ('home_cleaning', 'base_2', true, 'cents', true, 1, 1000000),
  ('home_cleaning', 'base_3', true, 'cents', true, 1, 1000000),
  ('home_cleaning', 'base_4', true, 'cents', true, 1, 1000000),
  ('home_cleaning', 'late_cancel_fee', true, 'cents', true, 1, 100000),
  ('home_cleaning', 'late_cancel_cleaner_share', true, 'cents', true, 0, 100000),
  ('home_cleaning', 'free_cancel_hours', true, 'hours', true, 1, 168),
  ('home_cleaning', 'commission', true, 'bps', false, 0, 5000),
  ('home_cleaning', 'type_deep', false, 'cents', true, 1, 1000000),
  ('home_cleaning', 'type_move', false, 'cents', true, 1, 1000000),
  ('home_cleaning', 'extra_bathroom', false, 'cents', true, 1, 1000000),
  ('home_cleaning', 'extra_oven', false, 'cents', true, 1, 1000000),
  ('home_cleaning', 'extra_fridge', false, 'cents', true, 1, 1000000),
  ('home_cleaning', 'extra_cabinets', false, 'cents', true, 1, 1000000),
  ('home_cleaning', 'extra_windows', false, 'cents', true, 1, 1000000),
  ('home_cleaning', 'repeat_weekly', false, 'bps', true, 0, 9000),
  ('home_cleaning', 'repeat_biweekly', false, 'bps', true, 0, 9000),
  ('home_cleaning', 'repeat_monthly', false, 'bps', true, 0, 9000),
  ('home_cleaning', 'minutes_base_1', false, 'minutes', true, 15, 1440),
  ('home_cleaning', 'minutes_base_2', false, 'minutes', true, 15, 1440),
  ('home_cleaning', 'minutes_base_3', false, 'minutes', true, 15, 1440),
  ('home_cleaning', 'minutes_base_4', false, 'minutes', true, 15, 1440),
  ('home_cleaning', 'minutes_type_deep', false, 'minutes', true, 0, 1440),
  ('home_cleaning', 'minutes_type_move', false, 'minutes', true, 0, 1440),
  ('home_cleaning', 'minutes_extra', false, 'minutes', true, 0, 1440);

insert into public.settings (category_id, key, city_id, value)
select 'home_cleaning', v.key, c.city_id, c.value
from (values
  ('base_1', 16500, 15500, 12500, 13500),
  ('base_2', 19500, 18500, 15500, 16500),
  ('base_3', 26500, 24500, 20000, 21500),
  ('base_4', 31500, 30000, 25000, 27000),
  ('late_cancel_fee', 4500, 4500, 4500, 4500),
  ('late_cancel_cleaner_share', 3500, 3500, 3500, 3500),
  ('free_cancel_hours', 24, 24, 24, 24),
  ('commission', 1800, 1800, 1800, 1800)
) as v (key, toronto, ottawa, gatineau, montreal)
cross join lateral (values
  ('toronto', v.toronto), ('ottawa', v.ottawa), ('gatineau', v.gatineau), ('montreal', v.montreal)
) as c (city_id, value);

insert into public.settings (category_id, key, value) values
  ('home_cleaning', 'type_deep', 9000),
  ('home_cleaning', 'type_move', 15000),
  ('home_cleaning', 'extra_bathroom', 3000),
  ('home_cleaning', 'extra_oven', 3000),
  ('home_cleaning', 'extra_fridge', 3000),
  ('home_cleaning', 'extra_cabinets', 4000),
  ('home_cleaning', 'extra_windows', 4000),
  ('home_cleaning', 'repeat_weekly', 1500),
  ('home_cleaning', 'repeat_biweekly', 1000),
  ('home_cleaning', 'repeat_monthly', 500),
  ('home_cleaning', 'minutes_base_1', 150),
  ('home_cleaning', 'minutes_base_2', 180),
  ('home_cleaning', 'minutes_base_3', 240),
  ('home_cleaning', 'minutes_base_4', 300),
  ('home_cleaning', 'minutes_type_deep', 90),
  ('home_cleaning', 'minutes_type_move', 150),
  ('home_cleaning', 'minutes_extra', 30);
