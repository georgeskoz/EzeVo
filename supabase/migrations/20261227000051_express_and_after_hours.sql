-- Express: a clean today, as soon as possible or later in the day, at any hour, for a fee. And cleans after hours, as Express
-- or booked ahead, at a higher rate that takes the place of the Express fee. Decided 2026-12-27.

-- ---------------------------------------------------------------------- settings

insert into public.setting_definitions
  (category_id, key, per_city, unit, is_public, min_value, max_value) values
  ('home_cleaning', 'express_fee', true, 'cents', true, 0, 100000),
  -- 15000 is time and a half.
  ('home_cleaning', 'after_hours_rate', true, 'bps', true, 10000, 30000),
  -- Hours of the day, from the evening to the next morning.
  ('home_cleaning', 'after_hours_start', true, 'hours', true, 12, 23),
  ('home_cleaning', 'after_hours_end', true, 'hours', true, 0, 11);

insert into public.settings (category_id, key, city_id, value)
select 'home_cleaning', v.key, c.id, v.value
from (values ('express_fee', 2500), ('after_hours_rate', 15000), ('after_hours_start', 17),
  ('after_hours_end', 7)) as v (key, value)
cross join public.cities c;

alter table public.bookings
  add column express boolean not null default false,
  -- As soon as possible: there is no arrival window. window_start is the hour it was asked for.
  add column asap boolean not null default false,
  drop constraint bookings_window_start_check,
  add constraint bookings_window_start_check check (window_start between 0 and 23
    and (asap or window_start in (9, 11, 13, 15, 17, 19, 21, 23))),
  add constraint bookings_asap_check check (express or not asap),
  add constraint bookings_express_once check (not express or frequency = 'once');
grant select (express, asap) on public.bookings to authenticated;

-- Nobody gets these jobs without asking for them.
alter table public.cleaners
  add column takes_express boolean not null default false,
  add column takes_after_hours boolean not null default false;

create function private.time_setting(p_city text, p_key text) returns integer
language sql stable security definer set search_path = '' as $$
  select value from public.settings
  where category_id = 'home_cleaning' and key = p_key and city_id = p_city;
$$;

create function private.is_after_hours(p_city text, p_hour integer) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_hour >= private.time_setting(p_city, 'after_hours_start')
    or p_hour < private.time_setting(p_city, 'after_hours_end');
$$;

-- ------------------------------------------------------------------------- price

-- How much of a visit falls after hours, counted from the start of the arrival window.
create function private.after_hours_minutes(p_city text, p_start integer, p_minutes integer)
returns integer
language sql stable security definer set search_path = '' as $$
  select greatest(0, least(e, night_end) - greatest(s, 0))
    + greatest(0, least(e, 1440 + night_end) - greatest(s, night_start))
  from (select p_start * 60 as s, p_start * 60 + p_minutes as e,
    private.time_setting(p_city, 'after_hours_start') * 60 as night_start,
    private.time_setting(p_city, 'after_hours_end') * 60 as night_end) x;
$$;

-- The same work at another hour. The higher rate and the Express fee are never both charged: the
-- larger one is. packages/core/src/pricing.ts does the same in quoteAt().
create function private.quote_at(
  p_quote jsonb, p_city text, p_start integer, p_express boolean, p_promo_cents integer default 0
) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  minutes integer := (p_quote ->> 'minutes')::integer;
  discount_bps integer := (p_quote ->> 'discount_bps')::integer;
  repeats boolean := exists (
    select 1 from jsonb_array_elements(p_quote -> 'lines') l where l ->> 'code' = 'repeat_discount');
  lines jsonb;
  subtotal integer;
  after_hours integer;
  express_fee integer := case when p_express then private.time_setting(p_city, 'express_fee') else 0 end;
  discount integer := 0;
  taxes jsonb;
  tax_total integer;
  repeat_subtotal integer;
  repeat_tax integer;
