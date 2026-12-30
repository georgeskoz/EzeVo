-- What the App Store asks for: reporting and blocking someone from the conversation, and two
-- accounts for the store's reviewers, who cannot receive our sign-in codes.

-- ------------------------------------------------------------- report and block

alter table public.problems drop constraint problems_kind_check;
alter table public.problems add constraint problems_kind_check
  check (kind in ('missed', 'damage', 'left', 'conduct'));

-- Two people who are never matched again, because one of them asked.
create table private.kept_apart (
  customer_id uuid not null references auth.users (id) on delete cascade,
  cleaner_id uuid not null references auth.users (id) on delete cascade,
  asked_by uuid not null,
  created_at timestamptz not null default now(),
  primary key (customer_id, cleaner_id)
);

create function private.are_apart(p_customer uuid, p_cleaner uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from private.kept_apart where customer_id = p_customer and cleaner_id = p_cleaner);
$$;

create or replace function private.chat_is_open(b public.bookings) returns boolean
language sql stable set search_path = '' as $$
  select b.cleaner_id is not null and not private.are_apart(b.customer_id, b.cleaner_id) and (
    b.status in ('accepted', 'on_the_way', 'arrived', 'in_progress')
    or coalesce(b.finished_at, b.cancelled_at) > now() - interval '2 days');
$$;

-- Either side of a booking reports the other. A person on our team reads it. The other side is not
-- told. A visit already accepted stays, and can be cancelled as usual.
create function public.report_person(p_booking uuid, p_details text, p_block boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  b public.bookings;
begin
  select * into b from public.bookings
  where id = p_booking and cleaner_id is not null and uid in (customer_id, cleaner_id);
  if not found then
    raise exception 'job_changed';
  end if;
  insert into public.problems (booking_id, reported_by, kind, details)
  values (b.id, uid, 'conduct', trim(p_details));
  if p_block then
    insert into private.kept_apart (customer_id, cleaner_id, asked_by)
    values (b.customer_id, b.cleaner_id, uid)
    on conflict do nothing;
    -- An offer that is still waiting between them is taken back.
    update public.offers o set status = 'closed'
    from public.bookings x
    where x.id = o.booking_id and x.customer_id = b.customer_id
      and o.cleaner_id = b.cleaner_id and o.status = 'open';
  end if;
end;
$$;

-- As before, but nothing is sent about a report on a person.
create or replace function private.queue_problem_message() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.kind in ('left', 'conduct') then
    return null;
  end if;
  if tg_op = 'INSERT' then
    perform private.queue_message(new.reported_by, 'customer', 'problem_received', new.booking_id);
  elsif new.resolved_at is not null and old.resolved_at is null then
    perform private.queue_message(new.reported_by, 'customer', 'problem_answered', new.booking_id,
      jsonb_build_object('answer', new.resolution));
  end if;
  return null;
end;
$$;

-- -------------------------------------------------------- the reviewers' accounts

-- One customer and one cleaner, made up, that only ever meet each other. They sign in with a
-- password, which is kept here only as a hash, so that an account a reviewer deletes comes back.
create table private.review_accounts (
  side text primary key check (side in ('customer', 'cleaner')),
  email text not null unique,
  password_hash text not null,
  user_id uuid
);

create function private.is_reviewer(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.review_accounts where user_id = p_user);
$$;

-- Their addresses receive no mail.
create or replace function private.queue_message(
  p_user uuid, p_app text, p_kind text, p_booking uuid default null, p_data jsonb default '{}'
) returns void
language sql security definer set search_path = '' as $$
  insert into private.outbox (user_id, app, kind, booking_id, data)
  select p_user, p_app, p_kind, p_booking, p_data
  where p_user is not null and not private.is_reviewer(p_user);
$$;

-- As before, and a reviewer needs no card.
create or replace function private.require_card() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select mode from public.payment_mode) = 'off' or private.is_reviewer(new.customer_id) then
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

-- As before, but not to someone kept apart, and reviewers only among themselves.
create or replace function private.send_offers(b public.bookings) returns void
language sql security definer set search_path = '' as $$
  insert into public.offers (booking_id, cleaner_id)
  select b.id, c.user_id
  from public.cleaners c
  left join public.offers o on o.booking_id = b.id and o.cleaner_id = c.user_id
  where c.status = 'approved'
    and c.user_id <> b.customer_id
    and not private.are_apart(b.customer_id, c.user_id)
    and private.is_reviewer(b.customer_id) = private.is_reviewer(c.user_id)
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

