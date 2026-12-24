-- ---------------------------------------------------------------- reviews

-- Neither side sees the other's review until both have written one, or 14 days have passed.
create table public.reviews (
  booking_id uuid not null references public.bookings (id) on delete cascade,
  author text not null check (author in ('customer', 'cleaner')),
  cleaner_id uuid not null references public.cleaners (user_id),
  customer_id uuid not null references auth.users (id),
  rating smallint not null check (rating between 1 and 5),
  comment text check (length(comment) between 1 and 1000),
  created_at timestamptz not null default now(),
  hidden_at timestamptz,
  hidden_reason text,
  primary key (booking_id, author)
);
create index on public.reviews (cleaner_id) where author = 'customer';
create index on public.reviews (customer_id) where author = 'cleaner';
alter table public.reviews enable row level security;
revoke all on public.reviews from anon, authenticated;
grant select on public.reviews to authenticated;
create policy "admins read reviews" on public.reviews for select to authenticated
  using ((select private.is_admin()));

create function private.is_shown(r public.reviews) returns boolean
language sql stable security definer set search_path = '' as $$
  select r.hidden_at is null and (
    exists (select 1 from public.reviews o where o.booking_id = r.booking_id and o.author <> r.author)
    or exists (select 1 from public.bookings b
      where b.id = r.booking_id and b.finished_at < now() - interval '14 days'));
$$;

