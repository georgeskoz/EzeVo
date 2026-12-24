-- Home cleaning bookings. No payment is taken or recorded here.

create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique
    default 'HC-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
  customer_id uuid not null references auth.users (id),
  request_id uuid not null,
  category_id text not null default 'home_cleaning' references public.categories (id),
  city_id text not null references public.cities (id),
  status text not null default 'requested' check (status in
    ('requested', 'accepted', 'on_the_way', 'arrived', 'in_progress', 'finished',
     'cancelled', 'no_match')),
  created_at timestamptz not null default now(),
  language text not null check (language in ('en', 'fr')),

  contact_name text not null check (length(contact_name) between 1 and 120),
  contact_phone text not null check (contact_phone ~ '^\+1[2-9][0-9]{9}$'),

  street text not null check (length(street) between 3 and 200),
  unit text check (length(unit) <= 20),
  postal_code text not null check (postal_code ~ '^[A-Z][0-9][A-Z] [0-9][A-Z][0-9]$'),
  home_type text not null check (home_type in ('condo', 'apartment', 'house')),

  bedrooms smallint not null check (bedrooms between 1 and 4),
  bathrooms smallint not null check (bathrooms between 1 and 3),
  clean_type text not null check (clean_type in ('standard', 'deep', 'move')),
  extras text[] not null default '{}'
    check (extras <@ array['oven', 'fridge', 'cabinets', 'windows']),
  has_pets boolean not null,
  customer_has_supplies boolean not null,
  -- May the cleaner photograph the finished kitchen and bathroom?
  photo_consent boolean not null,
  access_method text not null check (access_method in ('home', 'concierge', 'lockbox', 'door_code')),
  notes text check (length(notes) <= 1000),
  photo_paths text[] not null default '{}' check (cardinality(photo_paths) <= 6),

  visit_date date not null,
  window_start smallint not null check (window_start in (9, 11, 13, 15)),
  starts_at timestamptz not null,
  frequency text not null check (frequency in ('once', 'weekly', 'biweekly', 'monthly')),

  -- What the customer agreed to. Later price changes never touch these.
  quote jsonb not null,
  total_cents integer not null check (total_cents > 0),
  late_cancel_fee_cents integer not null,
  late_cancel_cleaner_share_cents integer not null,
  free_cancel_hours integer not null,
  commission_bps integer not null,

  accepted_at timestamptz,
  cancelled_at timestamptz,
  cancellation_fee_cents integer,

  unique (customer_id, request_id),
  check (clean_type <> 'move' or cardinality(photo_paths) >= 1),
  check (clean_type <> 'move' or frequency = 'once'),
  check (late_cancel_cleaner_share_cents <= late_cancel_fee_cents)
);
create index on public.bookings (customer_id, starts_at desc);
create index on public.bookings (created_at desc);

-- Door and lockbox codes live apart from the booking, so reading a booking never reveals them.
-- The assigned cleaner gets the code through get_jobs(), on the day only.
create table public.booking_access_codes (
  booking_id uuid primary key references public.bookings (id) on delete cascade,
  code text not null check (length(code) between 1 and 60)
);

create table public.booking_events (
  id bigint generated always as identity primary key,
  booking_id uuid not null references public.bookings (id) on delete cascade,
  at timestamptz not null default now(),
  actor uuid,
  kind text not null
);
create index on public.booking_events (booking_id, at);

-- ----------------------------------------------------------------- price

-- packages/core/src/pricing.ts shows the same price while the customer fills in the form.
-- supabase/tests and packages/core tests keep the two equal.
create function public.quote_clean(
  p_city text, p_bedrooms integer, p_bathrooms integer,
  p_clean_type text, p_extras text[], p_frequency text
) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  s jsonb;
  lines jsonb;
  taxes jsonb;
  subtotal integer;
  tax_total integer;
  extra_bathrooms integer := greatest(0, p_bathrooms - case when p_bedrooms <= 2 then 1 else 2 end);
  extras text[];
  minutes integer;
  discount integer;
  repeat_subtotal integer;
  repeat_tax integer;