create function private.act_as(p_user uuid) returns void
language sql set search_path = '' as $$
  select set_config('request.jwt.claims',
    case when p_user is null then '' else json_build_object('sub', p_user)::text end, true);
$$;

/* A made-up visit, asked for by the reviewers' customer through the usual rules. */
create function private.review_visit(p_customer uuid, p_day date, p_hour integer, p_asap boolean) returns uuid
language plpgsql set search_path = '' as $$
declare
  made jsonb;
begin
  perform private.act_as(p_customer);
  made := public.create_booking(jsonb_build_object(
    'request_id', gen_random_uuid(), 'language', 'en', 'contact_name', 'Alex Sample',
    'contact_phone', '+14165550123', 'street', '1 Example Street', 'unit', '204',
    'postal_code', 'M6K 3P6', 'city_id', 'toronto', 'home_type', 'condo', 'bedrooms', 1,
    'bathrooms', 1, 'clean_type', 'standard', 'extras', '[]'::jsonb, 'has_pets', false,
    'customer_has_supplies', false, 'photo_consent', true, 'access_method', 'home',
    'access_code', '', 'notes', '', 'visit_date', p_day, 'window_start', p_hour,
    'frequency', 'once', 'photo_paths', '[]'::jsonb, 'asap', p_asap),
    (public.quote_clean('toronto', 1, 1, 'standard', '{}', 'once', p_hour, p_asap) ->> 'total')::integer);
  perform private.act_as(null);
  return (made ->> 'id')::uuid;
end;
$$;

-- Keeps both accounts there, with a finished visit, one for today and one still on offer.
create function private.keep_review_accounts() returns void
language plpgsql security definer set search_path = '' as $$
declare
  a private.review_accounts;
  customer uuid;
  cleaner uuid;
  visit uuid;
  today date := (now() at time zone 'America/Toronto')::date;
  hour integer := extract(hour from now() at time zone 'America/Toronto');
begin
  for a in select * from private.review_accounts for update loop
    select id into a.user_id from auth.users where lower(email) = a.email;
    if a.user_id is null then
      a.user_id := gen_random_uuid();
      -- The sign-in service cannot read a row where these texts are null.
      insert into auth.users (instance_id, id, aud, role, email, raw_app_meta_data, raw_user_meta_data,
        created_at, updated_at, confirmation_token, recovery_token, email_change, email_change_token_new)
      values ('00000000-0000-0000-0000-000000000000', a.user_id, 'authenticated', 'authenticated', a.email,
        '{"provider": "email", "providers": ["email"]}', '{}', now(), now(), '', '', '', '');
      insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at,
        created_at, updated_at)
      values (a.user_id, a.user_id, jsonb_build_object('sub', a.user_id, 'email', a.email,
        'email_verified', true), 'email', now(), now(), now());
    end if;
    update auth.users set encrypted_password = a.password_hash,
      email_confirmed_at = coalesce(email_confirmed_at, now())
    where id = a.user_id and (encrypted_password is distinct from a.password_hash or email_confirmed_at is null);
    update private.review_accounts set user_id = a.user_id where side = a.side;
  end loop;
  select user_id into customer from private.review_accounts where side = 'customer';
  select user_id into cleaner from private.review_accounts where side = 'cleaner';
  if customer is null or cleaner is null then
    return;
  end if;
  -- A reviewer who tried blocking would leave the next one without visits.
  delete from private.kept_apart where customer_id = customer and cleaner_id = cleaner;

  insert into public.cleaners (user_id, email, language, status, display_name, legal_name, phone,
    birth_date, home_address, record_check_consent_at, languages, has_supplies, areas, slots,
    takes_express, takes_after_hours)
  select cleaner, email, 'en', 'approved', 'Robin', 'Robin Sample', '+14165550124',
    '1990-01-01', '2 Example Street, Toronto', now(), '{en,fr}', true,
    array(select id from public.service_areas),
    array(select (d * 100 + h)::smallint from generate_series(0, 6) d, unnest(array[9, 11, 13, 15]) h),
    true, true
  from private.review_accounts where side = 'cleaner'
  on conflict do nothing;
  insert into public.cleaner_documents (cleaner_id, kind, path, status, expires_on)
  select cleaner, kind, cleaner || '/sample-' || kind || '.pdf', 'approved',
    case when kind = 'insurance' then today + 3650 end
  from unnest(array['id', 'selfie', 'record_check', 'insurance']) kind
  on conflict (path) do nothing;

  -- One finished
  if not exists (
    select 1 from public.bookings where customer_id = customer and cleaner_id = cleaner and status = 'finished') then
    visit := private.review_visit(customer, today + 1, 11, false);
    update public.bookings set status = 'accepted', cleaner_id = cleaner, accepted_at = now() where id = visit;
    update public.bookings set status = 'finished', tasks_done = tasks, visit_date = today - 1,
      starts_at = (today - 1 + time '11:00') at time zone 'America/Toronto',
      arrived_at = (today - 1 + time '11:10') at time zone 'America/Toronto',
      started_at = (today - 1 + time '11:15') at time zone 'America/Toronto', finished_at = now()
    where id = visit;
  end if;

  -- One for now, so that every step of the job can be tried
  select id into visit from public.bookings
  where customer_id = customer and cleaner_id = cleaner
    and status in ('accepted', 'on_the_way', 'arrived', 'in_progress')
  order by starts_at limit 1;
  if visit is null then
    visit := private.review_visit(customer, today, hour, true);
    update public.bookings set status = 'accepted', cleaner_id = cleaner, accepted_at = now() where id = visit;
  else
    -- The same one moves along, so that they do not pile up.
    update public.bookings set visit_date = today, window_start = hour, starts_at = now()
    where id = visit and status = 'accepted' and starts_at < now() - interval '6 hours';
  end if;

  -- One on offer
  select b.id into visit from public.bookings b
  join public.offers o on o.booking_id = b.id and o.cleaner_id = cleaner and o.status = 'open'
  where b.customer_id = customer and b.status = 'requested'
  order by b.created_at limit 1;
  if visit is null then
    visit := private.review_visit(customer, today + 4, 13, false);
  end if;
  update public.bookings set offers_until = now() + interval '1 day', visit_date = today + 4,
    starts_at = (today + 4 + make_time(window_start, 0, 0)) at time zone 'America/Toronto'
  where id = visit and (offers_until < now() + interval '12 hours' or visit_date < today + 2);