begin
  select jsonb_agg(l order by n), sum((l ->> 'cents')::integer) into lines, subtotal
  from jsonb_array_elements(p_quote -> 'lines') with ordinality as x (l, n)
  where l ->> 'code' not in ('after_hours', 'express', 'repeat_discount', 'promotion');

  after_hours := (2 * subtotal::bigint * (private.time_setting(p_city, 'after_hours_rate') - 10000)
      * private.after_hours_minutes(p_city, p_start, minutes) + 10000 * minutes)
    / (20000 * minutes);
  if after_hours > 0 and after_hours >= express_fee then
    lines := lines || jsonb_build_array(jsonb_build_object('code', 'after_hours', 'cents', after_hours));
    subtotal := subtotal + after_hours;
  elsif express_fee > 0 then
    lines := lines || jsonb_build_array(jsonb_build_object('code', 'express', 'cents', express_fee));
    subtotal := subtotal + express_fee;
  end if;

  if discount_bps is not null then
    discount := ((subtotal::bigint * discount_bps + 5000) / 10000)::integer;
    repeat_subtotal := subtotal - discount;
  end if;
  if repeats then
    lines := lines
      || jsonb_build_array(jsonb_build_object('code', 'repeat_discount', 'cents', -discount));
    subtotal := repeat_subtotal;
  end if;
  if p_promo_cents > 0 then
    lines := lines
      || jsonb_build_array(jsonb_build_object('code', 'promotion', 'cents', -p_promo_cents));
    subtotal := subtotal - p_promo_cents;
  end if;

  select jsonb_agg(jsonb_build_object('code', t.code, 'cents',
      ((subtotal::bigint * t.rate + 50000) / 100000)::integer) order by t.sort),
    sum((subtotal::bigint * t.rate + 50000) / 100000),
    sum((repeat_subtotal::bigint * t.rate + 50000) / 100000)
  into taxes, tax_total, repeat_tax
  from public.province_taxes t join public.cities c using (province) where c.id = p_city;

  return p_quote || jsonb_build_object('lines', lines, 'subtotal', subtotal, 'taxes', taxes,
    'total', subtotal + tax_total,
    -- Null on the later visits of a plan, which already have the discount.
    'repeat_total', case when jsonb_typeof(p_quote -> 'repeat_total') = 'number'
      then repeat_subtotal + repeat_tax end);
end;
$$;

-- The price of the work alone moves out of reach, and quote_clean() adds when it happens.
alter function public.quote_clean(text, integer, integer, text, text[], text) set schema private;
alter function private.quote_clean(text, integer, integer, text, text[], text) rename to quote_work;
create function public.quote_clean(
  p_city text, p_bedrooms integer, p_bathrooms integer,
  p_clean_type text, p_extras text[], p_frequency text,
  p_start integer default 9, p_express boolean default false
) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_start is null or p_start not between 0 and 23 then
    raise exception 'invalid_booking';
  end if;
  return private.quote_at(
    private.quote_work(p_city, p_bedrooms, p_bathrooms, p_clean_type, p_extras, p_frequency),
    p_city, p_start, p_express);
end;
$$;

-- A booking at another hour, planned: the work costs what was agreed, the hour what it costs now.
create function private.price_for_window(b public.bookings, p_window integer)
returns public.bookings
language plpgsql stable security definer set search_path = '' as $$
declare
  full_price integer;
begin
  b.quote := private.quote_at(b.quote, b.city_id, p_window, false);
  if b.promo_cents > 0 then
    -- A promotion is paid from our share only, so it may shrink with the price.
    full_price := (b.quote ->> 'subtotal')::integer;
    b.promo_cents := least(b.promo_cents, full_price - private.pay_for(full_price, b.commission_bps));
    b.quote := private.quote_at(b.quote, b.city_id, p_window, false, b.promo_cents);
  end if;
  b.total_cents := (b.quote ->> 'total')::integer;
  b.pay_cents := private.pay_for((b.quote ->> 'subtotal')::integer + b.promo_cents, b.commission_bps);
  if b.express then
    b.late_cancel_fee_cents := private.time_setting(b.city_id, 'late_cancel_fee');
    b.late_cancel_cleaner_share_cents := private.time_setting(b.city_id, 'late_cancel_cleaner_share');
  end if;
  return b;
end;
$$;

-- Shown to the customer before they move a visit or choose another time.
create function public.preview_time(p_booking uuid, p_window integer) returns integer
language sql stable security definer set search_path = '' as $$
  select (private.price_for_window(b, p_window)).total_cents from public.bookings b
  where b.id = p_booking and b.customer_id = (select auth.uid())
    and b.status in ('requested', 'accepted', 'no_match');
$$;

-- ---------------------------------------------------------------- asking for a visit

-- Until when cleaners are asked. A visit as soon as possible has no start time to wait for.
create function private.offers_end(b public.bookings, p_from timestamptz) returns timestamptz
language sql immutable set search_path = '' as $$
  select case when b.asap then p_from + interval '2 hours'
    else least(p_from + interval '2 hours', b.starts_at) end;
$$;

