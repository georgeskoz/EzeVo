-- ------------------------------------------------------------- what matters most

-- Up to three of the visit's tasks that the customer cares about most, chosen after booking.
-- late_minutes is what the cleaner last announced for this visit.
alter table public.bookings
  add column focus text[] not null default '{}' check (cardinality(focus) <= 3 and focus <@ tasks),
  add column late_minutes smallint check (late_minutes in (10, 20, 30, 45));
grant select (focus, late_minutes) on public.bookings to authenticated;

create function public.set_focus(p_booking uuid, p_tasks text[]) returns void
language plpgsql security definer set search_path = '' as $$
declare
  wanted text[] := array(select distinct x from unnest(p_tasks) x where x is not null order by x);
begin
  update public.bookings set focus = wanted
  where id = p_booking and customer_id = (select auth.uid())
    and status in ('requested', 'accepted', 'on_the_way', 'arrived')
    and wanted <@ tasks and cardinality(wanted) <= 3;
  if not found then
    raise exception 'job_changed';
  end if;
end;
$$;

-- The next visit to the same home starts with the last choice. Named to run after prepare_booking.
create function private.remember_focus() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  select array(select x from unnest(b.focus) x where x = any (new.tasks) order by x) into new.focus
  from public.bookings b
  where b.customer_id = new.customer_id and b.postal_code = new.postal_code
    and b.street = new.street and b.unit is not distinct from new.unit
  order by b.created_at desc limit 1;
  new.focus := coalesce(new.focus, '{}');
  return new;
end;
$$;
create trigger remember_focus before insert on public.bookings
  for each row execute function private.remember_focus();

-- ----------------------------------------------------------------- running late

create function public.report_late(p_booking uuid, p_minutes integer) returns void
language plpgsql security definer set search_path = '' as $$
declare
  b public.bookings;
begin
  select * into b from public.bookings
  where id = p_booking and cleaner_id = (select auth.uid()) and (status = 'on_the_way'
    or (status = 'accepted' and visit_date = (now() at time zone 'America/Toronto')::date))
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

-- Another day or another cleaner starts on time.
create function private.forget_late() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.late_minutes := null;
  return new;
end;
$$;
create trigger forget_late before update on public.bookings
  for each row when (old.late_minutes is not null
    and (old.cleaner_id is distinct from new.cleaner_id or old.starts_at <> new.starts_at))
  execute function private.forget_late();

-- ------------------------------------------------------------------ compliments

alter table public.reviews add column compliments text[] not null default '{}'
  check (compliments <@ '{on_time,thorough,friendly,careful,communicates}');

-- As before, with compliments. The default keeps apps that do not send them working.
drop function public.leave_review(uuid, integer, text);
create function public.leave_review(p_booking uuid, p_rating integer, p_comment text,
  p_compliments text[] default '{}') returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  b public.bookings;
begin
  select * into b from public.bookings
  where id = p_booking and status = 'finished' and uid in (customer_id, cleaner_id);
  if not found then
    raise exception 'job_changed';
  end if;
  if b.finished_at < now() - interval '14 days' then
    raise exception 'too_late';
  end if;
  insert into public.reviews (booking_id, author, cleaner_id, customer_id, rating, comment, compliments)
  values (b.id, case when uid = b.customer_id then 'customer' else 'cleaner' end,
    b.cleaner_id, b.customer_id, p_rating, nullif(trim(p_comment), ''),
    -- Only praise for a cleaner, next to a good rating.
    case when uid = b.customer_id and p_rating >= 4
      then array(select distinct x from unnest(p_compliments) x order by x) else '{}' end)
  on conflict do nothing;
  if not found then
    raise exception 'job_changed';
  end if;
end;
$$;

-- The most frequent first, from the reviews the cleaner may already read.
create function private.compliments_of(p_cleaner uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('kind', x.kind, 'count', x.count)
    order by x.count desc, x.kind), '[]')
  from (
    select c as kind, count(*) from public.reviews r, unnest(r.compliments) c
    where r.cleaner_id = p_cleaner and r.author = 'customer' and private.is_shown(r)
    group by c) x;