begin
  if p_bedrooms not between 1 and 4 or p_bathrooms not between 1 and 3
    or p_clean_type not in ('standard', 'deep', 'move')
    or p_frequency not in ('once', 'weekly', 'biweekly', 'monthly')
    or not p_extras <@ array['oven', 'fridge', 'cabinets', 'windows'] then
    raise exception 'invalid_booking';
  end if;

  select jsonb_object_agg(key, value) into s from public.settings
  where category_id = 'home_cleaning' and (city_id is null or city_id = p_city);
  if s ->> 'base_1' is null then
    raise exception 'invalid_booking';
  end if;

  select coalesce(array_agg(e order by o), '{}') into extras
  from unnest(array['oven', 'fridge', 'cabinets', 'windows']) with ordinality as x (e, o)
  where e = any (p_extras);

  select jsonb_agg(jsonb_build_object('code', code, 'cents', cents) order by o), sum(cents)
  into lines, subtotal
  from (
    select 1 as o, 'base' as code, (s ->> ('base_' || p_bedrooms))::integer as cents
    union all
    select 2, 'type_' || p_clean_type, (s ->> ('type_' || p_clean_type))::integer
    where p_clean_type <> 'standard'
    union all
    select 3, 'extra_bathroom', extra_bathrooms * (s ->> 'extra_bathroom')::integer
    where extra_bathrooms > 0
    union all
    select 3 + i, 'extra_' || e, (s ->> ('extra_' || e))::integer
    from unnest(extras) with ordinality as x (e, i)
  ) l;

  select jsonb_agg(jsonb_build_object('code', t.code, 'cents',
      ((subtotal::bigint * t.rate + 50000) / 100000)::integer) order by t.sort),
    sum((subtotal::bigint * t.rate + 50000) / 100000)
  into taxes, tax_total
  from public.province_taxes t join public.cities c using (province) where c.id = p_city;

  minutes := (s ->> ('minutes_base_' || p_bedrooms))::integer
    + case p_clean_type
        when 'deep' then (s ->> 'minutes_type_deep')::integer
        when 'move' then (s ->> 'minutes_type_move')::integer
        else 0 end
    + (extra_bathrooms + cardinality(extras)) * (s ->> 'minutes_extra')::integer;

  if p_frequency <> 'once' then
    discount := (s ->> ('repeat_' || p_frequency))::integer;
    repeat_subtotal := subtotal - ((subtotal::bigint * discount + 5000) / 10000)::integer;
    select sum((repeat_subtotal::bigint * t.rate + 50000) / 100000) into repeat_tax
    from public.province_taxes t join public.cities c using (province) where c.id = p_city;
  end if;

  return jsonb_build_object(
    'lines', lines, 'subtotal', subtotal, 'taxes', taxes, 'total', subtotal + tax_total,
    'minutes', minutes, 'discount_bps', discount, 'repeat_total', repeat_subtotal + repeat_tax
  );
end;
$$;

-- ---------------------------------------------------------------- places

create function public.city_for_postal_code(p_postal_code text) returns text
language sql stable set search_path = '' as $$
  select city_id from public.postal_prefixes
  where starts_with(upper(p_postal_code), prefix)
  order by length(prefix) desc limit 1;
$$;

-- --------------------------------------------------------------- booking