-- As before, with the time to answer a visit as soon as possible.
create or replace function private.prepare_booking() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.plan_date := new.visit_date;
  if new.preferred_cleaner_id is not null then
    new.preferred_until := coalesce(new.preferred_until, now() + interval '24 hours');
  end if;
  new.offers_until := private.offers_end(new, coalesce(new.preferred_until, now()));
  new.tasks := private.tasks_for(new.clean_type, new.extras);
  new.pay_cents := private.pay_for((new.quote ->> 'subtotal')::integer + new.promo_cents,
    new.commission_bps);
  if new.frequency <> 'once' and new.plan_id is null then
    insert into public.repeat_plans (customer_id, frequency, first_date)
    values (new.customer_id, new.frequency, new.visit_date) returning id into new.plan_id;
  end if;
  return new;
end;
$$;

create or replace function private.check_requests() returns void
language plpgsql security definer set search_path = '' as $$
declare
  b public.bookings;
begin
  for b in
    select * from public.bookings where status = 'requested' for update skip locked
  loop
    if b.offers_until <= now() then
      update public.bookings set status = 'no_match' where id = b.id;
      insert into public.booking_events (booking_id, kind) values (b.id, 'no_match');
      continue;
    end if;
    perform private.send_offers(b);
    if b.preferred_until > now() and not exists (
      select 1 from public.offers where booking_id = b.id and status = 'open') then
      update public.bookings set preferred_until = now(),
        offers_until = private.offers_end(b, now())
      where id = b.id returning * into b;
      perform private.send_offers(b);
    end if;
  end loop;

  for b in
    select distinct on (x.plan_id) x.* from public.bookings x
    join public.repeat_plans p on p.id = x.plan_id and p.stopped_at is null
    order by x.plan_id, x.plan_date desc
  loop
    if b.status in ('no_match', 'finished', 'cancelled')
      and b.visit_date < (now() at time zone 'America/Toronto')::date then
      perform private.book_next_visit(b);
    end if;
  end loop;
end;
$$;

create or replace function private.release_job(b public.bookings) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.offers set status = 'released'
  where booking_id = b.id and cleaner_id = b.cleaner_id;
  update public.bookings set status = 'requested', cleaner_id = null, accepted_at = null,
    offers_until = private.offers_end(b, now())
  where id = b.id;
end;
$$;

