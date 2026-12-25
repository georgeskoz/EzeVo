-- Friendlier apps: ask for the same cleaner again, move a visit, and days off for cleaners.

alter table public.bookings
  -- The day this visit had in its plan. Moving one visit leaves the days of the others alone.
  add column plan_date date;
update public.bookings set plan_date = visit_date;
alter table public.bookings alter column plan_date set not null;
grant select (preferred_until) on public.bookings to authenticated;

-- As before, and remembers the planned day. Whoever books may ask the same cleaner for less long.
create or replace function private.prepare_booking() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.plan_date := new.visit_date;
  if new.preferred_cleaner_id is not null then
    new.preferred_until := coalesce(new.preferred_until, now() + interval '24 hours');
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

-- As before, counted from the planned day of the last visit instead of the day it took place.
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

-- As before, with the last visit found by its planned day.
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
        offers_until = least(now() + interval '2 hours', starts_at)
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

-- As before, but only a later visit of a plan goes ahead without a card. Asking for the same
-- cleaner again must not be a way around it.
create or replace function private.require_card() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select mode from public.payment_mode) = 'off' then
    return new;
  end if;
  new.payment_required := private.has_card(new.customer_id);
  -- A later visit of a plan started before payments were on goes ahead without one.
  if not new.payment_required and not exists (
    select 1 from public.bookings where plan_id = new.plan_id) then
    raise exception 'card_needed';
  end if;
  return new;
end;
$$;

-- ------------------------------------------------------------ the same cleaner again

-- As before. `cleaner_id`, if given, is someone who has already cleaned for this customer: they are
-- asked alone for 12 hours, then everyone is.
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

  -- Someone who can no longer come is passed over, and everyone is asked as usual.
  select c.user_id into same_cleaner from public.cleaners c
  where c.user_id = (p ->> 'cleaner_id')::uuid and c.status = 'approved' and exists (
    select 1 from public.bookings x
    where x.customer_id = uid and x.cleaner_id = c.user_id and x.status = 'finished');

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
    promotion_id, promo_cents, preferred_cleaner_id, preferred_until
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
    b.promotion_id, b.promo_cents, same_cleaner,
    case when same_cleaner is not null then now() + interval '12 hours' end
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

-- Who has finished a visit for this customer and still works with us, the latest first.
create function public.get_my_cleaners() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', c.user_id, 'name', c.display_name, 'visits', v.visits, 'last_visit', v.last_visit,
    'rating', private.rating_of('customer', c.user_id),
    'photo_path', (
      select d.path from public.cleaner_documents d
      where d.cleaner_id = c.user_id and d.kind = 'profile_photo' and d.status = 'approved'
      order by d.uploaded_at desc limit 1)
  ) order by v.last_visit desc, c.user_id), '[]')
  from (
    select cleaner_id, count(*) as visits, max(visit_date) as last_visit from public.bookings
    where customer_id = (select auth.uid()) and status = 'finished' group by cleaner_id) v
  join public.cleaners c on c.user_id = v.cleaner_id and c.status = 'approved';
$$;

-- ----------------------------------------------------------------- moving a visit

-- Another day or hour at the same price, while cancelling is still free. Whoever had accepted is
-- asked first, alone, for 12 hours: they agreed to the old time, not to the new one.
create function public.move_booking(p_booking uuid, p_date date, p_window integer) returns void
language plpgsql security definer set search_path = '' as $$
declare
  b public.bookings;
  today date := (now() at time zone 'America/Toronto')::date;
  new_start timestamptz := (p_date + make_time(p_window, 0, 0)) at time zone 'America/Toronto';
  first_asked uuid;
  alone_until timestamptz;
begin
  select * into b from public.bookings
  where id = p_booking and customer_id = (select auth.uid()) and status in ('requested', 'accepted')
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

  first_asked := coalesce(b.cleaner_id, case when b.preferred_until > now() then b.preferred_cleaner_id end);
  alone_until := case when first_asked is not null then now() + interval '12 hours' end;
  delete from public.offers where booking_id = b.id;
  update public.bookings set status = 'requested', cleaner_id = null, accepted_at = null,
    visit_date = p_date, window_start = p_window, starts_at = new_start,
    preferred_cleaner_id = first_asked, preferred_until = alone_until,
    offers_until = least(coalesce(alone_until, now()) + interval '2 hours', new_start)
  where id = b.id returning * into b;
  perform private.log(b.id, 'moved');
end;
$$;