create function public.create_booking(p jsonb, p_expected_total integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  b public.bookings;
  city text;
  extras text[];
  photos text[];
  code text := nullif(trim(p ->> 'access_code'), '');
  today date := (now() at time zone 'America/Toronto')::date;
begin
  if uid is null then
    raise exception 'sign_in_required' using errcode = '42501';
  end if;

  -- A retry after a lost connection returns the booking already made.
  perform pg_advisory_xact_lock(hashtextextended(uid::text, 0));
  select * into b from public.bookings
  where customer_id = uid and request_id = (p ->> 'request_id')::uuid;
  if found then
    return jsonb_build_object('id', b.id, 'reference', b.reference);
  end if;

  city := public.city_for_postal_code(p ->> 'postal_code');
  if city is null or city is distinct from p ->> 'city_id' then
    raise exception 'postal_code_not_served';
  end if;
  if not exists (
    select 1 from public.category_cities
    where category_id = 'home_cleaning' and city_id = city and status in ('pilot', 'active')
  ) then
    raise exception 'service_not_open';
  end if;

  if (p ->> 'visit_date')::date not between today + 1 and today + 90 then
    raise exception 'date_not_available';
  end if;

  select coalesce(array_agg(distinct x), '{}') into extras
  from jsonb_array_elements_text(coalesce(p -> 'extras', '[]')) x;
  select coalesce(array_agg(x), '{}') into photos
  from jsonb_array_elements_text(coalesce(p -> 'photo_paths', '[]')) x;

  if p ->> 'clean_type' = 'move' and cardinality(photos) = 0 then
    raise exception 'photos_required';
  end if;
  if exists (
    select 1 from unnest(photos) x
    where not starts_with(x, uid::text || '/')
      or not exists (
        select 1 from storage.objects o where o.bucket_id = 'booking-photos' and o.name = x)
  ) then
    raise exception 'photo_missing';
  end if;
  if p ->> 'access_method' in ('lockbox', 'door_code') and code is null then
    raise exception 'access_code_required';
  end if;

  b.id := gen_random_uuid();
  b.quote := public.quote_clean(city, (p ->> 'bedrooms')::integer, (p ->> 'bathrooms')::integer,
    p ->> 'clean_type', extras, p ->> 'frequency');
  b.total_cents := (b.quote ->> 'total')::integer;
  if b.total_cents is distinct from p_expected_total then
    raise exception 'price_changed';
  end if;

  insert into public.bookings (
    id, customer_id, request_id, city_id, language, contact_name, contact_phone,
    street, unit, postal_code, home_type, bedrooms, bathrooms, clean_type, extras,
    has_pets, customer_has_supplies, photo_consent, access_method, notes, photo_paths,
    visit_date, window_start, starts_at, frequency, quote, total_cents,
    late_cancel_fee_cents, late_cancel_cleaner_share_cents, free_cancel_hours, commission_bps
  )
  select
    b.id, uid, (p ->> 'request_id')::uuid, city, p ->> 'language',
    trim(p ->> 'contact_name'), p ->> 'contact_phone',
    trim(p ->> 'street'), nullif(trim(p ->> 'unit'), ''), p ->> 'postal_code', p ->> 'home_type',
    (p ->> 'bedrooms')::smallint, (p ->> 'bathrooms')::smallint, p ->> 'clean_type', extras,
    (p ->> 'has_pets')::boolean, (p ->> 'customer_has_supplies')::boolean,
    (p ->> 'photo_consent')::boolean,
    p ->> 'access_method', nullif(trim(p ->> 'notes'), ''), photos,
    (p ->> 'visit_date')::date, (p ->> 'window_start')::smallint,
    ((p ->> 'visit_date')::date + make_time((p ->> 'window_start')::integer, 0, 0))
      at time zone 'America/Toronto',
    p ->> 'frequency', b.quote, b.total_cents,
    (s ->> 'late_cancel_fee')::integer, (s ->> 'late_cancel_cleaner_share')::integer,
    (s ->> 'free_cancel_hours')::integer, (s ->> 'commission')::integer
  from (
    select jsonb_object_agg(key, value) as s from public.settings
    where category_id = 'home_cleaning' and city_id = city
  ) x
  returning * into b;

  if p ->> 'access_method' in ('lockbox', 'door_code') then
    insert into public.booking_access_codes (booking_id, code) values (b.id, code);
  end if;
  insert into public.booking_events (booking_id, actor, kind) values (b.id, uid, 'requested');
  return jsonb_build_object('id', b.id, 'reference', b.reference);
end;
$$;

-- Free while nobody has accepted, within 5 minutes of booking, or early enough.
create function private.cancellation_fee(b public.bookings, p_at timestamptz) returns integer
language sql immutable set search_path = '' as $$
  select case
    when b.status = 'requested' then 0
    when p_at <= b.created_at + interval '5 minutes' then 0
    when p_at <= b.starts_at - make_interval(hours => b.free_cancel_hours) then 0
    else b.late_cancel_fee_cents
  end;
$$;

create function public.preview_cancellation(p_booking uuid) returns integer
language plpgsql stable security definer set search_path = '' as $$
declare
  b public.bookings;
begin
  select * into b from public.bookings
  where id = p_booking and customer_id = (select auth.uid())
    and status in ('requested', 'accepted', 'on_the_way');
  if not found then
    raise exception 'cannot_cancel';
  end if;
  return private.cancellation_fee(b, now());
end;
$$;

-- Records the fee owed. Nothing is charged until payments are built.
create function public.cancel_booking(p_booking uuid, p_expected_fee integer) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  b public.bookings;
  fee integer;
begin
  select * into b from public.bookings
  where id = p_booking and customer_id = (select auth.uid())
    and status in ('requested', 'accepted', 'on_the_way')
  for update;
  if not found then
    raise exception 'cannot_cancel';
  end if;
  fee := private.cancellation_fee(b, now());
  if fee > p_expected_fee then
    raise exception 'fee_changed';
  end if;
  update public.bookings
  set status = 'cancelled', cancelled_at = now(), cancellation_fee_cents = fee
  where id = b.id;
  insert into public.booking_events (booking_id, actor, kind)
  values (b.id, b.customer_id, 'cancelled');
  return fee;
end;
$$;

-- ---------------------------------------------------------------- access

alter table public.bookings enable row level security;
alter table public.booking_access_codes enable row level security;
alter table public.booking_events enable row level security;

revoke all on public.bookings, public.booking_access_codes, public.booking_events
  from anon, authenticated;
-- commission_bps is left out on purpose: admins read it from the settings.
grant select (
  id, reference, customer_id, request_id, category_id, city_id, status, created_at, language,
  contact_name, contact_phone, street, unit, postal_code, home_type, bedrooms, bathrooms,
  clean_type, extras, has_pets, customer_has_supplies, photo_consent, access_method, notes,
  photo_paths, visit_date, window_start, starts_at, frequency, quote, total_cents, late_cancel_fee_cents,
  late_cancel_cleaner_share_cents, free_cancel_hours, accepted_at, cancelled_at,
  cancellation_fee_cents
) on public.bookings to authenticated;
grant select on public.booking_access_codes, public.booking_events to authenticated;

create policy "customers read their bookings" on public.bookings for select to authenticated
  using (customer_id = (select auth.uid()) or (select private.is_admin()));
create policy "customers read their codes" on public.booking_access_codes for select to authenticated
  using (exists (
    select 1 from public.bookings b
    where b.id = booking_id and b.customer_id = (select auth.uid())));
create policy "customers read their events" on public.booking_events for select to authenticated
  using (exists (select 1 from public.bookings b where b.id = booking_id));

revoke execute on function
  public.create_booking(jsonb, integer), public.preview_cancellation(uuid),
  public.cancel_booking(uuid, integer)
from public, anon;
grant execute on function
  public.create_booking(jsonb, integer), public.preview_cancellation(uuid),
  public.cancel_booking(uuid, integer)
to authenticated;

-- ---------------------------------------------------------------- photos

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('booking-photos', 'booking-photos', false, 10485760,
  array['image/jpeg', 'image/png', 'image/webp', 'image/heic']);

create policy "customers add their photos" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'booking-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
create policy "customers and admins see photos" on storage.objects for select to authenticated
  using (
    bucket_id = 'booking-photos'
    and ((storage.foldername(name))[1] = (select auth.uid())::text or (select private.is_admin()))
  );