-- As before, and Express visits: today, once, whoever is free first.
create or replace function public.create_booking(p jsonb, p_expected_total integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  b public.bookings;
  city text;
  extras text[];
  photos text[];
  code text := nullif(trim(p ->> 'access_code'), '');
  promo_code text := private.clean_code(p ->> 'promo_code');
  promo record;
  same_cleaner uuid;
  is_asap boolean := coalesce((p ->> 'asap')::boolean, false);
  is_express boolean := is_asap or coalesce((p ->> 'express')::boolean, false);
  starts timestamptz := ((p ->> 'visit_date')::date + make_time((p ->> 'window_start')::integer, 0, 0))
    at time zone 'America/Toronto';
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

  if is_asap then
    -- The price is for the hour in which the customer asks. Someone who took long looks again.
    if starts not between now() - interval '90 minutes' and now() + interval '5 minutes' then
      raise exception 'price_changed';
    end if;
  elsif is_express and ((p ->> 'visit_date')::date <> today or starts <= now()) then
    raise exception 'date_not_available';
  end if;
  if is_express then
    if p ->> 'frequency' <> 'once' then
      raise exception 'invalid_booking';
    end if;
  elsif (p ->> 'visit_date')::date not between today + 1 and today + 90 then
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

  -- Someone who can no longer come is passed over, and everyone is asked as usual.
  select c.user_id into same_cleaner from public.cleaners c
  where not is_express and c.user_id = (p ->> 'cleaner_id')::uuid and c.status = 'approved' and exists (
    select 1 from public.bookings x
    where x.customer_id = uid and x.cleaner_id = c.user_id and x.status = 'finished');

  b.id := gen_random_uuid();
  b.quote := public.quote_clean(city, (p ->> 'bedrooms')::integer, (p ->> 'bathrooms')::integer,
    p ->> 'clean_type', extras, p ->> 'frequency', (p ->> 'window_start')::integer, is_express);
  b.promo_cents := 0;
  if promo_code is not null then
    -- One at a time, so that a code with a limit is never used too often.
    perform 1 from private.promotions x where x.code = promo_code for update;
    select * into promo from private.use_promotion(promo_code, uid, p ->> 'contact_phone', city,
      (b.quote ->> 'subtotal')::integer);
    b.promotion_id := promo.id;
    b.promo_cents := promo.cents;
    b.quote := private.quote_with_promotion(b.quote, city, promo.cents);
  end if;
  b.total_cents := (b.quote ->> 'total')::integer;
  if b.total_cents is distinct from p_expected_total then
    raise exception 'price_changed';
  end if;

  insert into public.bookings (
    id, customer_id, request_id, city_id, language, contact_name, contact_phone,
    street, unit, postal_code, home_type, bedrooms, bathrooms, clean_type, extras,
    has_pets, customer_has_supplies, photo_consent, access_method, notes, photo_paths,
    visit_date, window_start, starts_at, frequency, quote, total_cents,
    late_cancel_fee_cents, late_cancel_cleaner_share_cents, free_cancel_hours, commission_bps,
    promotion_id, promo_cents, preferred_cleaner_id, preferred_until, express, asap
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
    starts,
    p ->> 'frequency', b.quote, b.total_cents,
    case when is_express then (s ->> 'express_fee')::integer else (s ->> 'late_cancel_fee')::integer end,
    case when is_express
      then private.pay_for((s ->> 'express_fee')::integer, (s ->> 'commission')::integer)
      else (s ->> 'late_cancel_cleaner_share')::integer end,
    (s ->> 'free_cancel_hours')::integer, (s ->> 'commission')::integer,
    b.promotion_id, b.promo_cents, same_cleaner,
    case when same_cleaner is not null then now() + interval '12 hours' end, is_express, is_asap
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

-- As before. Express and evening visits go to those who asked for them, whatever their usual hours.
create or replace function private.send_offers(b public.bookings) returns void
language sql security definer set search_path = '' as $$
  insert into public.offers (booking_id, cleaner_id)
  select b.id, c.user_id
  from public.cleaners c
  left join public.offers o on o.booking_id = b.id and o.cleaner_id = c.user_id
  where c.status = 'approved'
    and c.user_id <> b.customer_id
    and (coalesce(b.preferred_until, '-infinity') <= now() or c.user_id = b.preferred_cleaner_id)
    and (not b.payment_required or exists (
      select 1 from public.cleaner_accounts a where a.cleaner_id = c.user_id and a.ready))
    and private.area_for_postal_code(b.postal_code) = any (c.areas)
    and (not b.express or c.takes_express)
    and case when b.window_start in (9, 11, 13, 15) and not b.express
      then (extract(dow from b.visit_date)::integer * 100 + b.window_start) = any (c.slots)
      else c.takes_after_hours or (b.express and not private.is_after_hours(b.city_id, b.window_start)) end
    and (c.has_supplies or b.customer_has_supplies)
    and (o.status is null or o.status = 'closed')
    and exists (
      select 1 from public.cleaner_documents d
      where d.cleaner_id = c.user_id and d.kind = 'insurance' and d.status = 'approved'
        and d.expires_on >= b.visit_date)
    and private.is_free(c.user_id, b)
    and not exists (
      select 1 from public.cleaner_days_off f
      where f.cleaner_id = c.user_id and f.day = b.visit_date)
  order by private.recent_cancellations(c.user_id) >= 2,
    (select count(*) from public.bookings j
     where j.cleaner_id = c.user_id and j.starts_at > now() - interval '30 days'),
    random()
  limit greatest(0, case when b.express then 20 else 5 end - (
    select count(*) from public.offers where booking_id = b.id and status = 'open'))
  on conflict (booking_id, cleaner_id)
    do update set status = 'open', offered_at = now(), answered_at = null;
$$;

-- As before.
create or replace function public.answer_offer(p_booking uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  b public.bookings;
begin
  perform private.require_cleaner('approved');
  -- One answer at a time for this cleaner, then one winner for this booking.
  perform 1 from public.cleaners where user_id = uid for update;
  select * into b from public.bookings where id = p_booking for update;
  if not found or b.status <> 'requested' or b.offers_until <= now() or not exists (
    select 1 from public.offers
    where booking_id = p_booking and cleaner_id = uid and status = 'open') then
    raise exception 'offer_gone';
  end if;
  if not p_accept then
    update public.offers set status = 'declined', answered_at = now()
    where booking_id = p_booking and cleaner_id = uid;
    perform private.send_offers(b);
    return;
  end if;
  -- As soon as possible counts from the moment someone takes it, even past midnight.
  if b.asap then
    b.starts_at := now();
    b.visit_date := (now() at time zone 'America/Toronto')::date;
  end if;
  if not private.is_free(uid, b) then
    raise exception 'time_conflict';
  end if;
  update public.offers set status = 'accepted', answered_at = now()
  where booking_id = p_booking and cleaner_id = uid;
  update public.bookings set status = 'accepted', cleaner_id = uid, accepted_at = now(),
    starts_at = b.starts_at, visit_date = b.visit_date
  where id = p_booking;
  perform private.log(p_booking, 'accepted');
end;
$$;

-- Free until someone accepts. From then on they are on their way.
create or replace function private.cancellation_fee(b public.bookings, p_at timestamptz) returns integer
language sql immutable set search_path = '' as $$
  select case
    when b.status = 'requested' then 0
    when b.express then b.late_cancel_fee_cents
    when p_at <= b.created_at + interval '5 minutes' then 0
    when p_at <= b.starts_at - make_interval(hours => b.free_cancel_hours) then 0
    else b.late_cancel_fee_cents
  end;
$$;

-- As before, at the price of the new hour. An Express visit nobody took becomes a planned one.
drop function public.choose_another_time(uuid, date, integer);
create or replace function public.choose_another_time(p_booking uuid, p_date date, p_window integer,
  p_expected_total integer default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  b public.bookings;
  old_total integer;
  today date := (now() at time zone 'America/Toronto')::date;
  new_start timestamptz := (p_date + make_time(p_window, 0, 0)) at time zone 'America/Toronto';
begin
  if p_date not between today + 1 and today + 90 then
    raise exception 'date_not_available';
  end if;
  select * into b from public.bookings
  where id = p_booking and customer_id = (select auth.uid()) and status = 'no_match' for update;
  if not found then
    raise exception 'job_changed';
  end if;
  if not exists (
    select 1 from public.category_cities
    where category_id = 'home_cleaning' and city_id = b.city_id and status in ('pilot', 'active')
  ) then
    raise exception 'service_not_open';
  end if;
  old_total := b.total_cents;
  b := private.price_for_window(b, p_window);
  -- Refused when the customer has not seen the new price.
  if b.total_cents <> coalesce(p_expected_total, old_total) then
    raise exception 'price_changed';
  end if;
  delete from public.offers where booking_id = p_booking;
  update public.bookings set status = 'requested', visit_date = p_date, window_start = p_window,
    starts_at = new_start, offers_until = least(now() + interval '2 hours', new_start),
    express = false, asap = false, quote = b.quote, total_cents = b.total_cents, promo_cents = b.promo_cents,
    pay_cents = b.pay_cents, late_cancel_fee_cents = b.late_cancel_fee_cents,
    late_cancel_cleaner_share_cents = b.late_cancel_cleaner_share_cents
  where id = p_booking;
  perform private.log(p_booking, 'requested');
end;
$$;

-- As before, at the price of the new hour. An Express visit can become a planned one
-- until someone takes it.
drop function public.move_booking(uuid, date, integer);
create or replace function public.move_booking(p_booking uuid, p_date date, p_window integer,
  p_expected_total integer default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  b public.bookings;
  today date := (now() at time zone 'America/Toronto')::date;
  new_start timestamptz := (p_date + make_time(p_window, 0, 0)) at time zone 'America/Toronto';
  first_asked uuid;
  old_total integer;
  alone_until timestamptz;
begin
  select * into b from public.bookings
  where id = p_booking and customer_id = (select auth.uid()) and status in ('requested', 'accepted')
    and not (express and status = 'accepted')
  for update;
  if not found then
    raise exception 'job_changed';
  end if;
  -- Not even within 5 minutes of booking: from this moment on, money may be held for the old day.
  if b.status = 'accepted' and now() > b.starts_at - make_interval(hours => b.free_cancel_hours) then
    raise exception 'move_too_late';
  end if;
  if p_date not between today + 1 and today + 90
    or (p_date = b.visit_date and p_window = b.window_start) then
    raise exception 'date_not_available';
  end if;
  if not exists (
    select 1 from public.category_cities
    where category_id = 'home_cleaning' and city_id = b.city_id and status in ('pilot', 'active')) then
    raise exception 'service_not_open';
  end if;

  old_total := b.total_cents;
  b := private.price_for_window(b, p_window);
  -- Refused when the customer has not seen the new price.
  if b.total_cents <> coalesce(p_expected_total, old_total) then
    raise exception 'price_changed';
  end if;
  first_asked := coalesce(b.cleaner_id, case when b.preferred_until > now() then b.preferred_cleaner_id end);
  alone_until := case when first_asked is not null then now() + interval '12 hours' end;
  delete from public.offers where booking_id = b.id;
  update public.bookings set status = 'requested', cleaner_id = null, accepted_at = null,
    visit_date = p_date, window_start = p_window, starts_at = new_start,
    quote = b.quote, total_cents = b.total_cents, promo_cents = b.promo_cents, pay_cents = b.pay_cents,
    express = false, asap = false, late_cancel_fee_cents = b.late_cancel_fee_cents,
    late_cancel_cleaner_share_cents = b.late_cancel_cleaner_share_cents,
    preferred_cleaner_id = first_asked, preferred_until = alone_until,
    offers_until = least(coalesce(alone_until, now()) + interval '2 hours', new_start)
  where id = b.id returning * into b;
  perform private.log(b.id, 'moved');
end;
$$;

-- ------------------------------------------------------------------- on the day

-- An evening visit may well end, or even start, after midnight.
create function private.is_visit_day(b public.bookings) returns boolean
language sql stable set search_path = '' as $$
  select b.visit_date = (now() at time zone 'America/Toronto')::date
    or now() between b.starts_at and b.starts_at + interval '8 hours';
$$;

-- As before, also past midnight.
create or replace function public.advance_job(p_booking uuid, p_to text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  b public.bookings := private.lock_job(p_booking, case p_to
    when 'on_the_way' then 'accepted' when 'arrived' then 'on_the_way'
    when 'in_progress' then 'arrived' else '' end);
begin
  if not private.is_visit_day(b) then
    raise exception 'not_today';
  end if;
  if p_to = 'in_progress' and exists (
    select 1 from public.price_requests where booking_id = b.id and status = 'pending') then
    raise exception 'price_pending';
  end if;
  if p_to <> 'arrived' and not private.is_covered(b) then
    raise exception 'payment_waiting';
  end if;
  update public.bookings set status = p_to,
    arrived_at = case when p_to = 'arrived' then now() else arrived_at end,
    started_at = case when p_to = 'in_progress' then now() else started_at end
  where id = b.id;
  perform private.log(p_booking, p_to);
end;
$$;

create or replace function public.report_late(p_booking uuid, p_minutes integer) returns void
language plpgsql security definer set search_path = '' as $$
declare
  b public.bookings;
begin
  select x.* into b from public.bookings x
  where x.id = p_booking and x.cleaner_id = (select auth.uid()) and (x.status = 'on_the_way'
    or (x.status = 'accepted' and private.is_visit_day(x)))
  for update;
  if not found then
    raise exception 'job_changed';
  end if;
  -- A second tap on the same number tells the customer nothing new.
  if b.late_minutes = p_minutes then
    return;
  end if;
  update public.bookings set late_minutes = p_minutes where id = b.id;
  perform private.queue_message(b.customer_id, 'customer', 'running_late', b.id,
    jsonb_build_object('minutes', p_minutes));
end;
$$;

-- As before, also past midnight, and with what is Express.
create or replace function public.get_jobs() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', b.id, 'reference', b.reference, 'status', b.status, 'cancel_reason', b.cancel_reason,
    'area_id', private.area_for_postal_code(b.postal_code), 'city_id', b.city_id,
    'visit_date', b.visit_date, 'window_start', b.window_start, 'starts_at', b.starts_at,
    'frequency', b.frequency, 'express', b.express, 'asap', b.asap,
    'home_type', b.home_type, 'bedrooms', b.bedrooms, 'bathrooms', b.bathrooms,
    'clean_type', b.clean_type, 'extras', b.extras, 'has_pets', b.has_pets,
    'customer_has_supplies', b.customer_has_supplies, 'photo_consent', b.photo_consent,
    'minutes', b.quote -> 'minutes', 'subtotal_cents', (b.quote ->> 'subtotal')::integer + b.promo_cents,
    'commission_bps', b.commission_bps, 'pay_cents', b.pay_cents,
    'street', b.street, 'unit', b.unit, 'postal_code', b.postal_code,
    'contact_name', b.contact_name,
    'contact_phone', case when b.status in ('accepted', 'on_the_way', 'arrived', 'in_progress')
      then b.contact_phone end,
    'access_method', b.access_method, 'notes', b.notes, 'photo_paths', b.photo_paths,
    'access_code', case
      when private.is_visit_day(b)
        and b.status in ('accepted', 'on_the_way', 'arrived', 'in_progress')
      then (select code from public.booking_access_codes a where a.booking_id = b.id) end,
    'tasks', b.tasks, 'tasks_done', b.tasks_done, 'arrived_at', b.arrived_at,
    'focus', b.focus, 'late_minutes', b.late_minutes,
    'finish_photos', b.finish_photos,
    'price_request', (
      select jsonb_build_object('extra_cents', r.extra_cents, 'reason', r.reason, 'status', r.status)
      from public.price_requests r where r.booking_id = b.id order by r.created_at desc limit 1),
    'late_cancel_cleaner_share_cents', b.late_cancel_cleaner_share_cents,
    'cancellation_fee_cents', b.cancellation_fee_cents
  ) order by b.starts_at), '[]')
  from public.bookings b
  where b.cleaner_id = (select auth.uid()) and b.starts_at > now() - interval '60 days';
$$;

create or replace function public.get_offers() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'booking_id', b.id, 'area_id', private.area_for_postal_code(b.postal_code),
    'city_id', b.city_id, 'offers_until', b.offers_until,
    'visit_date', b.visit_date, 'window_start', b.window_start, 'frequency', b.frequency,
    'express', b.express, 'asap', b.asap,
    'home_type', b.home_type, 'bedrooms', b.bedrooms, 'bathrooms', b.bathrooms,
    'clean_type', b.clean_type, 'extras', b.extras, 'has_pets', b.has_pets,
    'customer_has_supplies', b.customer_has_supplies,
    'minutes', b.quote -> 'minutes', 'subtotal_cents', (b.quote ->> 'subtotal')::integer + b.promo_cents,
    'commission_bps', b.commission_bps, 'pay_cents', b.pay_cents
  ) order by b.express desc, b.starts_at), '[]')
  from public.offers o join public.bookings b on b.id = o.booking_id
  where o.cleaner_id = (select auth.uid()) and o.status = 'open'
    and b.status = 'requested' and b.offers_until > now()
    and private.is_approved_cleaner();
