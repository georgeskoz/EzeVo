-- Cleaners: sign-up and approval, job offers, and the steps of a job.
-- Still no payments: pay_cents is what a cleaner would receive, and nothing is paid out.

-- ----------------------------------------------------------------- areas

create table public.service_areas (
  id text primary key,
  city_id text not null references public.cities (id),
  name_en text not null,
  name_fr text not null,
  prefixes text[] not null,
  sort smallint not null
);

insert into public.service_areas (id, city_id, name_en, name_fr, prefixes, sort) values
  ('toronto_downtown', 'toronto', 'Downtown', 'Centre-ville', '{M5,M7}', 1),
  ('toronto_west', 'toronto', 'West end and Liberty Village', 'Ouest et Liberty Village', '{M6}', 2),
  ('toronto_east', 'toronto', 'East end and midtown', 'Est et Midtown', '{M4}', 3),
  ('toronto_north', 'toronto', 'North York', 'North York', '{M2,M3}', 4),
  ('toronto_etobicoke', 'toronto', 'Etobicoke', 'Etobicoke', '{M8,M9}', 5),
  ('toronto_scarborough', 'toronto', 'Scarborough', 'Scarborough', '{M1}', 6),
  ('ottawa_east', 'ottawa', 'Central and east', 'Centre et est', '{K1,K4A,K4C}', 1),
  ('ottawa_west', 'ottawa', 'West and south', 'Ouest et sud', '{K2,K4M,K4P}', 2),
  ('gatineau', 'gatineau', 'Gatineau', 'Gatineau', '{J8,J9}', 1),
  ('montreal_central', 'montreal', 'Central', 'Centre', '{H2,H3,H5}', 1),
  ('montreal_east', 'montreal', 'East', 'Est', '{H1}', 2),
  ('montreal_west', 'montreal', 'West', 'Ouest', '{H4}', 3),
  ('montreal_west_island', 'montreal', 'West Island', 'Ouest-de-l’Île', '{H8,H9}', 4);

create function private.area_for_postal_code(p_postal_code text) returns text
language sql stable set search_path = '' as $$
  select a.id from public.service_areas a, unnest(a.prefixes) p
  where starts_with(p_postal_code, p)
    and a.city_id = public.city_for_postal_code(p_postal_code)
  order by length(p) desc limit 1;
$$;

-- -------------------------------------------------------------- cleaners

alter table public.admin_users add column can_review_cleaners boolean not null default false;

create function private.can_review_cleaners() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.admin_users
    where user_id = (select auth.uid()) and (role = 'owner' or can_review_cleaners)
  );
$$;

-- "slots" holds weekday * 100 + arrival hour: 109 is Monday at 9:00, 15 is Sunday at 15:00.
create table public.cleaners (
  user_id uuid primary key references auth.users (id),
  status text not null default 'draft'
    check (status in ('draft', 'submitted', 'approved', 'paused', 'rejected')),
  created_at timestamptz not null default now(),
  language text not null default 'en' check (language in ('en', 'fr')),

  email text not null,
  display_name text check (length(display_name) between 1 and 40),
  legal_name text check (length(legal_name) between 3 and 120),
  phone text check (phone ~ '^\+1[2-9][0-9]{9}$'),
  birth_date date,
  home_address text check (length(home_address) between 5 and 250),
  hst_number text check (length(hst_number) between 9 and 20),
  reference_contacts jsonb not null default '[]',
  record_check_consent_at timestamptz,

  languages text[] not null default '{}',
  has_supplies boolean not null default false,
  areas text[] not null default '{}',
  slots smallint[] not null default '{}',

  submitted_at timestamptz,
  references_checked boolean not null default false,
  call_done boolean not null default false,
  decided_at timestamptz,
  decided_by uuid,
  decision_note text
);

create table public.cleaner_documents (
  id uuid primary key default gen_random_uuid(),
  cleaner_id uuid not null references public.cleaners (user_id),
  kind text not null
    check (kind in ('id', 'selfie', 'record_check', 'insurance', 'profile_photo')),
  path text not null unique,
  uploaded_at timestamptz not null default now(),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  expires_on date,
  note text,
  decided_at timestamptz,
  decided_by uuid
);
create index on public.cleaner_documents (cleaner_id, kind, uploaded_at desc);

