-- Sales tax starts on the day EzeVo is registered for it, and not before.
--
-- Decided by the owner on 2026-12-29: customers pay no sales tax until sales reach $30,000, and
-- each cleaner looks after their own taxes and gets a statement every month.
-- Only a registered business may charge the tax, so it starts from the number and the day a person
-- enters in Accounting. The computer only watches the $30,000 and warns in time: it cannot know the
-- company's other sales, and the limit counts those too.
-- https://www.canada.ca/en/revenue-agency/services/forms-publications/publications/2-2/small-suppliers.html

-- ------------------------------------------------------------- when a tax is charged

-- The first day of a visit that is taxed. Null: not charged. Kept by the trigger below.
alter table public.province_taxes add column since date;

create function private.set_tax_start() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.province_taxes set since = case
    when code = 'qst' then case when new.qst_number is not null then new.qst_since end
    else case when new.gst_hst_number is not null then new.gst_hst_since end end
  where true;
  return null;
end;
$$;
create trigger set_tax_start after insert or update on public.tax_settings
  for each row execute function private.set_tax_start();
-- For numbers entered before this migration.
update public.tax_settings set gst_hst_number = gst_hst_number where only_row;

-- An app from before this change adds every tax it can read. It must not see one that is not charged.
drop policy "anyone reads taxes" on public.province_taxes;
create policy "anyone reads the taxes we charge" on public.province_taxes for select
  using (since is not null);
create policy "admins read every tax" on public.province_taxes for select to authenticated
  using ((select private.is_admin()));

-- The taxes on a price, for a visit on that day. packages/core/src/pricing.ts does the same.
create function private.taxes_on(p_city text, p_day date, p_cents integer) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('code', t.code, 'cents',
    ((p_cents::bigint * t.rate + 50000) / 100000)::integer) order by t.sort), '[]')
  from public.province_taxes t join public.cities c using (province)
  where c.id = p_city and t.since <= p_day;
$$;

create function private.with_taxes(p_cents integer, p_taxes jsonb) returns integer
language sql immutable set search_path = '' as $$
  select p_cents + coalesce(sum((x ->> 'cents')::integer), 0)::integer
  from jsonb_array_elements(p_taxes) x;
$$;

-- ---------------------------------------------- every place a price is worked out, as before
-- The day of the visit decides, so all of them now know the day. A visit that is already booked
-- keeps the price the customer agreed to, until it is moved or its price changes.