$$;

-- As before.
create or replace function private.plan_payments() returns void
language plpgsql security definer set search_path = '' as $$
declare
  b public.bookings;
begin
  -- The day has come and the card still does not work: nobody should set off.
  for b in
    select * from public.bookings
    where payment_required and status = 'accepted'
      -- A visit as soon as possible starts as it is accepted: give the card a moment.
      and starts_at + case when asap then interval '15 minutes' else interval '0' end <= now()
    for update skip locked
  loop
    if not private.is_covered(b) then
      update public.bookings set status = 'cancelled', cancelled_at = now(),
        cancel_reason = 'payment_failed', cancellation_fee_cents = 0
      where id = b.id;
      insert into public.booking_events (booking_id, kind) values (b.id, 'payment_failed');
    end if;
  end loop;

  -- After a refusal, the next try waits for another card.
  insert into public.payments (booking_id, cleaner_id, kind, amount_cents, platform_cents)
  select x.id, x.cleaner_id, 'visit', x.total_cents, x.total_cents - x.pay_cents
  from public.bookings x join public.payment_customers c on c.user_id = x.customer_id
  where x.payment_required and x.status in ('accepted', 'on_the_way', 'arrived')
    and x.starts_at - make_interval(hours => x.free_cancel_hours) <= now()
    and not exists (
      select 1 from public.payments p
      where p.booking_id = x.id and p.cleaner_id = x.cleaner_id and p.kind = 'visit'
        and p.amount_cents >= x.total_cents
        and (p.status in ('pending', 'held')
          or (p.status = 'failed' and p.created_at > c.card_saved_at)));

  -- A fee that became due before anything was held.
  insert into public.payments (booking_id, cleaner_id, kind, amount_cents, platform_cents)
  select x.id, x.cleaner_id, 'late_fee', x.cancellation_fee_cents,
    x.cancellation_fee_cents - x.late_cancel_cleaner_share_cents
  from public.bookings x join public.payment_customers c on c.user_id = x.customer_id
  where x.payment_required and x.status = 'cancelled' and x.cancellation_fee_cents > 0
    and x.cleaner_id is not null and x.cancelled_at > now() - interval '30 days'
    and not exists (
      select 1 from public.payments p
      where p.booking_id = x.id and (
        (p.kind = 'visit' and p.status in ('pending', 'held', 'captured'))
        or (p.kind = 'late_fee' and (p.status <> 'failed' or p.created_at > c.card_saved_at))));