create function private.is_approved_cleaner() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.cleaners where user_id = (select auth.uid()) and status = 'approved'
  );
$$;

create function public.start_application(p_language text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.cleaners (user_id, email, language)
  select id, email, p_language from auth.users where id = (select auth.uid())
  on conflict do nothing;
end;
$$;

create function private.require_cleaner(variadic p_statuses text[]) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from public.cleaners
    where user_id = (select auth.uid()) and status = any (p_statuses)
  ) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
end;
$$;

-- Who they are: fixed once the application is sent, so what was reviewed is what was approved.
create function public.save_cleaner_details(p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_cleaner('draft');
  if (p ->> 'birth_date')::date > (now() at time zone 'America/Toronto')::date - interval '18 years' then
    raise exception 'too_young';
  end if;
  update public.cleaners set
    display_name = trim(p ->> 'display_name'),
    legal_name = trim(p ->> 'legal_name'),
    phone = p ->> 'phone',
    birth_date = (p ->> 'birth_date')::date,
    home_address = trim(p ->> 'home_address'),
    hst_number = nullif(trim(p ->> 'hst_number'), ''),
    reference_contacts = p -> 'reference_contacts'
  where user_id = (select auth.uid());
end;
$$;

create function public.save_cleaner_availability(p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  new_areas text[] := array(select jsonb_array_elements_text(p -> 'areas'));
  new_slots smallint[] := array(select jsonb_array_elements_text(p -> 'slots')::smallint);
begin
  perform private.require_cleaner('draft', 'submitted', 'approved');
  if exists (select 1 from unnest(new_areas) a where a not in (select id from public.service_areas))
    or exists (select 1 from unnest(new_slots) s
      where s / 100 not between 0 and 6 or s % 100 not in (9, 11, 13, 15)) then
    raise exception 'invalid_availability';
  end if;
  update public.cleaners set
    areas = new_areas, slots = new_slots,
    languages = array(select jsonb_array_elements_text(p -> 'languages')),
    has_supplies = (p ->> 'has_supplies')::boolean
  where user_id = (select auth.uid());
end;
$$;

create function public.add_cleaner_document(p_kind text, p_path text, p_consent boolean default false)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
begin
  perform private.require_cleaner('draft', 'submitted', 'approved');
  if not starts_with(p_path, uid::text || '/' || p_kind || '/')
    or not exists (
      select 1 from storage.objects where bucket_id = 'cleaner-documents' and name = p_path) then
    raise exception 'photo_missing';
  end if;
  if p_kind = 'record_check' then
    if not p_consent then
      raise exception 'consent_required';
    end if;
    update public.cleaners set record_check_consent_at = now() where user_id = uid;
  end if;
  insert into public.cleaner_documents (cleaner_id, kind, path) values (uid, p_kind, p_path)
  on conflict (path) do nothing;
end;
$$;

create function public.submit_application() returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.cleaners;
begin
  select * into c from public.cleaners
  where user_id = (select auth.uid()) and status = 'draft' for update;
  if not found then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if num_nulls(c.display_name, c.legal_name, c.phone, c.birth_date, c.home_address,
      c.record_check_consent_at) > 0
    or jsonb_array_length(c.reference_contacts) < 2
    or cardinality(c.areas) = 0 or cardinality(c.slots) = 0 or cardinality(c.languages) = 0
    or (select count(distinct kind) from public.cleaner_documents
        where cleaner_id = c.user_id and status <> 'rejected') < 5 then
    raise exception 'application_incomplete';
  end if;
  update public.cleaners set status = 'submitted', submitted_at = now(), decision_note = null
  where user_id = c.user_id;
end;
$$;

-- ---------------------------------------------------------- offers, jobs

alter table public.bookings
  add column cleaner_id uuid references public.cleaners (user_id),
  add column pay_cents integer not null,
  add column offers_until timestamptz not null,
  add column tasks text[] not null,
  add column tasks_done text[] not null default '{}',
  add column arrived_at timestamptz,
  add column started_at timestamptz,
  add column finished_at timestamptz,
  add column confirmed_at timestamptz,
  add column finish_photos jsonb not null default '{}',
  add column cancel_reason text
    check (cancel_reason in ('customer', 'no_access', 'cleaner_left')),
  add constraint cleaner_when_accepted
    check (cleaner_id is not null or status in ('requested', 'no_match', 'cancelled'));
create index on public.bookings (cleaner_id, starts_at);
create index on public.bookings (offers_until) where status = 'requested';

create table public.offers (
  booking_id uuid not null references public.bookings (id) on delete cascade,
  cleaner_id uuid not null references public.cleaners (user_id),
  status text not null default 'open'
    check (status in ('open', 'accepted', 'declined', 'closed', 'released')),
  offered_at timestamptz not null default now(),
  answered_at timestamptz,
  primary key (booking_id, cleaner_id)
);
create index on public.offers (cleaner_id, status);

-- A higher price asked for at the door. Work starts only once it is answered.
create table public.price_requests (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings (id) on delete cascade,
  extra_cents integer not null check (extra_cents > 0),
  reason text not null check (length(reason) between 3 and 500),
  status text not null default 'pending' check (status in ('pending', 'approved', 'declined')),
  created_at timestamptz not null default now(),
  answered_at timestamptz
);
create unique index one_pending_price on public.price_requests (booking_id) where status = 'pending';

create table public.problems (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings (id) on delete cascade,
  reported_by uuid not null,
  kind text not null check (kind in ('missed', 'damage', 'left')),
  details text not null check (length(details) between 3 and 2000),
  photo_paths text[] not null default '{}' check (cardinality(photo_paths) <= 6),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid,
  resolution text
);
create index on public.problems (booking_id);

create function private.tasks_for(p_type text, p_extras text[]) returns text[]
language sql immutable set search_path = '' as $$
  select array['floors', 'dust', 'kitchen', 'appliances', 'bathroom', 'bins']
    || case when p_type in ('deep', 'move')
      then array['baseboards', 'cabinet_fronts', 'under_furniture'] else '{}' end
    || case when p_type = 'move'
      then array['walls', 'vents', 'behind_appliances'] else '{}' end
    || array(select 'extra_' || e
      from unnest(array['oven', 'fridge', 'cabinets', 'windows']) with ordinality x (e, o)
      where e = any (p_extras) order by o);
$$;

create function private.pay_for(p_subtotal integer, p_commission_bps integer) returns integer
language sql immutable set search_path = '' as $$
  select p_subtotal - ((p_subtotal::bigint * p_commission_bps + 5000) / 10000)::integer;
$$;

-- From the start of the arrival window to the latest likely finish.
create function private.busy_time(b public.bookings) returns tstzrange
language sql immutable set search_path = '' as $$
  select tstzrange(b.starts_at,
    b.starts_at + interval '2 hours' + make_interval(mins => (b.quote ->> 'minutes')::integer));
$$;

create function private.is_free(p_cleaner uuid, b public.bookings) returns boolean
language sql stable set search_path = '' as $$
  select not exists (
    select 1 from public.bookings o
    where o.cleaner_id = p_cleaner and o.id <> b.id
      and o.status in ('accepted', 'on_the_way', 'arrived', 'in_progress')
      and private.busy_time(o) && private.busy_time(b)
  );
$$;

create function private.recent_cancellations(p_cleaner uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::integer from public.booking_events
  where actor = p_cleaner and kind = 'cleaner_cancelled' and at > now() - interval '30 days';
$$;

-- Keeps up to five offers open: the right area and hours, free at that time, insured on the day.
-- Two or more cancellations in 30 days put a cleaner at the back of the line.
create function private.send_offers(b public.bookings) returns void
language sql security definer set search_path = '' as $$
  insert into public.offers (booking_id, cleaner_id)
  select b.id, c.user_id
  from public.cleaners c
  left join public.offers o on o.booking_id = b.id and o.cleaner_id = c.user_id
  where c.status = 'approved'
    and c.user_id <> b.customer_id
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

create function private.prepare_booking() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.offers_until := least(now() + interval '2 hours', new.starts_at);
  new.tasks := private.tasks_for(new.clean_type, new.extras);
  new.pay_cents := private.pay_for((new.quote ->> 'subtotal')::integer, new.commission_bps);
  return new;
end;
$$;
create trigger prepare_booking before insert on public.bookings
  for each row execute function private.prepare_booking();

create function private.offer_booking() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'requested' then
    perform private.send_offers(new);
  else
    update public.offers set status = 'closed'
    where booking_id = new.id and status = 'open';
  end if;
  return null;
end;
$$;
create trigger offer_booking after insert or update of status on public.bookings
  for each row execute function private.offer_booking();

-- Runs every minute: ends requests nobody took in time, and offers the rest to anyone newly free.
create function private.check_requests() returns void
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
    else
      perform private.send_offers(b);
    end if;
  end loop;
end;
$$;

create extension if not exists pg_cron;
select cron.schedule('check-requests', '* * * * *', 'select private.check_requests()');

create function private.log(p_booking uuid, p_kind text) returns void
language sql security definer set search_path = '' as $$
  insert into public.booking_events (booking_id, actor, kind)
  values (p_booking, (select auth.uid()), p_kind);
$$;

-- What a cleaner sees before saying yes: no name, phone or address.
create function public.get_offers() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'booking_id', b.id, 'area_id', private.area_for_postal_code(b.postal_code),
    'city_id', b.city_id, 'offers_until', b.offers_until,
    'visit_date', b.visit_date, 'window_start', b.window_start, 'frequency', b.frequency,
    'home_type', b.home_type, 'bedrooms', b.bedrooms, 'bathrooms', b.bathrooms,
    'clean_type', b.clean_type, 'extras', b.extras, 'has_pets', b.has_pets,
    'customer_has_supplies', b.customer_has_supplies,
    'minutes', b.quote -> 'minutes', 'subtotal_cents', b.quote -> 'subtotal',
    'commission_bps', b.commission_bps, 'pay_cents', b.pay_cents
  ) order by b.starts_at), '[]')
  from public.offers o join public.bookings b on b.id = o.booking_id
  where o.cleaner_id = (select auth.uid()) and o.status = 'open'
    and b.status = 'requested' and b.offers_until > now()
    and private.is_approved_cleaner();