$$;

-- The five below are as before, with the new fields.
create or replace function public.get_reviews(p_booking uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'mine', (select jsonb_build_object('rating', r.rating, 'comment', r.comment,
      'compliments', r.compliments)
      from public.reviews r where r.booking_id = b.id and r.author = me.side),
    'theirs', (select jsonb_build_object('rating', r.rating, 'comment', r.comment,
      'compliments', r.compliments)
      from public.reviews r
      where r.booking_id = b.id and r.author <> me.side and private.is_shown(r)),
    'open', b.status = 'finished' and b.finished_at > now() - interval '14 days')
  from public.bookings b,
    lateral (select case when b.customer_id = (select auth.uid()) then 'customer' else 'cleaner' end as side) me
  where b.id = p_booking and (select auth.uid()) in (b.customer_id, b.cleaner_id);
$$;

create or replace function public.get_my_rating() returns jsonb
language sql stable security definer set search_path = '' as $$
  select private.rating_of('customer', (select auth.uid())) || jsonb_build_object('comments', (
    select coalesce(jsonb_agg(jsonb_build_object('rating', x.rating, 'comment', x.comment,
      'compliments', x.compliments)), '[]')
    from (
      select r.rating, r.comment, r.compliments from public.reviews r
      where r.author = 'customer' and r.cleaner_id = (select auth.uid())
        and r.comment is not null and private.is_shown(r)
      order by r.created_at desc limit 20) x));
$$;

create or replace function public.get_my_cleaner(p_booking uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'name', c.display_name, 'languages', c.languages,
    'rating', private.rating_of('customer', c.user_id),
    'compliments', private.compliments_of(c.user_id),
    'phone', case when b.status in ('accepted', 'on_the_way', 'arrived', 'in_progress')
      then c.phone end,
    'photo_path', (
      select d.path from public.cleaner_documents d
      where d.cleaner_id = c.user_id and d.kind = 'profile_photo' and d.status = 'approved'
      order by d.uploaded_at desc limit 1),
    'checks', array(
      select distinct d.kind from public.cleaner_documents d
      where d.cleaner_id = c.user_id and d.status = 'approved'
        and (d.kind in ('id', 'record_check')
          or (d.kind = 'insurance' and d.expires_on >= b.visit_date))))
  from public.bookings b join public.cleaners c on c.user_id = b.cleaner_id
  where b.id = p_booking and b.customer_id = (select auth.uid());
$$;

create or replace function public.get_my_milestones() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'jobs', (select count(*) from public.bookings
      where cleaner_id = (select auth.uid()) and status = 'finished'),
    'returning_customers', (select count(*) from (
      select 1 from public.bookings
      where cleaner_id = (select auth.uid()) and status = 'finished'
      group by customer_id having count(*) > 1) x),
    'compliments', private.compliments_of((select auth.uid())),
    -- Only reviews the cleaner may already read.
    'five_stars', (select count(*) from public.reviews r
      where r.cleaner_id = (select auth.uid()) and r.author = 'customer' and r.rating = 5
        and private.is_shown(r)));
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

-- ----------------------------------------------------------------------- access

revoke execute on function public.set_focus(uuid, text[]), public.report_late(uuid, integer),
  public.leave_review(uuid, integer, text, text[]) from public, anon;
grant execute on function public.set_focus(uuid, text[]), public.report_late(uuid, integer),
  public.leave_review(uuid, integer, text, text[]) to authenticated;
revoke execute on function private.remember_focus(), private.forget_late(),
  private.compliments_of(uuid) from public, anon, authenticated;

-- As in the team roles, with the compliments.
create or replace function public.get_all_reviews() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.can('reviews', 'see') then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return (
    select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc), '[]') from (
      select r.booking_id, r.author, r.cleaner_id, r.rating, r.comment, r.compliments, r.created_at,
        r.hidden_reason, b.reference
      from public.reviews r join public.bookings b on b.id = r.booking_id
      order by r.created_at desc limit 200) x);
end;
$$;