drop function private.quote_at(jsonb, text, integer, boolean, integer);
create or replace function private.quote_at(
  p_quote jsonb, p_city text, p_start integer, p_express boolean, p_promo_cents integer default 0,
  p_day date default private.today()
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
  repeat_subtotal integer;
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

  taxes := private.taxes_on(p_city, p_day, subtotal);

  return p_quote || jsonb_build_object('lines', lines, 'subtotal', subtotal, 'taxes', taxes,
    'total', private.with_taxes(subtotal, taxes),
    -- Null on the later visits of a plan, which already have the discount.
    'repeat_total', case when jsonb_typeof(p_quote -> 'repeat_total') = 'number'
      then private.with_taxes(repeat_subtotal,
        private.taxes_on(p_city, p_day, repeat_subtotal)) end);
end;
$$;

drop function public.quote_clean(text, integer, integer, text, text[], text, integer, boolean);
create or replace function public.quote_clean(
  p_city text, p_bedrooms integer, p_bathrooms integer,
  p_clean_type text, p_extras text[], p_frequency text,
  p_start integer default 9, p_express boolean default false,
  p_day date default null
) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_start is null or p_start not between 0 and 23 then
    raise exception 'invalid_booking';
  end if;
  return private.quote_at(
    private.quote_work(p_city, p_bedrooms, p_bathrooms, p_clean_type, p_extras, p_frequency),
    p_city, p_start, p_express, 0, coalesce(p_day, private.today()));
end;
$$;

drop function private.quote_with_promotion(jsonb, text, integer);
create function private.quote_with_promotion(
  p_quote jsonb, p_city text, p_cents integer, p_day date
) returns jsonb
language sql stable security definer set search_path = '' as $$
  select p_quote || jsonb_build_object(
    'lines', (p_quote -> 'lines')
      || jsonb_build_array(jsonb_build_object('code', 'promotion', 'cents', -p_cents)),
    'subtotal', s, 'taxes', t, 'total', private.with_taxes(s, t))
  from (select (p_quote ->> 'subtotal')::integer - p_cents as s) x
  cross join lateral (select private.taxes_on(p_city, p_day, s) as t) y;
$$;

drop function public.preview_time(uuid, integer);
drop function private.price_for_window(public.bookings, integer);
create or replace function private.price_for_window(b public.bookings, p_window integer, p_day date)
returns public.bookings
language plpgsql stable security definer set search_path = '' as $$
declare
  full_price integer;
begin
  b.quote := private.quote_at(b.quote, b.city_id, p_window, false, 0, p_day);
  if b.promo_cents > 0 then
    -- A promotion is paid from our share only, so it may shrink with the price.
    full_price := (b.quote ->> 'subtotal')::integer;
    b.promo_cents := least(b.promo_cents, full_price - private.pay_for(full_price, b.commission_bps));
    b.quote := private.quote_at(b.quote, b.city_id, p_window, false, b.promo_cents, p_day);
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

create function public.preview_time(p_booking uuid, p_window integer, p_date date default null) returns integer
language sql stable security definer set search_path = '' as $$
  select (private.price_for_window(b, p_window, coalesce(p_date, b.visit_date))).total_cents from public.bookings b
  where b.id = p_booking and b.customer_id = (select auth.uid())
    and b.status in ('requested', 'accepted', 'no_match');
$$;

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
    p ->> 'clean_type', extras, p ->> 'frequency', (p ->> 'window_start')::integer, is_express,
    (p ->> 'visit_date')::date);
  b.promo_cents := 0;
  if promo_code is not null then
    -- One at a time, so that a code with a limit is never used too often.
    perform 1 from private.promotions x where x.code = promo_code for update;
    select * into promo from private.use_promotion(promo_code, uid, p ->> 'contact_phone', city,
      (b.quote ->> 'subtotal')::integer);
    b.promotion_id := promo.id;
    b.promo_cents := promo.cents;
    b.quote := private.quote_with_promotion(b.quote, city, promo.cents,
      (p ->> 'visit_date')::date);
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
  b := private.price_for_window(b, p_window, p_date);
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
  b := private.price_for_window(b, p_window, p_date);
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

