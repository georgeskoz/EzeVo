-- Weekly, every-2-weeks and monthly cleans. When one visit ends, the next is booked at the repeat
-- price agreed at the start, and the same cleaner is asked first.

create table public.repeat_plans (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references auth.users (id),
  frequency text not null check (frequency in ('weekly', 'biweekly', 'monthly')),
  first_date date not null,
  stopped_at timestamptz
);
alter table public.repeat_plans enable row level security;
revoke all on public.repeat_plans from anon, authenticated;
grant select on public.repeat_plans to authenticated;
create policy "customers read their plans" on public.repeat_plans for select to authenticated
  using (customer_id = (select auth.uid()) or (select private.is_admin()));

alter table public.bookings
  add column plan_id uuid references public.repeat_plans (id),
  -- Asked first, alone, until this time.
  add column preferred_cleaner_id uuid references public.cleaners (user_id),
  add column preferred_until timestamptz;
create index on public.bookings (plan_id, visit_date);
grant select (plan_id) on public.bookings to authenticated;

create or replace function private.prepare_booking() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.preferred_cleaner_id is not null then
    new.preferred_until := now() + interval '24 hours';
  end if;
  new.offers_until := least(coalesce(new.preferred_until, now()) + interval '2 hours', new.starts_at);
  new.tasks := private.tasks_for(new.clean_type, new.extras);
  new.pay_cents := private.pay_for((new.quote ->> 'subtotal')::integer, new.commission_bps);
  if new.frequency <> 'once' and new.plan_id is null then
    insert into public.repeat_plans (customer_id, frequency, first_date)
    values (new.customer_id, new.frequency, new.visit_date) returning id into new.plan_id;
  end if;
  return new;
end;
$$;

-- As before, and only the preferred cleaner while preferred_until lasts.
create or replace function private.send_offers(b public.bookings) returns void
language sql security definer set search_path = '' as $$
  insert into public.offers (booking_id, cleaner_id)
  select b.id, c.user_id
  from public.cleaners c
  left join public.offers o on o.booking_id = b.id and o.cleaner_id = c.user_id
  where c.status = 'approved'
    and c.user_id <> b.customer_id
    and (coalesce(b.preferred_until, '-infinity') <= now() or c.user_id = b.preferred_cleaner_id)
    and private.area_for_postal_code(b.postal_code) = any (c.areas)
    and (extract(dow from b.visit_date)::integer * 100 + b.window_start) = any (c.slots)
    and (c.has_supplies or b.customer_has_supplies)
    and (o.status is null or o.status = 'closed')
    and exists (
      select 1 from public.cleaner_documents d
      where d.cleaner_id = c.user_id and d.kind = 'insurance' and d.status = 'approved'
        and d.expires_on >= b.visit_date)
    and private.is_free(c.user_id, b)
  order by private.recent_cancellations(c.user_id) >= 2,
    (select count(*) from public.bookings j
     where j.cleaner_id = c.user_id and j.starts_at > now() - interval '30 days'),
    random()
  limit greatest(0, 5 - (
    select count(*) from public.offers where booking_id = b.id and status = 'open'))
  on conflict (booking_id, cleaner_id)
    do update set status = 'open', offered_at = now(), answered_at = null;
$$;

create function private.book_next_visit(last public.bookings) returns void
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
  where l ->> 'code' not in ('adjustment', 'repeat_discount');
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

create function private.continue_plan() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.book_next_visit(new);
  return null;
end;
$$;
create trigger continue_plan after update of status on public.bookings
  for each row when (new.plan_id is not null and new.status in ('finished', 'cancelled')
    and old.status <> new.status)
  execute function private.continue_plan();

-- As before. Also: when the preferred cleaner cannot or does not take a visit, everyone else is
-- asked, and a plan goes on after a visit nobody could take.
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
    order by x.plan_id, x.visit_date desc
  loop
    if b.status in ('no_match', 'finished', 'cancelled')
      and b.visit_date < (now() at time zone 'America/Toronto')::date then
      perform private.book_next_visit(b);
    end if;
  end loop;
end;
$$;

-- No more visits after the one already booked, which the customer keeps or cancels separately.
create function public.stop_repeating(p_plan uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.repeat_plans set stopped_at = now()
  where id = p_plan and customer_id = (select auth.uid()) and stopped_at is null;
  if not found then
    raise exception 'job_changed';
  end if;
end;
$$;
revoke execute on function public.stop_repeating(uuid) from public, anon;
grant execute on function public.stop_repeating(uuid) to authenticated;
revoke execute on function private.book_next_visit(public.bookings), private.send_offers(public.bookings),
  private.check_requests() from public, anon, authenticated;
