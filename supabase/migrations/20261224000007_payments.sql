-- Payments, in Stripe test mode only. 'live' is not an allowed value on purpose: real charges need
-- a new migration, after a payments lawyer has agreed to the flow.
--
-- 1. The customer saves a card before the first request. Nothing is charged.
-- 2. When free cancellation ends, the price is held on the card.
-- 3. When the job is finished, or a late-cancellation fee is due, the held money is taken.
-- The run-payments function carries out what private.plan_payments() finds to do. The database
-- decides who, when and how much; how the money moves is only in functions/_shared/stripe.ts.

create table public.payment_mode (
  only_row boolean primary key default true check (only_row),
  mode text not null default 'off' check (mode in ('off', 'test'))
);
insert into public.payment_mode default values;
alter table public.payment_mode enable row level security;
revoke all on public.payment_mode from anon, authenticated;
grant select on public.payment_mode to anon, authenticated;
create policy "anyone reads the mode" on public.payment_mode for select using (true);

create table public.payment_customers (
  user_id uuid primary key references auth.users (id) on delete cascade,
  stripe_customer text not null unique,
  checkout_session text,
  payment_method text,
  brand text,
  last4 text,
  card_saved_at timestamptz
);
create table public.cleaner_accounts (
  cleaner_id uuid primary key references public.cleaners (user_id) on delete cascade,
  stripe_account text not null unique,
  ready boolean not null default false
);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings (id),
  cleaner_id uuid not null references public.cleaners (user_id),
  kind text not null check (kind in ('visit', 'late_fee', 'tip')),
  status text not null default 'pending'
    check (status in ('pending', 'held', 'captured', 'released', 'failed')),
  amount_cents integer not null check (amount_cents > 0),
  captured_cents integer not null default 0,
  refunded_cents integer not null default 0 check (refunded_cents <= captured_cents),
  -- The part that stays with the platform: its fee and the taxes on the clean.
  platform_cents integer not null default 0,
  -- Set once Stripe knows the payment. No account means the payment is on the platform.
  stripe_payment text unique,
  stripe_account text,
  disputed_at timestamptz,
  created_at timestamptz not null default now(),
  attempts integer not null default 0,
  next_try_at timestamptz not null default now(),
  last_error text
);
create index on public.payments (booking_id, created_at);
create unique index on public.payments (booking_id) where kind = 'tip' and status <> 'failed';

create table public.refunds (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references public.payments (id),
  amount_cents integer not null check (amount_cents > 0),
  reason text not null,
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  status text not null default 'pending' check (status in ('pending', 'done', 'failed')),
  attempts integer not null default 0,
  next_try_at timestamptz not null default now(),
  last_error text
);

alter table public.payment_customers enable row level security;
alter table public.cleaner_accounts enable row level security;
alter table public.payments enable row level security;
alter table public.refunds enable row level security;
revoke all on public.payment_customers, public.cleaner_accounts, public.payments, public.refunds
  from anon, authenticated;
grant select, insert, update on public.payment_customers, public.cleaner_accounts to service_role;
grant select on public.cleaners to service_role;
grant select (id, booking_id, kind, status, amount_cents, captured_cents, refunded_cents, created_at)
  on public.payments to authenticated;
create policy "customers read their payments" on public.payments for select to authenticated
  using ((select private.is_admin()) or exists (
    select 1 from public.bookings b where b.id = booking_id and b.customer_id = (select auth.uid())));

-- Fixed when the booking is made, so switching payments on or off never changes a booking.
alter table public.bookings add column payment_required boolean not null default false;
grant select (payment_required) on public.bookings to authenticated;
alter table public.bookings drop constraint bookings_cancel_reason_check;
alter table public.bookings add constraint bookings_cancel_reason_check
  check (cancel_reason in ('customer', 'no_access', 'cleaner_left', 'payment_failed'));

create function private.has_card(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.payment_customers where user_id = p_user and payment_method is not null);
$$;

create function private.require_card() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select mode from public.payment_mode) = 'off' then
    return new;
  end if;
  new.payment_required := private.has_card(new.customer_id);
  -- A later visit of a plan started before payments were on goes ahead without one.
  if not new.payment_required and new.preferred_cleaner_id is null then
    raise exception 'card_needed';
  end if;
  return new;