create or replace function public.answer_price(p_request uuid, p_approve boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r public.price_requests;
  b public.bookings;
  new_subtotal integer;
  new_taxes jsonb;
begin
  select b1.* into b from public.bookings b1
    join public.price_requests r1 on r1.booking_id = b1.id
  where r1.id = p_request and b1.customer_id = (select auth.uid()) and b1.status = 'arrived'
  for update of b1;
  if not found then
    raise exception 'job_changed';
  end if;
  update public.price_requests set answered_at = now(),
    status = case when p_approve then 'approved' else 'declined' end
  where id = p_request and status = 'pending' returning * into r;
  if not found then
    raise exception 'job_changed';
  end if;
  if p_approve then
    new_subtotal := (b.quote ->> 'subtotal')::integer + r.extra_cents;
    new_taxes := private.taxes_on(b.city_id, b.visit_date, new_subtotal);
    update public.bookings set
      quote = quote || jsonb_build_object(
        'lines', (quote -> 'lines')
          || jsonb_build_array(jsonb_build_object('code', 'adjustment', 'cents', r.extra_cents)),
        'subtotal', new_subtotal, 'taxes', new_taxes, 'total', private.with_taxes(new_subtotal, new_taxes)),
      total_cents = private.with_taxes(new_subtotal, new_taxes),
      pay_cents = private.pay_for(new_subtotal + promo_cents, commission_bps)
    where id = b.id;
  end if;
  perform private.log(b.id, case when p_approve then 'price_approved' else 'price_declined' end);
end;
$$;

create or replace function private.book_next_visit(last public.bookings) returns void
language plpgsql security definer set search_path = '' as $$
declare
  plan public.repeat_plans;
  today date := (now() at time zone 'America/Toronto')::date;
  step interval;
  n integer := 1;
  next_date date;
  lines jsonb;
  subtotal integer;
  discount integer;
  taxes jsonb;
  next_id uuid;
begin
  select * into plan from public.repeat_plans
  where id = last.plan_id and stopped_at is null for update;
  if not found or exists (
    select 1 from public.bookings where plan_id = plan.id and plan_date > last.plan_date) then
    return;
  end if;
  -- Paused cities take no new visits. The plan goes on when the city opens again.
  if not exists (
    select 1 from public.category_cities
    where category_id = 'home_cleaning' and city_id = last.city_id and status in ('pilot', 'active')) then
    return;
  end if;

  -- Counted from the first date, so a monthly plan on the 31st does not drift.
  step := case plan.frequency
    when 'weekly' then interval '7 days' when 'biweekly' then interval '14 days'
    else interval '1 month' end;
  loop
    next_date := (plan.first_date + step * n)::date;
    exit when next_date > greatest(last.plan_date, last.visit_date) and next_date > today;
    n := n + 1;
  end loop;

  -- The first visit's price, less the discount shown when it was booked.
  select jsonb_agg(l), sum((l ->> 'cents')::integer) into lines, subtotal
  from jsonb_array_elements(last.quote -> 'lines') l
  where l ->> 'code' not in ('adjustment', 'repeat_discount', 'promotion');
  discount := ((subtotal::bigint * (last.quote ->> 'discount_bps')::integer + 5000) / 10000)::integer;
  if discount > 0 then
    lines := lines
      || jsonb_build_array(jsonb_build_object('code', 'repeat_discount', 'cents', -discount));
  end if;
  subtotal := subtotal - discount;
  taxes := private.taxes_on(last.city_id, next_date, subtotal);

  insert into public.bookings (
    customer_id, request_id, city_id, language, contact_name, contact_phone,
    street, unit, postal_code, home_type, bedrooms, bathrooms, clean_type, extras,
    has_pets, customer_has_supplies, photo_consent, access_method, notes, photo_paths,
    visit_date, window_start, starts_at, frequency, quote, total_cents,
    late_cancel_fee_cents, late_cancel_cleaner_share_cents, free_cancel_hours, commission_bps,
    plan_id, preferred_cleaner_id
  ) values (
    last.customer_id, gen_random_uuid(), last.city_id, last.language, last.contact_name,
    last.contact_phone, last.street, last.unit, last.postal_code, last.home_type, last.bedrooms,
    last.bathrooms, last.clean_type, last.extras, last.has_pets, last.customer_has_supplies,
    last.photo_consent, last.access_method, last.notes, last.photo_paths,
    next_date, last.window_start,
    (next_date + make_time(last.window_start, 0, 0)) at time zone 'America/Toronto',
    last.frequency,
    last.quote || jsonb_build_object('lines', lines, 'subtotal', subtotal, 'taxes', taxes,
      'total', private.with_taxes(subtotal, taxes), 'repeat_total', null),
    private.with_taxes(subtotal, taxes),
    last.late_cancel_fee_cents, last.late_cancel_cleaner_share_cents, last.free_cancel_hours,
    last.commission_bps, plan.id,
    case when last.cancel_reason is distinct from 'cleaner_left' then last.cleaner_id end
  ) returning id into next_id;
  insert into public.booking_access_codes (booking_id, code)
  select next_id, code from public.booking_access_codes where booking_id = last.id;
  insert into public.booking_events (booking_id, kind) values (next_id, 'repeat_booked');
end;
$$;

-- ---------------------------------------------------------------- the $30,000 limit

-- The limit counts all the company's taxable sales and those of the companies it is associated
-- with. EzeVo knows its own. These are typed in, before tax: this quarter, and this quarter with
-- the three before it. Null: nobody has said yet.
alter table public.tax_settings
  add column other_sales_quarter integer check (other_sales_quarter >= 0),
  add column other_sales_year integer check (other_sales_year >= 0),
  add column other_sales_on date,
  -- 0, 80 or 100: the last warning sent, in percent of the limit.
  add column limit_warned integer not null default 0,
  add check (other_sales_year >= other_sales_quarter);

create or replace function public.save_tax_settings(p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.can_keep_books() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  update public.tax_settings set
    gst_hst_number = nullif(trim(p ->> 'gst_hst_number'), ''),
    gst_hst_since = nullif(p ->> 'gst_hst_since', '')::date,
    qst_number = nullif(trim(p ->> 'qst_number'), ''),
    qst_since = nullif(p ->> 'qst_since', '')::date,
    income_tax_bps = (p ->> 'income_tax_bps')::integer,
    -- Saving the form confirms them, so the page can say when they are out of date.
    other_sales_on = case when p ->> 'other_sales_year' is not null then private.today() end,
    other_sales_quarter = (p ->> 'other_sales_quarter')::integer,
    other_sales_year = (p ->> 'other_sales_year')::integer
  where only_row;
exception when check_violation then
  raise exception 'value_out_of_range';
end;
$$;

-- What customers paid before tax, less refunds, in this quarter and the four before it.
create function private.sales_by_quarter(p_test boolean) returns table (start date, cents bigint)
language sql stable security definer set search_path = '' as $$
  with e as materialized (select * from private.book_entries(p_test))
  select q.start, coalesce((
    select sum(e.total - e.gst_hst - e.qst) from e
    where e.kind in ('visit', 'late_fee', 'refund')
      and e.day >= q.start and e.day < q.start + interval '3 months'), 0)
  from (select (date_trunc('quarter', private.today()) - interval '3 months' * n)::date as start
    from generate_series(0, 4) n) q
  order by q.start desc;
$$;

-- untaxed: visits booked before the tax was set to start, for a day on which it is due.
create function public.get_sales(p_test boolean default false) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.can('accounting', 'see') then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'quarters', (select jsonb_agg(to_jsonb(s) order by s.start desc) from private.sales_by_quarter(p_test) s),
    'untaxed', (
      select count(*) from public.bookings b
      where b.status not in ('cancelled', 'no_match')
        and jsonb_array_length(b.quote -> 'taxes')
          < jsonb_array_length(private.taxes_on(b.city_id, b.visit_date, 100))));
end;
$$;

-- Every hour: tells the main administrators once at 80% of the limit, and once when it is passed.
create function private.check_sales_limit() returns void
language plpgsql security definer set search_path = '' as $$
declare
  s public.tax_settings;
  sales bigint;
  level integer;
begin
  select * into s from public.tax_settings for update;
  if s.gst_hst_number is not null and s.qst_number is not null then
    return;
  end if;
  -- The last four quarters with this one, or the four before this one, whichever is more.
  select greatest(sum(cents) filter (where n <= 4) + coalesce(s.other_sales_year, 0),
    sum(cents) filter (where n >= 2)) into sales
  from (select cents, row_number() over (order by start desc) as n
    from private.sales_by_quarter(false)) x;
  level := case when sales > 3000000 then 100 when sales >= 2400000 then 80 else 0 end;
  if level > s.limit_warned then
    perform private.queue_message(a.user_id, 'admin', 'sales_limit', null,
      jsonb_build_object('sales_cents', sales, 'passed', level = 100))
    from public.admin_users a where a.superadmin;
  end if;
  if level <> s.limit_warned then
    update public.tax_settings set limit_warned = level where only_row;
  end if;
end;
$$;

-- ------------------------------------------------------------ the cleaners' statements

-- price: the clean before tax and before any promotion, which EzeVo pays. pay = price - fee.
-- tax: what the customer paid on top. It never goes through the cleaner's pay.
create function private.statement_lines(p_cleaner uuid default null) returns table (
  cleaner_id uuid, id uuid, day date, kind text, reference text, province text,
  price integer, fee integer, pay integer, tax integer, test boolean
)
language sql stable security definer set search_path = '' as $$
  with cleaning as (
    select p.cleaner_id, e.id, e.day, e.kind, e.label, e.province, e.cleaner, e.gst_hst + e.qst as tax,
      not p.live as test, p.captured_cents - p.platform_cents as whole_pay,
      case when p.kind = 'visit' and b.status <> 'cancelled'
        then (b.quote ->> 'subtotal')::integer + b.promo_cents
        else first.total - first.gst_hst - first.qst end as whole_price
    from private.book_entries(true) e
    left join public.refunds r on e.kind = 'refund' and r.id = e.id
    join public.payments p on p.id = coalesce(r.payment_id, e.id)
    join public.bookings b on b.id = p.booking_id
    join private.book_entries(true) first on first.id = p.id
    where e.kind in ('visit', 'late_fee', 'refund')
      and (p_cleaner is null or p.cleaner_id = p_cleaner)
  )
  select c.cleaner_id, c.id, c.day, c.kind, c.label, c.province, x.price, x.price - c.cleaner,
    c.cleaner, c.tax, c.test
  from cleaning c
  cross join lateral (select case when c.kind <> 'refund' then c.whole_price
    else coalesce(round(c.cleaner::numeric * c.whole_price / nullif(c.whole_pay, 0)), 0)::integer
    end as price) x
  union all
  select p.cleaner_id, p.id, (p.captured_at at time zone 'America/Toronto')::date, 'tip', b.reference,
    c.province, 0, 0, p.captured_cents, 0, not p.live
  from public.payments p join public.bookings b on b.id = p.booking_id
  join public.cities c on c.id = b.city_id
  where p.kind = 'tip' and p.status = 'captured' and (p_cleaner is null or p.cleaner_id = p_cleaner)
  union all
  select p.cleaner_id, r.id, (r.done_at at time zone 'America/Toronto')::date, 'refund', b.reference,
    c.province, 0, 0, -r.amount_cents, 0, not p.live
  from public.refunds r join public.payments p on p.id = r.payment_id
  join public.bookings b on b.id = p.booking_id
  join public.cities c on c.id = b.city_id
  where p.kind = 'tip' and r.status = 'done' and (p_cleaner is null or p.cleaner_id = p_cleaner);
$$;

-- The signed-in cleaner's own, for this year and last year.
create function public.get_statement_lines() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(l) - 'cleaner_id' order by l.day, l.id), '[]')
  from private.statement_lines((select auth.uid())) l
  where (select auth.uid()) is not null
    and l.day >= date_trunc('year', private.today()) - interval '1 year';