create function private.rating_of(p_author text, p_person uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('average', round(avg(r.rating), 1), 'count', count(*))
  from public.reviews r
  where r.author = p_author and private.is_shown(r)
    and p_person = case p_author when 'customer' then r.cleaner_id else r.customer_id end;
$$;

create function public.leave_review(p_booking uuid, p_rating integer, p_comment text) returns void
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
  insert into public.reviews (booking_id, author, cleaner_id, customer_id, rating, comment)
  values (b.id, case when uid = b.customer_id then 'customer' else 'cleaner' end,
    b.cleaner_id, b.customer_id, p_rating, nullif(trim(p_comment), ''))
  on conflict do nothing;
  if not found then
    raise exception 'job_changed';
  end if;
end;
$$;

-- For one booking: what I wrote, and what the other side wrote once it is shown.
create function public.get_reviews(p_booking uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'mine', (select jsonb_build_object('rating', r.rating, 'comment', r.comment)
      from public.reviews r where r.booking_id = b.id and r.author = me.side),
    'theirs', (select jsonb_build_object('rating', r.rating, 'comment', r.comment)
      from public.reviews r
      where r.booking_id = b.id and r.author <> me.side and private.is_shown(r)),
    'open', b.status = 'finished' and b.finished_at > now() - interval '14 days')
  from public.bookings b,
    lateral (select case when b.customer_id = (select auth.uid()) then 'customer' else 'cleaner' end as side) me
  where b.id = p_booking and (select auth.uid()) in (b.customer_id, b.cleaner_id);
$$;

-- The signed-in cleaner's rating and latest comments, without customer names.
create function public.get_my_rating() returns jsonb
language sql stable security definer set search_path = '' as $$
  select private.rating_of('customer', (select auth.uid())) || jsonb_build_object('comments', (
    select coalesce(jsonb_agg(jsonb_build_object('rating', x.rating, 'comment', x.comment)), '[]')
    from (
      select r.rating, r.comment from public.reviews r
      where r.author = 'customer' and r.cleaner_id = (select auth.uid())
        and r.comment is not null and private.is_shown(r)
      order by r.created_at desc limit 20) x));
$$;

create function public.hide_review(p_booking uuid, p_author text, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if coalesce(trim(p_reason), '') = '' then
    raise exception 'reason_required';
  end if;
  update public.reviews set hidden_at = now(), hidden_reason = trim(p_reason)
  where booking_id = p_booking and author = p_author;
end;
$$;

-- The customer now also sees the cleaner's rating.
create or replace function public.get_my_cleaner(p_booking uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'name', c.display_name, 'languages', c.languages,
    'rating', private.rating_of('customer', c.user_id),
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

-- ------------------------------------------------------------------- chat

-- cleaner_id is whoever had the job when it was written, so a replacement never reads old messages.
create table public.chat_messages (
  id uuid primary key,
  booking_id uuid not null references public.bookings (id) on delete cascade,
  cleaner_id uuid not null references public.cleaners (user_id),
  sender text not null check (sender in ('customer', 'cleaner')),
  body text not null check (length(body) between 1 and 2000),
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index on public.chat_messages (booking_id, created_at);
alter table public.chat_messages enable row level security;
revoke all on public.chat_messages from anon, authenticated;
grant select on public.chat_messages to authenticated;
create policy "admins read chats" on public.chat_messages for select to authenticated
  using ((select private.is_admin()));

-- From acceptance until two days after the job is over.
create function private.chat_is_open(b public.bookings) returns boolean
language sql stable set search_path = '' as $$
  select b.cleaner_id is not null and (
    b.status in ('accepted', 'on_the_way', 'arrived', 'in_progress')
    or coalesce(b.finished_at, b.cancelled_at) > now() - interval '2 days');
$$;

create function public.send_chat_message(p_id uuid, p_booking uuid, p_body text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  b public.bookings;
  side text;
begin
  select * into b from public.bookings where id = p_booking and uid in (customer_id, cleaner_id);
  if not found or not private.chat_is_open(b) then
    raise exception 'chat_closed';
  end if;
  side := case when uid = b.customer_id then 'customer' else 'cleaner' end;
  -- One notification for a run of messages, not one for each.
  if not exists (
    select 1 from public.chat_messages
    where booking_id = b.id and sender = side and read_at is null
      and created_at > now() - interval '10 minutes') then
    perform private.queue_message(
      case side when 'customer' then b.cleaner_id else b.customer_id end,
      case side when 'customer' then 'cleaner' else 'customer' end,
      'chat_message', b.id, jsonb_build_object('from', case side
        when 'customer' then split_part(b.contact_name, ' ', 1)
        else (select display_name from public.cleaners where user_id = b.cleaner_id) end));
  end if;
  insert into public.chat_messages (id, booking_id, cleaner_id, sender, body)
  values (p_id, b.id, b.cleaner_id, side, trim(p_body))
  on conflict (id) do nothing;
end;
$$;

-- Reading marks the other side's messages as read.
create function public.get_chat(p_booking uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  b public.bookings;
  side text;
begin
  select * into b from public.bookings where id = p_booking and uid in (customer_id, cleaner_id);
  if not found then
    return jsonb_build_object('open', false, 'messages', '[]'::jsonb);
  end if;
  side := case when uid = b.customer_id then 'customer' else 'cleaner' end;
  update public.chat_messages set read_at = now()
  where booking_id = b.id and cleaner_id = b.cleaner_id and sender <> side and read_at is null;
  return jsonb_build_object('open', private.chat_is_open(b), 'messages', (
    select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'mine', m.sender = side,
      'body', m.body, 'created_at', m.created_at, 'read', m.read_at is not null)
      order by m.created_at), '[]')
    from public.chat_messages m where m.booking_id = b.id and m.cleaner_id = b.cleaner_id));
end;
$$;

-- How many messages wait for me, by booking.
create function public.get_unread() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(booking_id, n), '{}') from (
    select m.booking_id, count(*) as n
    from public.chat_messages m join public.bookings b on b.id = m.booking_id
    where m.read_at is null and m.cleaner_id = b.cleaner_id
      and ((b.customer_id = (select auth.uid()) and m.sender = 'cleaner')
        or (b.cleaner_id = (select auth.uid()) and m.sender = 'customer'))
    group by m.booking_id) x;
$$;

-- --------------------------------------------------------------- location

-- One row while the cleaner is on the way and chooses to share. Only the latest point is kept,
-- and it is deleted as soon as they arrive.
create table public.positions (
  booking_id uuid primary key references public.bookings (id) on delete cascade,
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  updated_at timestamptz not null default now()
);
alter table public.positions enable row level security;
revoke all on public.positions from anon, authenticated;

create function public.share_position(p_booking uuid, p_latitude double precision, p_longitude double precision)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.lock_job(p_booking, 'on_the_way');
  insert into public.positions (booking_id, latitude, longitude)
  values (p_booking, p_latitude, p_longitude)
  on conflict (booking_id) do update set latitude = excluded.latitude,
    longitude = excluded.longitude, updated_at = now();
end;
$$;

create function public.stop_sharing_position(p_booking uuid) returns void
language sql security definer set search_path = '' as $$
  delete from public.positions p using public.bookings b
  where p.booking_id = p_booking and b.id = p_booking and b.cleaner_id = (select auth.uid());
$$;

create function public.get_position(p_booking uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('latitude', p.latitude, 'longitude', p.longitude, 'updated_at', p.updated_at)
  from public.positions p join public.bookings b on b.id = p.booking_id
  where b.id = p_booking and b.customer_id = (select auth.uid()) and b.status = 'on_the_way';
$$;

create function private.forget_position() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.positions where booking_id = new.id;
  return null;
end;
$$;
create trigger forget_position after update of status on public.bookings
  for each row when (old.status = 'on_the_way' and new.status <> 'on_the_way')
  execute function private.forget_position();

-- ------------------------------------------------------- repeat applicants

-- Warnings for whoever reviews an application. They never decide anything by themselves.
create function public.get_application_warnings(p_cleaner uuid) returns text[]
language plpgsql stable security definer set search_path = '' as $$
declare
  c public.cleaners;
begin
  if not private.can_review_cleaners() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select * into c from public.cleaners where user_id = p_cleaner;
  return array(
    select 'same_person' where exists (
      select 1 from public.cleaners o where o.user_id <> c.user_id
        and lower(o.legal_name) = lower(c.legal_name) and o.birth_date = c.birth_date)
    union all
    select 'same_phone' where exists (
      select 1 from public.cleaners o where o.user_id <> c.user_id and o.phone = c.phone)
    union all
    select 'same_file' where exists (
      select 1 from public.cleaner_documents mine
      join storage.objects a on a.bucket_id = 'cleaner-documents' and a.name = mine.path
      join storage.objects z on z.bucket_id = 'cleaner-documents'
        and z.metadata ->> 'eTag' = a.metadata ->> 'eTag'
      join public.cleaner_documents theirs
        on theirs.path = z.name and theirs.cleaner_id <> mine.cleaner_id
      where mine.cleaner_id = c.user_id)
    union all
    select 'reference_is_cleaner' where exists (
      select 1 from public.cleaners o, jsonb_array_elements(c.reference_contacts) r
      where o.user_id <> c.user_id and o.phone = r ->> 'phone'));
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'leave_review(uuid, integer, text)', 'get_reviews(uuid)', 'get_my_rating()',
    'hide_review(uuid, text, text)', 'send_chat_message(uuid, uuid, text)', 'get_chat(uuid)',
    'get_unread()', 'share_position(uuid, double precision, double precision)',
    'stop_sharing_position(uuid)', 'get_position(uuid)', 'get_application_warnings(uuid)']
  loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end;
$$;
revoke execute on function private.rating_of(text, uuid), private.is_shown(public.reviews)
  from public, anon, authenticated;
