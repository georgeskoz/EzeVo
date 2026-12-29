-- Decided by the owner: the next visit is booked when the customer asks for it, or by itself for a
-- customer who turned that on in their profile.

create table private.auto_repeats (
  user_id uuid primary key references auth.users (id) on delete cascade,
  turned_on_at timestamptz not null default now()
);
alter table private.auto_repeats enable row level security;

create function private.books_repeats(p_customer uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.auto_repeats where user_id = p_customer);
$$;

-- The day and price of the visit after the last one of a plan. Null while there is none to book.
create function private.next_visit(last public.bookings, plan public.repeat_plans) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'America/Toronto')::date;
  step interval;
  n integer := 1;
  next_date date;
  lines jsonb;
  subtotal integer;
  discount integer;
  taxes jsonb;
  tax_total integer;
begin
  if plan.stopped_at is not null or last.status not in ('no_match', 'finished', 'cancelled')
    or exists (
      select 1 from public.bookings where plan_id = plan.id and plan_date > last.plan_date) then
    return null;
  end if;
  -- Paused cities take no new visits. The plan goes on when the city opens again.
  if not exists (
    select 1 from public.category_cities
    where category_id = 'home_cleaning' and city_id = last.city_id and status in ('pilot', 'active')) then
    return null;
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

  return jsonb_build_object('visit_date', next_date, 'window_start', last.window_start,
    'total_cents', subtotal + tax_total,
    'quote', last.quote || jsonb_build_object('lines', lines, 'subtotal', subtotal, 'taxes', taxes,
      'total', subtotal + tax_total, 'repeat_total', null));
end;
$$;

-- As before, with the day and price worked out above.
drop function private.book_next_visit(public.bookings);
create function private.book_next_visit(last public.bookings) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  plan public.repeat_plans;
  visit jsonb;
  next_date date;
  next_id uuid;
begin
  select * into plan from public.repeat_plans where id = last.plan_id for update;
  visit := private.next_visit(last, plan);
  if visit is null then
    return null;
  end if;
  next_date := (visit ->> 'visit_date')::date;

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
    visit -> 'quote', (visit ->> 'total_cents')::integer,
    last.late_cancel_fee_cents, last.late_cancel_cleaner_share_cents, last.free_cancel_hours,
    last.commission_bps, plan.id,
    case when last.cancel_reason is distinct from 'cleaner_left' then last.cleaner_id end
  ) returning id into next_id;
  insert into public.booking_access_codes (booking_id, code)
  select next_id, code from public.booking_access_codes where booking_id = last.id;
  insert into public.booking_events (booking_id, kind) values (next_id, 'repeat_booked');
  return next_id;
end;
$$;

create or replace function private.continue_plan() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if private.books_repeats(new.customer_id) then
    perform private.book_next_visit(new);
  end if;
  return null;
end;
$$;

-- The latest visit of each plan that goes on.
create function private.last_visits(p_customer uuid default null) returns setof public.bookings
language sql stable security definer set search_path = '' as $$
  select distinct on (x.plan_id) x.* from public.bookings x
  join public.repeat_plans p on p.id = x.plan_id and p.stopped_at is null
  where p_customer is null or p.customer_id = p_customer
  order by x.plan_id, x.plan_date desc;
$$;

-- Asks once about each next visit, the day after the last one.
create function private.ask_about_repeats() returns void
language plpgsql security definer set search_path = '' as $$
declare
  b public.bookings;
  visit jsonb;
begin
  for b in
    select x.* from private.last_visits() x
    where x.visit_date < (now() at time zone 'America/Toronto')::date
      and x.status in ('no_match', 'finished', 'cancelled')
      and not private.books_repeats(x.customer_id)
      and not exists (
        select 1 from public.booking_events e where e.booking_id = x.id and e.kind = 'repeat_asked')
  loop
    select private.next_visit(b, p) into visit from public.repeat_plans p where p.id = b.plan_id;
    continue when visit is null;
    insert into public.booking_events (booking_id, kind) values (b.id, 'repeat_asked');
    perform private.queue_message(b.customer_id, 'customer', 'repeat_asked', b.id, visit - 'quote');
  end loop;
end;
$$;

-- As before, but the next visit is booked only for customers who want that, and others are asked.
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
    select x.* from private.last_visits() x
    where x.visit_date < (now() at time zone 'America/Toronto')::date
      and private.books_repeats(x.customer_id)
  loop
    perform private.book_next_visit(b);
  end loop;
  -- Nobody is asked at night.
  if extract(hour from now() at time zone 'America/Toronto') between 10 and 19 then
    perform private.ask_about_repeats();
  end if;
end;
$$;

-- What the customer can say yes to, soonest first.
create function public.get_repeats() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'automatic', private.books_repeats((select auth.uid())),
    'next', coalesce((
      select jsonb_agg((v.visit - 'quote') || jsonb_build_object('plan_id', v.plan_id,
        'booking_id', v.id) order by v.visit ->> 'visit_date')
      from (
        select x.id, x.plan_id, private.next_visit(x, p) as visit
        from private.last_visits((select auth.uid())) x
        join public.repeat_plans p on p.id = x.plan_id
      ) v where v.visit is not null), '[]'))
  where (select auth.uid()) is not null;
$$;

-- The day is the one the customer saw, so nobody books another by accident.
create function public.request_next_visit(p_plan uuid, p_date date) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  plan public.repeat_plans;
  b public.bookings;
begin
  select * into plan from public.repeat_plans
  where id = p_plan and customer_id = (select auth.uid()) for update;
  select * into b from public.bookings where plan_id = plan.id order by plan_date desc limit 1;
  if b.id is null or (private.next_visit(b, plan) ->> 'visit_date')::date is distinct from p_date then
    raise exception 'job_changed';
  end if;
  return private.book_next_visit(b);
end;
$$;

-- Turned on, it also books the next visits that wait for an answer.
create function public.set_auto_repeat(p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  b public.bookings;
begin
  if uid is null then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if not p_on then
    delete from private.auto_repeats where user_id = uid;
    return;
  end if;
  insert into private.auto_repeats (user_id) values (uid) on conflict do nothing;
  for b in select * from private.last_visits(uid) loop
    perform private.book_next_visit(b);
  end loop;
end;
$$;

revoke execute on function private.books_repeats(uuid),
  private.next_visit(public.bookings, public.repeat_plans), private.book_next_visit(public.bookings),
  private.last_visits(uuid), private.ask_about_repeats() from public, anon, authenticated;
revoke execute on function public.get_repeats(), public.request_next_visit(uuid, date),
  public.set_auto_repeat(boolean) from public, anon;
grant execute on function public.get_repeats(), public.request_next_visit(uuid, date),
  public.set_auto_repeat(boolean) to authenticated;