$$;

-- On the first of the month, for the month that ended. Nothing for a month without money.
create function private.queue_statements(p_month date) returns void
language sql security definer set search_path = '' as $$
  with l as materialized (select * from private.statement_lines()
    where day >= date_trunc('year', p_month) and day < p_month + interval '1 month')
  select private.queue_message(c.user_id, 'cleaner', 'statement', null, jsonb_build_object(
    'month', p_month, 'test', x.test, 'legal_name', c.legal_name, 'hst_number', c.hst_number,
    'lines', x.lines, 'year_price', x.year_price, 'year_pay', x.year_pay))
  from (
    select cleaner_id, test, sum(price) as year_price, sum(pay) as year_pay,
      jsonb_agg(to_jsonb(l) - 'cleaner_id' - 'id' - 'test' order by day, id)
        filter (where day >= p_month) as lines
    from l group by cleaner_id, test) x
  join public.cleaners c on c.user_id = x.cleaner_id
  where x.lines is not null;
$$;

-- ------------------------------------------------------------------------- messages

-- Administrators get emails too now. Their app sends no phone notifications.
alter table private.outbox drop constraint outbox_app_check,
  add constraint outbox_app_check check (app in ('customer', 'cleaner', 'admin'));

-- As before, with our tax numbers for the customer's receipt.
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
        'late_cancel_fee_cents', b.late_cancel_fee_cents, 'free_cancel_hours', b.free_cancel_hours,
        'tax_numbers', (select jsonb_build_object('gst_hst', s.gst_hst_number, 'qst', s.qst_number)
          from public.tax_settings s))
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