$$;

create function public.answer_offer(p_booking uuid, p_accept boolean) returns void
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
  if not private.is_free(uid, b) then
    raise exception 'time_conflict';
  end if;
  update public.offers set status = 'accepted', answered_at = now()
  where booking_id = p_booking and cleaner_id = uid;
  update public.bookings set status = 'accepted', cleaner_id = uid, accepted_at = now()
  where id = p_booking;
  perform private.log(p_booking, 'accepted');
end;
$$;

-- The cleaner's own jobs. Codes appear only on the day; the phone number goes once the job is over.
create function public.get_jobs() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', b.id, 'reference', b.reference, 'status', b.status, 'cancel_reason', b.cancel_reason,
    'area_id', private.area_for_postal_code(b.postal_code), 'city_id', b.city_id,
    'visit_date', b.visit_date, 'window_start', b.window_start, 'starts_at', b.starts_at,
    'frequency', b.frequency,
    'home_type', b.home_type, 'bedrooms', b.bedrooms, 'bathrooms', b.bathrooms,
    'clean_type', b.clean_type, 'extras', b.extras, 'has_pets', b.has_pets,
    'customer_has_supplies', b.customer_has_supplies, 'photo_consent', b.photo_consent,
    'minutes', b.quote -> 'minutes', 'subtotal_cents', b.quote -> 'subtotal',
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