end;
$$;
create trigger require_card before insert on public.bookings
  for each row execute function private.require_card();

-- Is enough held for the visit as it is priced now?
create function private.is_covered(b public.bookings) returns boolean
language sql stable security definer set search_path = '' as $$
  select not b.payment_required or exists (
    select 1 from public.payments
    where booking_id = b.id and cleaner_id = b.cleaner_id and kind = 'visit' and status = 'held'
      and amount_cents >= b.total_cents);
$$;

-- As before, and only cleaners who can be paid.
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
  order by private.recent_cancellations(c.user_id) >= 2,
    (select count(*) from public.bookings j
     where j.cleaner_id = c.user_id and j.starts_at > now() - interval '30 days'),
    random()
  limit greatest(0, 5 - (
    select count(*) from public.offers where booking_id = b.id and status = 'open'))
  on conflict (booking_id, cleaner_id)
    do update set status = 'open', offered_at = now(), answered_at = null;
$$;

-- As before, and nobody sets off or starts before the money is held.
create or replace function public.advance_job(p_booking uuid, p_to text) returns void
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

-- ------------------------------------------------------------- what to do

create function private.plan_payments() returns void
language plpgsql security definer set search_path = '' as $$
declare
  b public.bookings;
begin
  -- The day has come and the card still does not work: nobody should set off.
  for b in
    select * from public.bookings
    where payment_required and status = 'accepted' and starts_at <= now()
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

-- What Stripe has to be asked now, one row for each request.
create view private.payment_work as
select p.id, p.kind, p.cleaner_id, b.customer_id, b.reference,
  case
    when p.status = 'pending' then case p.kind when 'visit' then 'hold' else 'charge' end
    when newest.id = p.id and b.cleaner_id = p.cleaner_id
      and (b.status = 'finished' or (b.status = 'cancelled' and b.cancellation_fee_cents > 0))
      then 'capture'
    else 'release'
  end as op,
  case
    when p.status = 'held' and b.status = 'finished' then b.total_cents
    when p.status = 'held' and b.cancellation_fee_cents > 0 then b.cancellation_fee_cents
    else p.amount_cents
  end as amount_cents,
  case
    when p.status = 'held' and b.status = 'finished' then b.total_cents - b.pay_cents
    when p.status = 'held' and b.cancellation_fee_cents > 0
      then b.cancellation_fee_cents - b.late_cancel_cleaner_share_cents
    else p.platform_cents
  end as platform_cents,
  p.stripe_payment, p.stripe_account, p.attempts, p.next_try_at
from public.payments p
join public.bookings b on b.id = p.booking_id
left join lateral (
  select n.id from public.payments n
  where n.booking_id = b.id and n.kind = 'visit' and n.status = 'held'
  order by n.created_at desc limit 1) newest on true
where p.status = 'pending'
  or (p.status = 'held' and (
    newest.id <> p.id
    or b.cleaner_id is distinct from p.cleaner_id
    or b.status in ('finished', 'cancelled')))
union all
select r.id, p.kind, p.cleaner_id, b.customer_id, b.reference, 'refund', r.amount_cents, 0,
  p.stripe_payment, p.stripe_account, r.attempts, r.next_try_at
from public.refunds r
join public.payments p on p.id = r.payment_id
join public.bookings b on b.id = p.booking_id
where r.status = 'pending';

-- For the run-payments function. Work it does not report on is handed out again after 2 minutes;
-- Stripe recognises a repeated request, so nothing happens twice.
create function public.take_payment_work() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  work jsonb;
begin
  -- One round at a time.
  perform pg_advisory_xact_lock(hashtext('take_payment_work'));
  select coalesce(jsonb_agg(to_jsonb(w) || jsonb_build_object(
    'customer', c.stripe_customer, 'payment_method', c.payment_method,
    'account', a.stripe_account)), '[]') into work
  from (
    select * from private.payment_work where next_try_at <= now() and attempts < 8
    order by next_try_at limit 20) w
  left join public.payment_customers c on c.user_id = w.customer_id
  left join public.cleaner_accounts a on a.cleaner_id = w.cleaner_id;
  update public.payments set attempts = attempts + 1, next_try_at = now() + interval '2 minutes'
  where id in (select (x ->> 'id')::uuid from jsonb_array_elements(work) x);
  update public.refunds set attempts = attempts + 1, next_try_at = now() + interval '2 minutes'
  where id in (select (x ->> 'id')::uuid from jsonb_array_elements(work) x);
  return work;