select cron.schedule('check-sales-limit', '15 * * * *', 'select private.check_sales_limit()');
-- 12:00 UTC is early morning in Toronto, already on the first.
select cron.schedule('queue-statements', '0 12 1 * *',
  $$select private.queue_statements((date_trunc('month', private.today()) - interval '1 month')::date)$$);

-- --------------------------------------------------------------------------- access

revoke execute on function public.quote_clean(text, integer, integer, text, text[], text, integer, boolean, date)
  from public;
grant execute on function public.quote_clean(text, integer, integer, text, text[], text, integer, boolean, date)
  to anon, authenticated;
revoke execute on function public.preview_time(uuid, integer, date), public.get_sales(boolean),
  public.get_statement_lines() from public, anon;
grant execute on function public.preview_time(uuid, integer, date), public.get_sales(boolean),
  public.get_statement_lines() to authenticated;
revoke execute on function private.set_tax_start(), private.taxes_on(text, date, integer),
  private.with_taxes(integer, jsonb), private.quote_at(jsonb, text, integer, boolean, integer, date),
  private.quote_with_promotion(jsonb, text, integer, date),
  private.price_for_window(public.bookings, integer, date), private.sales_by_quarter(boolean),
  private.check_sales_limit(), private.statement_lines(uuid), private.queue_statements(date)
  from public, anon, authenticated;