end;
$$;

create or replace function public.take_messages() returns jsonb
language sql volatile security definer set search_path = '' as $$
  with taken as (
    update private.outbox set attempts = attempts + 1,
      next_try_at = now() + interval '1 minute' * power(4, attempts)
    where id in (
      select id from private.outbox
      where sent_at is null and attempts < 6 and next_try_at <= now()
      order by created_at limit 20 for update skip locked)
    returning *
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', o.id, 'kind', o.kind, 'app', o.app, 'data', o.data, 'created_at', o.created_at,
    'email', u.email,
    'language', coalesce(case o.app when 'cleaner' then c.language else b.language end, 'en'),
    'push_tokens', array(
      select token from public.push_tokens p where p.user_id = o.user_id and p.app = o.app),
    'booking', case when b.id is not null then jsonb_build_object(
      'id', b.id, 'reference', b.reference, 'visit_date', b.visit_date,
      'window_start', b.window_start, 'express', b.express, 'asap', b.asap, 'clean_type', b.clean_type,
      'bedrooms', b.bedrooms, 'bathrooms', b.bathrooms, 'frequency', b.frequency,
      'cleaner_name', (select display_name from public.cleaners x where x.user_id = b.cleaner_id),
      'cancellation_fee_cents', b.cancellation_fee_cents)
      -- Each side gets only its own money, and only the customer gets their address.
      || case o.app when 'customer' then jsonb_build_object(
        'street', b.street, 'unit', b.unit, 'quote', b.quote,
        'taxes', (select jsonb_agg(jsonb_build_object('code', t.code, 'name_en', t.name_en,
            'name_fr', t.name_fr, 'rate', t.rate))
          from public.province_taxes t join public.cities ci using (province)
          where ci.id = b.city_id),
        'late_cancel_fee_cents', b.late_cancel_fee_cents, 'free_cancel_hours', b.free_cancel_hours)
      else jsonb_build_object('pay_cents', b.pay_cents,
        'area_en', a.name_en, 'area_fr', a.name_fr,
        'late_cancel_cleaner_share_cents', b.late_cancel_cleaner_share_cents) end
    end) order by o.created_at), '[]')
  from taken o
  join auth.users u on u.id = o.user_id
  left join public.cleaners c on c.user_id = o.user_id
  left join public.bookings b on b.id = o.booking_id
  left join public.service_areas a on a.id = private.area_for_postal_code(b.postal_code);
