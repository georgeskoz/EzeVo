-- Promotion codes, who agreed to receive offers, and sending the offers by email and text.
--
-- A discount comes out of the platform's share and never out of the cleaner's pay, so it can never
-- be larger than that share. Canada's anti-spam law (CASL) decides the rest: offers go only to
-- people who asked for them, name the sender with a mailing address, and can be stopped at once.

create table private.promotions (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9]{3,20}$'),
  percent_bps integer check (percent_bps between 1 and 5000),
  amount_cents integer check (amount_cents between 1 and 100000),
  min_subtotal_cents integer not null default 0 check (min_subtotal_cents between 0 and 1000000),
  -- Null means every city.
  city_ids text[] check (cardinality(city_ids) > 0),
  -- Whole days in Toronto, both included.
  starts_on date not null,
  ends_on date not null,
  max_uses integer check (max_uses > 0),
  first_booking_only boolean not null,
  stopped_at timestamptz,
  created_at timestamptz not null default now(),
  created_by uuid,
  check ((percent_bps is null) <> (amount_cents is null)),
  check (ends_on >= starts_on)
);

alter table public.bookings
  add column promotion_id uuid references private.promotions (id),
  -- Before tax. The quote and total_cents are after it, pay_cents is worked out before it.
  add column promo_cents integer not null default 0 check (promo_cents >= 0);
create index on public.bookings (promotion_id) where promotion_id is not null;

-- ------------------------------------------------------------- the price

create function private.today() returns date
language sql stable set search_path = '' as $$
  select (now() at time zone 'America/Toronto')::date;
$$;

-- As people type it: "hello 20" is HELLO20.
create function private.clean_code(p_code text) returns text
language sql immutable set search_path = '' as $$
  select nullif(upper(regexp_replace(p_code, '[\s-]', '', 'g')), '');
$$;

create function private.platform_share(p_subtotal integer, p_city text) returns integer
language sql stable security definer set search_path = '' as $$
  select p_subtotal - private.pay_for(p_subtotal, value) from public.settings
  where category_id = 'home_cleaning' and key = 'commission' and city_id = p_city;
$$;

-- The discount for this person, or the reason there is none. Cancelled requests do not count as a
-- use. The phone number stops the same person from coming back with another email address.
create function private.use_promotion(
  p_code text, p_user uuid, p_phone text, p_city text, p_subtotal integer
) returns table (id uuid, cents integer)
language plpgsql stable security definer set search_path = '' as $$
declare
  p private.promotions;
begin
  select * into p from private.promotions x where x.code = private.clean_code(p_code);
  if not found then
    raise exception 'promo_unknown';
  elsif p.stopped_at is not null or p.ends_on < private.today() then
    raise exception 'promo_ended';
  elsif p.starts_on > private.today() then
    raise exception 'promo_not_started';
  elsif not p_city = any (coalesce(p.city_ids, array[p_city])) then
    raise exception 'promo_not_here';
  elsif p_subtotal < p.min_subtotal_cents then
    raise exception 'promo_minimum';
  elsif p.max_uses <= (
    select count(*) from public.bookings b
    where b.promotion_id = p.id and b.status not in ('cancelled', 'no_match')) then
    raise exception 'promo_used_up';
  end if;
  if exists (
    select 1 from public.bookings b
    where (b.customer_id = p_user or b.contact_phone = p_phone)
      and b.promotion_id = p.id and b.status not in ('cancelled', 'no_match')) then
    raise exception 'promo_used';
  elsif p.first_booking_only and exists (
    select 1 from public.bookings b
    where (b.customer_id = p_user or b.contact_phone = p_phone)
      and b.status not in ('cancelled', 'no_match')) then
    raise exception 'promo_first_only';
  end if;
  return query select p.id, least(
    coalesce(p.amount_cents, ((p_subtotal::bigint * p.percent_bps + 5000) / 10000)::integer),
    -- Checked when the promotion is made too. This holds when the share is lowered afterwards.
    private.platform_share(p_subtotal, p_city));