-- As before, with news of a moved visit.
create or replace function private.queue_booking_message() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  b public.bookings;
begin
  select * into b from public.bookings where id = new.booking_id;
  if new.kind in ('requested', 'repeat_booked', 'accepted', 'no_match', 'on_the_way', 'arrived', 'in_progress',
    'finished', 'cleaner_cancelled', 'cleaner_paused', 'no_access', 'cleaner_left', 'cancelled',
    'payment_failed', 'price_requested', 'moved') then
    perform private.queue_message(b.customer_id, 'customer',
      case new.kind when 'cleaner_paused' then 'cleaner_cancelled' else new.kind end, b.id,
      case when new.kind = 'price_requested' then (
        select jsonb_build_object('extra_cents', r.extra_cents, 'reason', r.reason)
        from public.price_requests r where r.booking_id = b.id order by r.created_at desc limit 1)
      when new.kind in ('requested', 'moved') and b.preferred_until > now() then
        jsonb_build_object('same_cleaner_first', true)
      else '{}' end);
  end if;
  if new.kind in ('cancelled', 'payment_failed', 'price_approved', 'price_declined', 'confirmed') then
    perform private.queue_message(b.cleaner_id, 'cleaner', 'job_' || new.kind, b.id);
  end if;
  return null;
end;
$$;

-- The cleaner who loses the old time is told, whether or not the new one suits them.
create function private.tell_moved_cleaner() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.queue_message(old.cleaner_id, 'cleaner', 'job_moved', new.id,
    jsonb_build_object('date', old.visit_date));
  return null;
end;
$$;
create trigger tell_moved_cleaner after update on public.bookings
  for each row when (old.status = 'accepted' and new.status = 'requested'
    and old.starts_at <> new.starts_at)
  execute function private.tell_moved_cleaner();

-- ------------------------------------------------------------------------ days off

create table public.cleaner_days_off (
  cleaner_id uuid not null references public.cleaners (user_id) on delete cascade,
  day date not null,
  primary key (cleaner_id, day)
);
alter table public.cleaner_days_off enable row level security;
revoke all on public.cleaner_days_off from anon, authenticated;
grant select on public.cleaner_days_off to authenticated;
create policy "cleaners read their days off" on public.cleaner_days_off for select to authenticated
  using (cleaner_id = (select auth.uid()));

-- As before, and nobody is asked for a day they took off.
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
    and (extract(dow from b.visit_date)::integer * 100 + b.window_start) = any (c.slots)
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
  limit greatest(0, 5 - (
    select count(*) from public.offers where booking_id = b.id and status = 'open'))
  on conflict (booking_id, cleaner_id)
    do update set status = 'open', offered_at = now(), answered_at = null;
$$;

-- Jobs already accepted that day stay: the cleaner gives those back one by one.
create function public.set_day_off(p_day date, p_off boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  today date := (now() at time zone 'America/Toronto')::date;
begin
  perform private.require_cleaner('draft', 'submitted', 'approved', 'paused');
  if p_day not between today and today + 90 then
    raise exception 'date_not_available';
  end if;
  delete from public.cleaner_days_off
  where cleaner_id = uid and (day < today or (day = p_day and not p_off));
  if p_off then
    insert into public.cleaner_days_off (cleaner_id, day) values (uid, p_day) on conflict do nothing;
    -- 'closed' and not 'declined': the offer comes back if the day opens again in time.
    update public.offers o set status = 'closed'
    from public.bookings b
    where b.id = o.booking_id and o.cleaner_id = uid and o.status = 'open' and b.visit_date = p_day;
  end if;
end;
$$;

-- Deleting an account keeps the row of someone who worked with us, but not their plans.
create function private.forget_days_off() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.cleaner_days_off where cleaner_id = new.user_id;
  return null;
end;
$$;
create trigger forget_days_off after update of status on public.cleaners
  for each row when (new.status = 'closed') execute function private.forget_days_off();

-- ---------------------------------------------------------------------- milestones

-- Over the whole time with us. get_jobs() goes back 60 days only.
create function public.get_my_milestones() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'jobs', (select count(*) from public.bookings
      where cleaner_id = (select auth.uid()) and status = 'finished'),
    'returning_customers', (select count(*) from (
      select 1 from public.bookings
      where cleaner_id = (select auth.uid()) and status = 'finished'
      group by customer_id having count(*) > 1) x),
    -- Only reviews the cleaner may already read.
    'five_stars', (select count(*) from public.reviews r
      where r.cleaner_id = (select auth.uid()) and r.author = 'customer' and r.rating = 5
        and private.is_shown(r)));
$$;

-- -------------------------------------------------------------------------- access

revoke execute on function public.get_my_cleaners(), public.move_booking(uuid, date, integer),
  public.set_day_off(date, boolean), public.get_my_milestones() from public, anon;
grant execute on function public.get_my_cleaners(), public.move_booking(uuid, date, integer),
  public.set_day_off(date, boolean), public.get_my_milestones() to authenticated;
revoke execute on function private.tell_moved_cleaner(), private.forget_days_off()
  from public, anon, authenticated;