$$;

-- ------------------------------------------------------------ a cleaner's own choice

create function public.set_extra_work(p_express boolean, p_after_hours boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  waiting public.bookings;
begin
  perform private.require_cleaner('draft', 'submitted', 'approved', 'paused');
  update public.cleaners set takes_express = p_express, takes_after_hours = p_after_hours
  where user_id = uid;
  -- 'closed' and not 'declined': the offer comes back if the switch does, in time.
  update public.offers o set status = 'closed'
  from public.bookings b
  where b.id = o.booking_id and o.cleaner_id = uid and o.status = 'open'
    and ((b.express and not p_express)
      or (not p_after_hours and case when b.express
        then private.is_after_hours(b.city_id, b.window_start)
        else b.window_start not in (9, 11, 13, 15) end));
  -- And what is waiting for someone right now shows at once.
  if p_express or p_after_hours then
    for waiting in
      select * from public.bookings
      where status = 'requested' and offers_until > now()
        and (express or window_start not in (9, 11, 13, 15))
      for update skip locked
    loop
      perform private.send_offers(waiting);
    end loop;
  end if;
end;
$$;

-- For the website's page for cleaners: what a two-bedroom clean pays today. The commission itself
-- is not readable there.
create function public.example_pay(p_city text) returns integer
language sql stable security definer set search_path = '' as $$
  select private.pay_for(
    (public.quote_clean(p_city, 2, 1, 'standard', '{}', 'once') ->> 'subtotal')::integer, value)
  from public.settings
  where category_id = 'home_cleaning' and key = 'commission' and (city_id = p_city or city_id is null)
  order by city_id nulls last
  limit 1;
$$;

-- ------------------------------------------------------------------------ access

revoke execute on function public.example_pay(text) from public;
grant execute on function public.example_pay(text) to anon, authenticated;

revoke execute on function public.quote_clean(text, integer, integer, text, text[], text, integer, boolean)
  from public;
grant execute on function public.quote_clean(text, integer, integer, text, text[], text, integer, boolean)
  to anon, authenticated;
revoke execute on function public.choose_another_time(uuid, date, integer, integer),
  public.move_booking(uuid, date, integer, integer), public.preview_time(uuid, integer),
  public.set_extra_work(boolean, boolean)
  from public, anon;
grant execute on function public.choose_another_time(uuid, date, integer, integer),
  public.move_booking(uuid, date, integer, integer), public.preview_time(uuid, integer),
  public.set_extra_work(boolean, boolean)
  to authenticated;
revoke execute on function private.time_setting(text, text), private.is_after_hours(text, integer),
  private.after_hours_minutes(text, integer, integer),
  private.quote_at(jsonb, text, integer, boolean, integer),
  private.quote_work(text, integer, integer, text, text[], text),
  private.price_for_window(public.bookings, integer),
  private.offers_end(public.bookings, timestamptz), private.is_visit_day(public.bookings)
  from public, anon, authenticated;