end;
$$;

-- packages/core/src/pricing.ts does the same in withPromotion().
create function private.quote_with_promotion(p_quote jsonb, p_city text, p_cents integer) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  new_subtotal integer := (p_quote ->> 'subtotal')::integer - p_cents;
  new_taxes jsonb;
  tax_total integer;
begin
  select jsonb_agg(jsonb_build_object('code', t.code, 'cents',
      ((new_subtotal::bigint * t.rate + 50000) / 100000)::integer) order by t.sort),
    sum((new_subtotal::bigint * t.rate + 50000) / 100000)
  into new_taxes, tax_total
  from public.province_taxes t join public.cities c using (province) where c.id = p_city;
  return p_quote || jsonb_build_object(
    'lines', (p_quote -> 'lines')
      || jsonb_build_array(jsonb_build_object('code', 'promotion', 'cents', -p_cents)),
    'subtotal', new_subtotal, 'taxes', new_taxes, 'total', new_subtotal + tax_total);
end;
$$;

-- For the review screen, before booking.
create function public.check_promotion(p_code text, p_city text, p_subtotal integer) returns integer
language sql stable security definer set search_path = '' as $$
  select cents from private.use_promotion(p_code, (select auth.uid()), null, p_city, p_subtotal);
$$;

-- As before, and with a promotion code.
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
    promotion_id, promo_cents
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
    (s ->> 'free_cancel_hours')::integer, (s ->> 'commission')::integer,
    b.promotion_id, b.promo_cents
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

-- As before, and the cleaner is paid on the price before a promotion.
create or replace function private.prepare_booking() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.preferred_cleaner_id is not null then
    new.preferred_until := now() + interval '24 hours';
  end if;
  new.offers_until := least(coalesce(new.preferred_until, now()) + interval '2 hours', new.starts_at);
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

create or replace function public.answer_price(p_request uuid, p_approve boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r public.price_requests;
  b public.bookings;
  new_subtotal integer;
  new_taxes jsonb;
  tax_total integer;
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
    select jsonb_agg(jsonb_build_object('code', t.code, 'cents',
        ((new_subtotal::bigint * t.rate + 50000) / 100000)::integer) order by t.sort),
      sum((new_subtotal::bigint * t.rate + 50000) / 100000)
    into new_taxes, tax_total
    from public.province_taxes t join public.cities c using (province) where c.id = b.city_id;
    update public.bookings set
      quote = quote || jsonb_build_object(
        'lines', (quote -> 'lines')
          || jsonb_build_array(jsonb_build_object('code', 'adjustment', 'cents', r.extra_cents)),
        'subtotal', new_subtotal, 'taxes', new_taxes, 'total', new_subtotal + tax_total),
      total_cents = new_subtotal + tax_total,
      pay_cents = private.pay_for(new_subtotal + promo_cents, commission_bps)
    where id = b.id;
  end if;
  perform private.log(b.id, case when p_approve then 'price_approved' else 'price_declined' end);
end;
$$;

-- As before, and a promotion is for the first visit only.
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
  tax_total integer;
  next_id uuid;
begin
  select * into plan from public.repeat_plans
  where id = last.plan_id and stopped_at is null for update;
  if not found or exists (
    select 1 from public.bookings where plan_id = plan.id and visit_date > last.visit_date) then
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
    exit when next_date > last.visit_date and next_date > today;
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
  select jsonb_agg(jsonb_build_object('code', t.code, 'cents',
      ((subtotal::bigint * t.rate + 50000) / 100000)::integer) order by t.sort),
    sum((subtotal::bigint * t.rate + 50000) / 100000)
  into taxes, tax_total
  from public.province_taxes t join public.cities c using (province) where c.id = last.city_id;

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
      'total', subtotal + tax_total, 'repeat_total', null),
    subtotal + tax_total,
    last.late_cancel_fee_cents, last.late_cancel_cleaner_share_cents, last.free_cancel_hours,
    last.commission_bps, plan.id,
    case when last.cancel_reason is distinct from 'cleaner_left' then last.cleaner_id end
  ) returning id into next_id;
  insert into public.booking_access_codes (booking_id, code)
  select next_id, code from public.booking_access_codes where booking_id = last.id;
  insert into public.booking_events (booking_id, kind) values (next_id, 'repeat_booked');