create function private.lock_job(p_booking uuid, variadic p_statuses text[]) returns public.bookings
language plpgsql security definer set search_path = '' as $$
declare
  b public.bookings;
begin
  select * into b from public.bookings
  where id = p_booking and cleaner_id = (select auth.uid()) and status = any (p_statuses)
  for update;
  if not found then
    raise exception 'job_changed';
  end if;
  return b;
end;
$$;

-- The customer pays nothing, and the job goes straight back out to other cleaners.
create function private.release_job(b public.bookings) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.offers set status = 'released'
  where booking_id = b.id and cleaner_id = b.cleaner_id;
  update public.bookings set status = 'requested', cleaner_id = null, accepted_at = null,
    offers_until = least(now() + interval '2 hours', starts_at)
  where id = b.id;
end;
$$;

create function public.cleaner_cancel(p_booking uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  b public.bookings := private.lock_job(p_booking, 'accepted', 'on_the_way');
begin
  perform private.release_job(b);
  perform private.log(p_booking, 'cleaner_cancelled');
end;
$$;

-- on_the_way, then arrived, then in_progress.
create function public.advance_job(p_booking uuid, p_to text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  b public.bookings := private.lock_job(p_booking, case p_to
    when 'on_the_way' then 'accepted' when 'arrived' then 'on_the_way'
    when 'in_progress' then 'arrived' else '' end);
begin
  if b.visit_date <> (now() at time zone 'America/Toronto')::date then
    raise exception 'not_today';
  end if;
  if p_to = 'in_progress' and exists (
    select 1 from public.price_requests where booking_id = b.id and status = 'pending') then
    raise exception 'price_pending';
  end if;
  update public.bookings set status = p_to,
    arrived_at = case when p_to = 'arrived' then now() else arrived_at end,
    started_at = case when p_to = 'in_progress' then now() else started_at end
  where id = b.id;
  perform private.log(p_booking, p_to);
end;
$$;

create function public.set_task(p_booking uuid, p_task text, p_done boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  b public.bookings := private.lock_job(p_booking, 'in_progress');
begin
  if not p_task = any (b.tasks) then
    raise exception 'job_changed';
  end if;
  update public.bookings set tasks_done = array_remove(tasks_done, p_task)
    || case when p_done then array[p_task] else '{}' end
  where id = b.id;
end;
$$;

create function public.finish_job(p_booking uuid, p_photos jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  b public.bookings := private.lock_job(p_booking, 'in_progress');
  photos jsonb := '{}';
begin
  if not b.tasks <@ b.tasks_done then
    raise exception 'tasks_left';
  end if;
  if b.photo_consent then
    photos := jsonb_build_object('kitchen', p_photos ->> 'kitchen', 'bathroom', p_photos ->> 'bathroom');
    if (select count(*) from storage.objects
        where bucket_id = 'job-photos' and starts_with(name, b.id::text || '/')
          and name in (photos ->> 'kitchen', photos ->> 'bathroom')) <> 2 then
      raise exception 'photo_missing';
    end if;
  end if;
  update public.bookings set status = 'finished', finished_at = now(), finish_photos = photos
  where id = b.id;
  perform private.log(p_booking, 'finished');
end;
$$;

-- 20 minutes at the door without getting in: the late-cancellation fee applies.
create function public.report_no_access(p_booking uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  b public.bookings := private.lock_job(p_booking, 'arrived');
begin
  if now() < greatest(b.arrived_at, b.starts_at) + interval '20 minutes' then
    raise exception 'wait_longer';
  end if;
  update public.bookings set status = 'cancelled', cancelled_at = now(),
    cancel_reason = 'no_access', cancellation_fee_cents = late_cancel_fee_cents
  where id = b.id;
  perform private.log(p_booking, 'no_access');
end;
$$;

-- A cleaner may always leave an unsafe home. A person looks into it, and no fee applies meanwhile.
create function public.leave_job(p_booking uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  b public.bookings := private.lock_job(p_booking, 'arrived', 'in_progress');
begin
  update public.bookings set status = 'cancelled', cancelled_at = now(),
    cancel_reason = 'cleaner_left', cancellation_fee_cents = 0
  where id = b.id;
  insert into public.problems (booking_id, reported_by, kind, details)
  values (b.id, b.cleaner_id, 'left', trim(p_reason));
  perform private.log(p_booking, 'cleaner_left');
end;
$$;

create function public.request_price(p_booking uuid, p_extra_cents integer, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  b public.bookings := private.lock_job(p_booking, 'arrived');
begin
  if p_extra_cents not between 1 and (b.quote ->> 'subtotal')::integer then
    raise exception 'value_out_of_range';
  end if;
  if exists (select 1 from public.price_requests where booking_id = b.id) then
    raise exception 'price_already_asked';
  end if;
  insert into public.price_requests (booking_id, extra_cents, reason)
  values (b.id, p_extra_cents, trim(p_reason));
  perform private.log(p_booking, 'price_requested');
end;
$$;

-- ---------------------------------------------------------- the customer

create function public.answer_price(p_request uuid, p_approve boolean) returns void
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
      pay_cents = private.pay_for(new_subtotal, commission_bps)
    where id = b.id;
  end if;
  perform private.log(b.id, case when p_approve then 'price_approved' else 'price_declined' end);
end;
$$;

-- Another time for a request nobody took, at the price already agreed.
create function public.choose_another_time(p_booking uuid, p_date date, p_window integer) returns void
language plpgsql security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'America/Toronto')::date;
  new_start timestamptz := (p_date + make_time(p_window, 0, 0)) at time zone 'America/Toronto';
begin
  if p_date not between today + 1 and today + 90 then
    raise exception 'date_not_available';
  end if;
  perform 1 from public.bookings
  where id = p_booking and customer_id = (select auth.uid()) and status = 'no_match' for update;
  if not found then
    raise exception 'job_changed';
  end if;
  if not exists (
    select 1 from public.category_cities cc join public.bookings b using (city_id)
    where b.id = p_booking and cc.category_id = 'home_cleaning' and cc.status in ('pilot', 'active')
  ) then
    raise exception 'service_not_open';
  end if;
  delete from public.offers where booking_id = p_booking;
  update public.bookings set status = 'requested', visit_date = p_date, window_start = p_window,
    starts_at = new_start, offers_until = least(now() + interval '2 hours', new_start)
  where id = p_booking;
  perform private.log(p_booking, 'requested');
end;
$$;

-- Who is coming, once someone has accepted, and exactly what was checked.
create function public.get_my_cleaner(p_booking uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'name', c.display_name, 'languages', c.languages,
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

create function public.confirm_job(p_booking uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.bookings set confirmed_at = now()
  where id = p_booking and customer_id = (select auth.uid())
    and status = 'finished' and confirmed_at is null;
  if not found then
    raise exception 'job_changed';
  end if;
  perform private.log(p_booking, 'confirmed');
end;
$$;

-- Something missed: within 24 hours. Damage or theft: within 7 days.
create function public.report_problem(p_booking uuid, p_kind text, p_details text, p_photos text[])
returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  b public.bookings;
begin
  select * into b from public.bookings
  where id = p_booking and customer_id = uid and status = 'finished';
  if not found or p_kind not in ('missed', 'damage') then
    raise exception 'job_changed';
  end if;
  if now() > b.finished_at + (case p_kind when 'missed' then interval '24 hours' else interval '7 days' end) then
    raise exception 'too_late';
  end if;
  if exists (
    select 1 from unnest(p_photos) x
    where not starts_with(x, uid::text || '/') or not exists (
      select 1 from storage.objects where bucket_id = 'booking-photos' and name = x)
  ) then
    raise exception 'photo_missing';
  end if;
  insert into public.problems (booking_id, reported_by, kind, details, photo_paths)
  values (p_booking, uid, p_kind, trim(p_details), p_photos);
  perform private.log(p_booking, 'problem_reported');
end;
$$;

create function private.note_who_cancelled() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status = 'cancelled' and new.cancel_reason is null then
    new.cancel_reason := 'customer';
  end if;
  return new;
end;
$$;
create trigger note_who_cancelled before update of status on public.bookings
  for each row execute function private.note_who_cancelled();

-- ----------------------------------------------------------------- admin

create function public.review_document(
  p_document uuid, p_approve boolean, p_note text, p_expires_on date
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  d public.cleaner_documents;
begin
  if not private.can_review_cleaners() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select * into strict d from public.cleaner_documents where id = p_document for update;
  if p_approve and d.kind = 'insurance'
    and coalesce(p_expires_on, '-infinity') <= (now() at time zone 'America/Toronto')::date then
    raise exception 'expiry_required';
  end if;
  if not p_approve and coalesce(trim(p_note), '') = '' then
    raise exception 'reason_required';
  end if;
  update public.cleaner_documents set
    status = case when p_approve then 'approved' else 'rejected' end,
    note = nullif(trim(p_note), ''), expires_on = p_expires_on,
    decided_at = now(), decided_by = (select auth.uid())
  where id = p_document;
end;
$$;

create function public.save_cleaner_checks(
  p_cleaner uuid, p_references_checked boolean, p_call_done boolean
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.can_review_cleaners() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  update public.cleaners set references_checked = p_references_checked, call_done = p_call_done
  where user_id = p_cleaner;
end;
$$;

-- 'draft' sends the application back for changes. Every refusal needs a reason the person can read.
create function public.decide_cleaner(p_cleaner uuid, p_status text, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.cleaners;
  job public.bookings;
begin
  if not private.can_review_cleaners() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select * into strict c from public.cleaners where user_id = p_cleaner for update;
  if not (p_status, c.status) in (
    ('approved', 'submitted'), ('approved', 'paused'), ('draft', 'submitted'),
    ('rejected', 'submitted'), ('rejected', 'paused'), ('paused', 'approved')) then
    raise exception 'job_changed';
  end if;
  if p_status = 'approved' then
    if not (c.references_checked and c.call_done) or (
      select count(distinct kind) from public.cleaner_documents
      where cleaner_id = p_cleaner and status = 'approved'
        and (kind <> 'insurance' or expires_on > (now() at time zone 'America/Toronto')::date)
    ) < 5 then
      raise exception 'checks_incomplete';
    end if;
  elsif coalesce(trim(p_note), '') = '' then
    raise exception 'reason_required';
  end if;
  update public.cleaners set status = p_status, decision_note = nullif(trim(p_note), ''),
    decided_at = now(), decided_by = (select auth.uid())
  where user_id = p_cleaner;
  if p_status = 'paused' then
    update public.offers set status = 'closed' where cleaner_id = p_cleaner and status = 'open';
    for job in
      select * from public.bookings
      where cleaner_id = p_cleaner and status = 'accepted' for update
    loop
      perform private.release_job(job);
      perform private.log(job.id, 'cleaner_paused');
    end loop;
  end if;
end;
$$;

create function public.resolve_problem(p_problem uuid, p_resolution text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if coalesce(trim(p_resolution), '') = '' then
    raise exception 'reason_required';
  end if;
  update public.problems set resolved_at = now(), resolved_by = (select auth.uid()),
    resolution = trim(p_resolution)
  where id = p_problem and resolved_at is null;
  if not found then
    raise exception 'job_changed';
  end if;
end;
$$;

create function public.get_cleaner_summaries() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return (select coalesce(jsonb_agg(jsonb_build_object(
    'user_id', c.user_id, 'name', coalesce(c.display_name, ''), 'status', c.status,
    'jobs_finished', (select count(*) from public.bookings b
      where b.cleaner_id = c.user_id and b.status = 'finished'),
    'recent_cancellations', private.recent_cancellations(c.user_id))), '[]')
    from public.cleaners c);
end;
$$;

-- ---------------------------------------------------------------- access

alter table public.service_areas enable row level security;
alter table public.cleaners enable row level security;
alter table public.cleaner_documents enable row level security;
alter table public.offers enable row level security;
alter table public.price_requests enable row level security;
alter table public.problems enable row level security;

revoke all on public.service_areas, public.cleaners, public.cleaner_documents, public.offers,
  public.price_requests, public.problems from anon, authenticated;
grant select on public.service_areas to anon, authenticated;
grant select on public.cleaners, public.cleaner_documents, public.price_requests,
  public.problems to authenticated;
grant select (cleaner_id, offers_until, tasks, tasks_done, arrived_at, started_at, finished_at,
  confirmed_at, finish_photos, cancel_reason) on public.bookings to authenticated;

create policy "anyone reads areas" on public.service_areas for select using (true);
create policy "cleaners read themselves" on public.cleaners for select to authenticated
  using (user_id = (select auth.uid()) or (select private.can_review_cleaners()));
create policy "cleaners read their documents" on public.cleaner_documents for select to authenticated
  using (cleaner_id = (select auth.uid()) or (select private.can_review_cleaners()));
create policy "customers and admins read price requests" on public.price_requests
  for select to authenticated
  using (exists (select 1 from public.bookings b where b.id = booking_id));
create policy "customers read their reports" on public.problems for select to authenticated
  using (reported_by = (select auth.uid()) or (select private.is_admin()));

do $$
declare
  f text;
begin
  foreach f in array array[
    'start_application(text)', 'save_cleaner_details(jsonb)', 'save_cleaner_availability(jsonb)',
    'add_cleaner_document(text, text, boolean)', 'submit_application()', 'get_offers()',
    'answer_offer(uuid, boolean)', 'get_jobs()', 'cleaner_cancel(uuid)',
    'advance_job(uuid, text)', 'set_task(uuid, text, boolean)', 'finish_job(uuid, jsonb)',
    'report_no_access(uuid)', 'leave_job(uuid, text)', 'request_price(uuid, integer, text)',
    'answer_price(uuid, boolean)', 'choose_another_time(uuid, date, integer)',
    'get_my_cleaner(uuid)', 'confirm_job(uuid)', 'report_problem(uuid, text, text, text[])',
    'review_document(uuid, boolean, text, date)', 'save_cleaner_checks(uuid, boolean, boolean)',
    'decide_cleaner(uuid, text, text)', 'resolve_problem(uuid, text)', 'get_cleaner_summaries()']
  loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end;
$$;

-- Helpers that change data must never be callable by an app user.
revoke execute on function
  private.send_offers(public.bookings), private.check_requests(), private.log(uuid, text),
  private.release_job(public.bookings), private.lock_job(uuid, text[]),
  private.recent_cancellations(uuid)
from public, anon, authenticated;

-- ---------------------------------------------------------------- photos

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('cleaner-documents', 'cleaner-documents', false, 10485760,
    array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/pdf']),
  ('job-photos', 'job-photos', false, 10485760,
    array['image/jpeg', 'image/png', 'image/webp', 'image/heic']);

create function private.can_see_document(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select starts_with(p_name, (select auth.uid())::text || '/')
    or private.can_review_cleaners()
    or exists (
      select 1 from public.cleaner_documents d join public.bookings b using (cleaner_id)
      where d.path = p_name and d.kind = 'profile_photo' and d.status = 'approved'
        and b.customer_id = (select auth.uid()));
$$;

create function private.can_see_job_photo(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_admin() or exists (
    select 1 from public.bookings b
    where b.id::text = split_part(p_name, '/', 1)
      and (select auth.uid()) in (b.customer_id, b.cleaner_id));
$$;

create function private.can_add_job_photo(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.bookings b
    where b.id::text = split_part(p_name, '/', 1)
      and b.cleaner_id = (select auth.uid()) and b.status = 'in_progress' and b.photo_consent);
$$;

create function private.is_photo_of_my_job(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.bookings b
    where b.cleaner_id = (select auth.uid()) and p_name = any (b.photo_paths)
      and b.status in ('accepted', 'on_the_way', 'arrived', 'in_progress'));
$$;

create policy "cleaners add documents" on storage.objects for insert to authenticated
  with check (bucket_id = 'cleaner-documents'
    and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "documents stay private" on storage.objects for select to authenticated
  using (bucket_id = 'cleaner-documents' and private.can_see_document(name));
create policy "cleaners add job photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'job-photos' and private.can_add_job_photo(name));
create policy "both sides see job photos" on storage.objects for select to authenticated
  using (bucket_id = 'job-photos' and private.can_see_job_photo(name));
create policy "cleaners see photos of their jobs" on storage.objects for select to authenticated
  using (bucket_id = 'booking-photos' and private.is_photo_of_my_job(name));