end;
$$;

-- p_result: op, ok, amount_cents, platform_cents, stripe_payment, stripe_account, error, and
-- refused when the bank said no, so that trying the same card again is pointless.
create function public.report_payment(p_id uuid, p_result jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  op text := p_result ->> 'op';
  ok boolean := (p_result ->> 'ok')::boolean;
  refused boolean := coalesce((p_result ->> 'refused')::boolean, false);
  amount integer := (p_result ->> 'amount_cents')::integer;
  p public.payments;
  r public.refunds;
begin
  if op = 'refund' then
    update public.refunds set
      status = case when ok then 'done' when refused then 'failed' else 'pending' end,
      last_error = p_result ->> 'error'
    where id = p_id and status = 'pending' returning * into r;
    if ok and found then
      update public.payments set refunded_cents = refunded_cents + r.amount_cents
      where id = r.payment_id returning * into p;
      perform private.queue_message(
        (select customer_id from public.bookings where id = p.booking_id), 'customer', 'refunded',
        p.booking_id, jsonb_build_object('refund_cents', r.amount_cents));
    end if;
    return;
  end if;

  update public.payments set
    status = case
      when not ok then case when refused and status = 'pending' then 'failed' else status end
      when op = 'hold' then 'held' when op = 'release' then 'released' else 'captured' end,
    captured_cents = case when ok and op in ('capture', 'charge') then amount else captured_cents end,
    platform_cents = case when ok and op = 'capture'
      then (p_result ->> 'platform_cents')::integer else platform_cents end,
    stripe_payment = coalesce(p_result ->> 'stripe_payment', stripe_payment),
    stripe_account = coalesce(p_result ->> 'stripe_account', stripe_account),
    attempts = case when ok then 0 else attempts end,
    next_try_at = case when ok then now() else next_try_at end,
    last_error = p_result ->> 'error'
  where id = p_id and status in ('pending', 'held') returning * into p;
  if not found then
    return;
  end if;
  if p.status = 'failed' and p.kind <> 'tip' then
    perform private.queue_message(
      (select customer_id from public.bookings where id = p.booking_id), 'customer',
      'card_declined', p.booking_id);
  elsif p.kind = 'tip' and p.status = 'captured' then
    perform private.queue_message(p.cleaner_id, 'cleaner', 'tip', p.booking_id,
      jsonb_build_object('tip_cents', p.amount_cents));
  end if;
end;
$$;

-- News from Stripe about a payment we already know.
create function public.payment_news(p_stripe_payment text, p_event text) returns void
language sql security definer set search_path = '' as $$
  update public.payments set
    disputed_at = case when p_event = 'disputed' then coalesce(disputed_at, now()) else disputed_at end,
    -- A hold that ran out. If it is still needed, plan_payments() asks for a new one.
    status = case when p_event = 'expired' and status = 'held' then 'released' else status end
  where stripe_payment = p_stripe_payment;
$$;

create function private.run_payments() returns void
language plpgsql security definer set search_path = '' as $$
declare
  url text;
  key text;
begin
  perform private.plan_payments();
  if not exists (
    select 1 from private.payment_work where next_try_at <= now() and attempts < 8) then
    return;
  end if;
  select decrypted_secret into url from vault.decrypted_secrets where name = 'run_payments_url';
  select decrypted_secret into key from vault.decrypted_secrets where name = 'send_messages_key';
  if url is not null and key is not null then
    perform net.http_post(url := url, body := '{}'::jsonb, timeout_milliseconds := 60000,
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-send-key', key));
  end if;
end;
$$;
select cron.schedule('run-payments', '10 seconds', 'select private.run_payments()');

-- -------------------------------------------------------- what people ask

create function public.get_my_card() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('brand', brand, 'last4', last4)
  from public.payment_customers where user_id = (select auth.uid()) and payment_method is not null;
$$;

-- 'none' before they start, 'started' while Stripe still needs something, then 'ready'.
create function public.get_my_payout_status() returns text
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case when ready then 'ready' else 'started' end
    from public.cleaner_accounts where cleaner_id = (select auth.uid())), 'none');