end;
$$;

-- As before. Cleaners see the price their pay is worked out from.
create or replace function public.get_offers() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'booking_id', b.id, 'area_id', private.area_for_postal_code(b.postal_code),
    'city_id', b.city_id, 'offers_until', b.offers_until,
    'visit_date', b.visit_date, 'window_start', b.window_start, 'frequency', b.frequency,
    'home_type', b.home_type, 'bedrooms', b.bedrooms, 'bathrooms', b.bathrooms,
    'clean_type', b.clean_type, 'extras', b.extras, 'has_pets', b.has_pets,
    'customer_has_supplies', b.customer_has_supplies,
    'minutes', b.quote -> 'minutes', 'subtotal_cents', (b.quote ->> 'subtotal')::integer + b.promo_cents,
    'commission_bps', b.commission_bps, 'pay_cents', b.pay_cents
  ) order by b.starts_at), '[]')
  from public.offers o join public.bookings b on b.id = o.booking_id
  where o.cleaner_id = (select auth.uid()) and o.status = 'open'
    and b.status = 'requested' and b.offers_until > now()
    and private.is_approved_cleaner();
$$;

create or replace function public.get_jobs() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', b.id, 'reference', b.reference, 'status', b.status, 'cancel_reason', b.cancel_reason,
    'area_id', private.area_for_postal_code(b.postal_code), 'city_id', b.city_id,
    'visit_date', b.visit_date, 'window_start', b.window_start, 'starts_at', b.starts_at,
    'frequency', b.frequency,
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
      when b.visit_date = (now() at time zone 'America/Toronto')::date
        and b.status in ('accepted', 'on_the_way', 'arrived', 'in_progress')
      then (select code from public.booking_access_codes a where a.booking_id = b.id) end,
    'tasks', b.tasks, 'tasks_done', b.tasks_done, 'arrived_at', b.arrived_at,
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

-- ------------------------------------------------- who wants our offers

create table private.offer_choices (
  user_id uuid primary key references auth.users (id) on delete cascade,
  -- In the unsubscribe link, which works without signing in.
  token text not null unique default substr(replace(gen_random_uuid()::text, '-', ''), 1, 20),
  email_ok boolean not null,
  sms_ok boolean not null,
  phone text check (phone ~ '^\+1[2-9][0-9]{9}$'),
  city_id text not null references public.cities (id),
  language text not null check (language in ('en', 'fr')),
  check (not sms_ok or phone is not null)
);

-- The law asks the sender to prove each consent, also after the account is gone.
create table private.offer_choice_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  user_id uuid not null,
  channel text not null check (channel in ('email', 'sms')),
  address text not null,
  agreed boolean not null,
  -- 'booking', 'offers_page', 'link', 'stop_reply' or 'account_deleted'
  place text not null,
  language text not null
);
create index on private.offer_choice_log (user_id, at);

create function private.log_offer_choice() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  place text := case when tg_op = 'DELETE' then 'account_deleted'
    else coalesce(nullif(current_setting('app.offer_place', true), ''), 'offers_page') end;
  was private.offer_choices;
  now_is private.offer_choices;
  email text;
begin
  if tg_op <> 'INSERT' then was := old; end if;
  if tg_op <> 'DELETE' then now_is := new; end if;
  select u.email into email from auth.users u where u.id = coalesce(now_is.user_id, was.user_id);
  if coalesce(now_is.email_ok, false) <> coalesce(was.email_ok, false) then
    insert into private.offer_choice_log (user_id, channel, address, agreed, place, language)
    values (coalesce(now_is.user_id, was.user_id), 'email', coalesce(email, 'deleted'),
      coalesce(now_is.email_ok, false), place, coalesce(now_is.language, was.language));
  end if;
  if coalesce(now_is.sms_ok, false) <> coalesce(was.sms_ok, false)
    or (now_is.sms_ok and now_is.phone <> was.phone) then
    insert into private.offer_choice_log (user_id, channel, address, agreed, place, language)
    values (coalesce(now_is.user_id, was.user_id), 'sms', coalesce(now_is.phone, was.phone),
      coalesce(now_is.sms_ok, false), place, coalesce(now_is.language, was.language));
  end if;
  return null;