end;
$$;

/* Run by the Deploy action, with the password that is also typed into the store's page. */
create function private.set_review_accounts(p_customer text, p_cleaner text, p_password text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if length(coalesce(p_password, '')) < 12 then
    raise exception 'password_too_short';
  end if;
  insert into private.review_accounts (side, email, password_hash)
  select x.side, lower(x.email), extensions.crypt(p_password, extensions.gen_salt('bf'))
  from (values ('customer', p_customer), ('cleaner', p_cleaner)) x (side, email)
  on conflict (side) do update set email = excluded.email, password_hash = excluded.password_hash;
  perform private.keep_review_accounts();
end;
$$;

select cron.schedule('keep-review-accounts', '*/10 * * * *', 'select private.keep_review_accounts()');

-- A reviewer tries deleting the account while the made-up visits are still open.
alter function public.delete_my_account() rename to delete_account_now;
alter function public.delete_account_now() set schema private;
create function public.delete_my_account() returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
begin
  if private.is_reviewer(uid) then
    update public.problems set resolved_at = now(), resolution = 'review'
    where resolved_at is null and booking_id in (
      select id from public.bookings where uid in (customer_id, cleaner_id));
    update public.bookings set status = 'cancelled', cancelled_at = now(), cancellation_fee_cents = 0
    where uid in (customer_id, cleaner_id)
      and status in ('requested', 'accepted', 'on_the_way', 'arrived', 'in_progress');
  end if;
  perform private.delete_account_now();
end;
$$;

-- ------------------------------------------------------------------------ access

alter table private.kept_apart enable row level security;
alter table private.review_accounts enable row level security;
revoke all on private.kept_apart, private.review_accounts from public, anon, authenticated;
revoke execute on function private.are_apart(uuid, uuid), private.is_reviewer(uuid),
  private.act_as(uuid), private.review_visit(uuid, date, integer, boolean),
  private.keep_review_accounts(), private.set_review_accounts(text, text, text),
  private.delete_account_now()
  from public, anon, authenticated;
revoke execute on function public.report_person(uuid, text, boolean), public.delete_my_account()
  from public, anon;
grant execute on function public.report_person(uuid, text, boolean), public.delete_my_account()
  to authenticated;