$$;

create function public.add_tip(p_booking uuid, p_cents integer) returns void
language plpgsql security definer set search_path = '' as $$
declare
  b public.bookings;
begin
  select * into b from public.bookings
  where id = p_booking and customer_id = (select auth.uid()) and status = 'finished'
    and payment_required for update;
  if not found or exists (
    select 1 from public.payments where booking_id = b.id and kind = 'tip' and status <> 'failed') then
    raise exception 'job_changed';
  end if;
  if b.finished_at < now() - interval '14 days' then
    raise exception 'too_late';
  end if;
  if p_cents is null or p_cents not between 100 and 20000 then
    raise exception 'value_out_of_range';
  end if;
  insert into public.payments (booking_id, cleaner_id, kind, amount_cents)
  values (b.id, b.cleaner_id, 'tip', p_cents);
end;
$$;

-- For the signed-in cleaner, by booking: is the money held or taken, and is there a tip?
create function public.get_job_payments() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(b.id, jsonb_build_object(
    'waiting', b.status in ('accepted', 'on_the_way', 'arrived') and not private.is_covered(b),
    'paid', exists (select 1 from public.payments p
      where p.booking_id = b.id and p.cleaner_id = b.cleaner_id and p.kind <> 'tip'
        and p.status = 'captured'),
    'tip_cents', coalesce((select p.captured_cents from public.payments p
      where p.booking_id = b.id and p.kind = 'tip' and p.status = 'captured'), 0))), '{}')
  from public.bookings b
  where b.cleaner_id = (select auth.uid()) and b.payment_required;
$$;

create function public.get_payments() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return (
    select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc), '[]') from (
      select p.id, p.booking_id, b.reference, p.kind, p.status, p.amount_cents, p.captured_cents,
        p.refunded_cents, p.platform_cents, p.disputed_at, p.created_at, p.last_error,
        p.attempts >= 8 as stuck,
        coalesce((select sum(r.amount_cents) from public.refunds r
          where r.payment_id = p.id and r.status = 'pending'), 0) as refund_pending_cents
      from public.payments p join public.bookings b on b.id = p.booking_id
      order by p.created_at desc limit 200) x);
end;
$$;

create function public.refund_payment(p_payment uuid, p_cents integer, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  p public.payments;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if coalesce(trim(p_reason), '') = '' then
    raise exception 'reason_required';
  end if;
  select * into p from public.payments where id = p_payment and status = 'captured' for update;
  if not found or p_cents is null or p_cents < 1 or p_cents > p.captured_cents - p.refunded_cents - (
    select coalesce(sum(amount_cents), 0) from public.refunds
    where payment_id = p.id and status = 'pending') then
    raise exception 'value_out_of_range';
  end if;
  insert into public.refunds (payment_id, amount_cents, reason, created_by)
  values (p.id, p_cents, trim(p_reason), (select auth.uid()));
end;
$$;

create function public.set_payment_mode(p_mode text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  old text;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select mode into old from public.payment_mode for update;
  update public.payment_mode set mode = p_mode where only_row;
  insert into public.change_history (changed_by, category_id, item, old_value, new_value)
  values ((select auth.uid()), 'home_cleaning', 'payments', old, p_mode);
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array['get_my_card()', 'get_my_payout_status()', 'add_tip(uuid, integer)',
    'get_job_payments()', 'get_payments()', 'refund_payment(uuid, integer, text)',
    'set_payment_mode(text)'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  foreach f in array array['take_payment_work()', 'report_payment(uuid, jsonb)',
    'payment_news(text, text)'] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end;
$$;
revoke execute on function private.plan_payments(), private.run_payments(), private.has_card(uuid),
  private.is_covered(public.bookings) from public, anon, authenticated;