end;
$$;
create trigger log_offer_choice after insert or update or delete on private.offer_choices
  for each row execute function private.log_offer_choice();

create function public.get_offer_choices() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('email', email_ok, 'sms', sms_ok, 'phone', phone)
  from private.offer_choices where user_id = (select auth.uid());
$$;

create function public.save_offer_choices(
  p_email boolean, p_sms boolean, p_phone text, p_city text, p_language text, p_place text
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  perform set_config('app.offer_place',
    case when p_place = 'booking' then 'booking' else 'offers_page' end, true);
  insert into private.offer_choices (user_id, email_ok, sms_ok, phone, city_id, language)
  values ((select auth.uid()), p_email, p_sms, p_phone, p_city, p_language)
  on conflict (user_id) do update set email_ok = excluded.email_ok, sms_ok = excluded.sms_ok,
    phone = coalesce(excluded.phone, offer_choices.phone), city_id = excluded.city_id,
    language = excluded.language;
end;
$$;

-- From the link in every offer. Ends emails and texts together, and works for as long as the
-- account exists. False means the link is unknown.
create function public.stop_offers(p_token text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform set_config('app.offer_place', 'link', true);
  update private.offer_choices set email_ok = false, sms_ok = false where token = p_token;
  return found;
end;
$$;

create or replace function public.set_language(p_language text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  update public.cleaners set language = p_language where user_id = uid and language <> p_language;
  -- Repeat visits copy the language of the visit before.
  update public.bookings set language = p_language where customer_id = uid and language <> p_language;
  update private.offer_choices set language = p_language where user_id = uid;
end;
$$;

create function private.forget_old_offer_choices() returns void
language sql security definer set search_path = '' as $$
  delete from private.offer_choice_log l
  where not exists (select 1 from auth.users where id = l.user_id)
    and not exists (
      select 1 from private.offer_choice_log n
      where n.user_id = l.user_id and n.at > now() - interval '3 years');
$$;
select cron.schedule('forget-old-offer-choices', '20 7 * * *',
  'select private.forget_old_offer_choices()');

-- ------------------------------------------------------- sending offers

create table private.offer_settings (
  only_row boolean primary key default true check (only_row),
  mailing_address text check (length(mailing_address) between 10 and 200),
  -- Set by scripts/online.mjs once the text-message account is connected.
  sms_ready boolean not null default false
);
insert into private.offer_settings default values;

create table private.promotion_sends (
  id uuid primary key default gen_random_uuid(),
  promotion_id uuid not null references private.promotions (id),
  channel text not null check (channel in ('email', 'sms')),
  note_en text check (length(note_en) <= 300),
  note_fr text check (length(note_fr) <= 300),
  -- Only to the admin who asked for it.
  is_test boolean not null,
  created_at timestamptz not null default now(),
  created_by uuid not null,
  check ((note_en is null) = (note_fr is null))
);
-- Nobody gets the same offer twice the same way.
create unique index on private.promotion_sends (promotion_id, channel) where not is_test;

-- Apart from the outbox, so that a large sending never delays news about a booking.
create table private.promotion_messages (
  id uuid primary key default gen_random_uuid(),
  send_id uuid not null references private.promotion_sends (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  attempts smallint not null default 0,
  next_try_at timestamptz not null default now(),
  sent_at timestamptz,
  skipped_at timestamptz,
  last_error text
);
create index on private.promotion_messages (next_try_at) where sent_at is null and skipped_at is null;
create index on private.promotion_messages (send_id);

-- People who agreed, in the right city, and who can still use the code.
create function private.offer_audience(p private.promotions, p_channel text) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select c.user_id from private.offer_choices c
  where case p_channel when 'email' then c.email_ok else c.sms_ok end
    and c.city_id = any (coalesce(p.city_ids, array[c.city_id]))
    and not exists (select 1 from private.blocked_customers b where b.user_id = c.user_id)
    and not exists (
      select 1 from public.bookings b
      where b.customer_id = c.user_id and b.status not in ('cancelled', 'no_match')
        and (p.first_booking_only or b.promotion_id = p.id));
$$;

create function private.is_live(p private.promotions) returns boolean
language sql stable set search_path = '' as $$
  select p.stopped_at is null and private.today() between p.starts_on and p.ends_on;
$$;

create function public.get_promotions() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'mailing_address', (select mailing_address from private.offer_settings),
    'sms_ready', (select sms_ready from private.offer_settings),
    'email_people', (select count(*) from private.offer_choices where email_ok),
    'sms_people', (select count(*) from private.offer_choices where sms_ok),
    'promotions', (
      select coalesce(jsonb_agg(
        to_jsonb(p) - 'created_by' || jsonb_build_object(
          'uses', used.uses, 'given_cents', used.given,
          'email_audience', (select count(*) from private.offer_audience(p, 'email')),
          'sms_audience', (select count(*) from private.offer_audience(p, 'sms')),
          'sends', (
            select coalesce(jsonb_agg(jsonb_build_object(
              'channel', s.channel, 'created_at', s.created_at, 'people', m.people,
              'sent', m.sent, 'failed', m.failed) order by s.created_at), '[]')
            from private.promotion_sends s
            cross join lateral (
              select count(*) as people, count(sent_at) as sent,
                count(*) filter (where sent_at is null and (attempts >= 6 or skipped_at is not null))
                  as failed
              from private.promotion_messages where send_id = s.id) m
            where s.promotion_id = p.id and not s.is_test)
        ) order by p.created_at desc), '[]')
      from private.promotions p
      cross join lateral (
        select count(*) as uses, coalesce(sum(promo_cents), 0) as given from public.bookings
        where promotion_id = p.id and status not in ('cancelled', 'no_match')) used));
end;
$$;

create function public.create_promotion(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  n private.promotions;
  c record;
begin
  if not private.can_edit_prices() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  n.code := private.clean_code(p ->> 'code');
  n.percent_bps := (p ->> 'percent_bps')::integer;
  n.amount_cents := (p ->> 'amount_cents')::integer;
  n.min_subtotal_cents := coalesce((p ->> 'min_subtotal_cents')::integer, 0);
  if jsonb_typeof(p -> 'city_ids') = 'array' then
    n.city_ids := array(select jsonb_array_elements_text(p -> 'city_ids'));
  end if;
  if (p ->> 'ends_on')::date < private.today() then
    raise exception 'promo_ended';
  end if;
  if exists (select 1 from private.promotions where code = n.code) then
    raise exception 'code_taken';
  end if;
  -- Even on the smallest clean the code works for, the share must cover the discount.
  for c in
    select s.city_id, greatest(s.value, n.min_subtotal_cents) as smallest from public.settings s
    where s.category_id = 'home_cleaning' and s.key = 'base_1'
      and s.city_id = any (coalesce(n.city_ids, array[s.city_id]))
  loop
    if coalesce(n.amount_cents, ((c.smallest::bigint * n.percent_bps + 5000) / 10000)::integer)
      > private.platform_share(c.smallest, c.city_id) then
      raise exception 'discount_above_share';
    end if;
  end loop;
  insert into private.promotions (code, percent_bps, amount_cents, min_subtotal_cents, city_ids,
    starts_on, ends_on, max_uses, first_booking_only, created_by)
  values (n.code, n.percent_bps, n.amount_cents, n.min_subtotal_cents, n.city_ids,
    (p ->> 'starts_on')::date, (p ->> 'ends_on')::date, (p ->> 'max_uses')::integer,
    (p ->> 'first_booking_only')::boolean, (select auth.uid()))
  returning id into n.id;
  insert into public.change_history (changed_by, category_id, item, new_value)
  values ((select auth.uid()), 'home_cleaning', 'promotion', n.code);
  return n.id;
end;
$$;

-- Bookings already made keep their discount.
create function public.stop_promotion(p_promotion uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  stopped text;
begin
  if not private.can_edit_prices() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  update private.promotions set stopped_at = now()
  where id = p_promotion and stopped_at is null returning code into stopped;
  if not found then
    raise exception 'job_changed';
  end if;
  insert into public.change_history (changed_by, category_id, item, old_value, new_value)
  values ((select auth.uid()), 'home_cleaning', 'promotion', stopped, 'stopped');
end;
$$;

create function public.save_mailing_address(p_address text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  update private.offer_settings set mailing_address = trim(p_address) where only_row;
end;
$$;

-- A text message has no room for the address, so it links to a page that shows it.
create function public.get_mailing_address() returns text
language sql stable security definer set search_path = '' as $$
  select mailing_address from private.offer_settings;
$$;

-- Gives back how many people it goes to. A test goes only to the owner who asks for it.
create function public.send_promotion(
  p_promotion uuid, p_channel text, p_note_en text, p_note_fr text, p_test boolean
) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  p private.promotions;
  settings private.offer_settings;
  send uuid;
  people integer;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select * into p from private.promotions where id = p_promotion for update;
  if not found or not private.is_live(p) then
    raise exception 'promo_ended';
  end if;
  select * into settings from private.offer_settings;
  if settings.mailing_address is null then
    raise exception 'address_needed';
  end if;
  if p_channel = 'sms' and not settings.sms_ready then
    raise exception 'sms_not_ready';
  end if;
  if (nullif(trim(p_note_en), '') is null) <> (nullif(trim(p_note_fr), '') is null) then
    raise exception 'note_needs_both';
  end if;
  if not p_test and exists (
    select 1 from private.promotion_sends
    where promotion_id = p.id and channel = p_channel and not is_test) then
    raise exception 'already_sent';
  end if;

  insert into private.promotion_sends (promotion_id, channel, note_en, note_fr, is_test, created_by)
  values (p.id, p_channel, nullif(trim(p_note_en), ''), nullif(trim(p_note_fr), ''), p_test, uid)
  returning id into send;
  if p_test then
    if p_channel = 'sms' and not exists (
      select 1 from private.offer_choices where user_id = uid and phone is not null) then
      raise exception 'phone_needed';
    end if;
    insert into private.promotion_messages (send_id, user_id) values (send, uid);
    return 1;
  end if;
  insert into private.promotion_messages (send_id, user_id)
  select send, a from private.offer_audience(p, p_channel) a;
  get diagnostics people = row_count;
  if people = 0 then
    raise exception 'nobody_to_send';
  end if;
  return people;
end;
$$;

-- Offers by text wait for the daytime.
create function private.may_text(p_at timestamptz) returns boolean
language sql immutable set search_path = '' as $$
  select extract(hour from p_at at time zone 'America/Toronto') between 9 and 19;
$$;

-- For the send-promotions function only. Up to 20 at a time, tried again up to 6 times.
create function public.take_promotion_messages() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_messages jsonb;
begin
  -- Somebody may have said stop, or the code may have ended, since the sending began.
  update private.promotion_messages m set skipped_at = now()
  from private.promotion_sends s join private.promotions p on p.id = s.promotion_id
  where s.id = m.send_id and m.sent_at is null and m.skipped_at is null and (
    not private.is_live(p)
    or (not s.is_test and not exists (
      select 1 from private.offer_choices c
      where c.user_id = m.user_id
        and case s.channel when 'email' then c.email_ok else c.sms_ok end)));

  with taken as (
    update private.promotion_messages set attempts = attempts + 1,
      next_try_at = now() + interval '2 minutes' * power(4, attempts)
    where id in (
      select m.id from private.promotion_messages m
      join private.promotion_sends s on s.id = m.send_id
      where m.sent_at is null and m.skipped_at is null and m.attempts < 6
        and m.next_try_at <= now()
        and (s.channel = 'email' or s.is_test or private.may_text(now()))
      order by m.next_try_at limit 20 for update of m skip locked)
    returning *)
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', t.id, 'channel', s.channel, 'email', u.email, 'phone', c.phone, 'token', c.token,
    'city_id', coalesce(c.city_id, p.city_ids[1], 'toronto'),
    'language', coalesce(c.language, 'en'),
    'note', case when coalesce(c.language, 'en') = 'fr' then s.note_fr else s.note_en end,
    'mailing_address', (select mailing_address from private.offer_settings),
    'promotion', jsonb_build_object('code', p.code, 'percent_bps', p.percent_bps,
      'amount_cents', p.amount_cents, 'min_subtotal_cents', p.min_subtotal_cents,
      'ends_on', p.ends_on, 'first_booking_only', p.first_booking_only)
  )), '[]') into v_messages
  from taken t
  join private.promotion_sends s on s.id = t.send_id
  join private.promotions p on p.id = s.promotion_id
  join auth.users u on u.id = t.user_id
  left join private.offer_choices c on c.user_id = t.user_id;
  return v_messages;
end;
$$;

-- p_opted_out: the person answered STOP to an earlier text.
create function public.report_promotion_message(p_id uuid, p_error text, p_opted_out boolean)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  m private.promotion_messages;
begin
  update private.promotion_messages set last_error = p_error,
    sent_at = case when p_error is null then now() end,
    skipped_at = case when p_opted_out then now() end
  where id = p_id returning * into m;
  if p_opted_out then
    perform set_config('app.offer_place', 'stop_reply', true);
    update private.offer_choices set sms_ok = false where user_id = m.user_id;
  end if;
end;
$$;

create function private.send_promotion_messages() returns void
language plpgsql security definer set search_path = '' as $$
declare
  url text;
  key text;
begin
  if not exists (
    select 1 from private.promotion_messages m join private.promotion_sends s on s.id = m.send_id
    where m.sent_at is null and m.skipped_at is null and m.attempts < 6 and m.next_try_at <= now()
      and (s.channel = 'email' or s.is_test or private.may_text(now()))) then
    return;
  end if;
  -- Beside send-messages, whose address is already known.
  select replace(decrypted_secret, '/send-messages', '/send-promotions') into url
  from vault.decrypted_secrets where name = 'send_messages_url';
  select decrypted_secret into key from vault.decrypted_secrets where name = 'send_messages_key';
  if url is not null and key is not null then
    perform net.http_post(url := url, body := '{}'::jsonb, timeout_milliseconds := 60000,
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-send-key', key));
  end if;
end;
$$;
select cron.schedule('send-promotions', '10 seconds', 'select private.send_promotion_messages()');

-- ---------------------------------------------------------------- access

revoke all on private.promotions, private.offer_choices, private.offer_choice_log,
  private.offer_settings, private.promotion_sends, private.promotion_messages
from public, anon, authenticated;

do $$
declare
  f text;
begin
  foreach f in array array['get_offer_choices()',
    'save_offer_choices(boolean, boolean, text, text, text, text)', 'get_promotions()',
    'create_promotion(jsonb)', 'stop_promotion(uuid)', 'save_mailing_address(text)',
    'send_promotion(uuid, text, text, text, boolean)'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  foreach f in array array['take_promotion_messages()',
    'report_promotion_message(uuid, text, boolean)'] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end;
$$;
revoke execute on function
  private.use_promotion(text, uuid, text, text, integer),
  private.quote_with_promotion(jsonb, text, integer),
  private.platform_share(integer, text), private.log_offer_choice(),
  private.forget_old_offer_choices(), private.offer_audience(private.promotions, text),
  private.send_promotion_messages()
from public, anon, authenticated;
