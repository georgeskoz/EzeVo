-- Asked for by the owner: the money waits on the customer's card until the job is done, then goes to
-- EzeVo's own Stripe balance, and every Monday each cleaner is sent their part of the week before.
-- Test mode only, as before. EzeVo now holds the cleaners' part for up to a week, which a payments
-- lawyer has to agree to before real charges.
--
-- What marks such a payment is an empty stripe_account. The earlier way, straight into the cleaner's
-- own account, still works: see ROUTE in functions/_shared/stripe.ts.

create table private.payout_runs (
  week date primary key,
  run_at timestamptz not null default now()
);

-- One for each cleaner and Monday. live is false for test money.
create table private.payouts (
  id uuid primary key default gen_random_uuid(),
  cleaner_id uuid not null references public.cleaners (user_id),
  week date not null,
  amount_cents integer not null check (amount_cents > 0),
  live boolean not null,
  created_at timestamptz not null default now(),
  -- When Stripe had taken all of it.
  sent_at timestamptz,
  unique (cleaner_id, week)
);

-- What a payout is made of. Below zero, it takes back a part of a refund made after the visit was
-- paid out. Stripe is asked for one transfer for each visit, so that the money is always there.
create table private.payout_items (
  id uuid primary key default gen_random_uuid(),
  payout_id uuid not null references private.payouts (id),
  payment_id uuid not null references public.payments (id),
  amount_cents integer not null check (amount_cents <> 0),
  -- What is sent for this visit: less than amount_cents when it makes up for one below zero.
  transfer_cents integer not null check (transfer_cents between 0 and greatest(amount_cents, 0)),
  stripe_transfer text unique,
  attempts integer not null default 0,
  next_try_at timestamptz not null default now(),
  last_error text,
  unique (payout_id, payment_id)
);
create index on private.payout_items (payment_id);
alter table private.payout_runs enable row level security;
alter table private.payouts enable row level security;
alter table private.payout_items enable row level security;

-- The latest Monday, 9 AM in Toronto, that has passed.
create function private.payout_week() returns date
language sql stable set search_path = '' as $$
  select date_trunc('week', (now() at time zone 'America/Toronto') - interval '9 hours')::date;
$$;

-- What each payment still owes its cleaner. A refund lowers it in the same proportion as in the
-- books, and below zero the cleaner was paid too much. waiting says why it is not sent yet.
create view private.cleaner_dues as
select d.*, case
    when exists (
      select 1 from public.problems r
      where r.booking_id = d.booking_id and r.kind in ('missed', 'damage') and r.resolved_at is null)
      then 'report'
    when d.disputed_at is not null then 'dispute'
    when exists (
      select 1 from public.refunds r where r.payment_id = d.payment_id and r.status = 'pending')
      then 'refund'
  end as waiting
from (
  select p.id as payment_id, p.booking_id, p.cleaner_id, p.captured_at, p.live, p.disputed_at,
    p.captured_cents - p.refunded_cents
      - (p.platform_cents - round(p.platform_cents::numeric * p.refunded_cents / p.captured_cents)::integer)
      - coalesce((select sum(i.amount_cents) from private.payout_items i where i.payment_id = p.id), 0)::integer
      as cents
  from public.payments p
  where p.status = 'captured' and p.stripe_account is null and p.captured_cents > 0) d
where d.cents <> 0;

-- Once for each week. Whoever is owed nothing, or less than nothing, or has no bank details yet, is
-- looked at again the next Monday.
create function private.make_payouts(p_week date) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c record;
  payout uuid;
begin
  insert into private.payout_runs (week) values (p_week) on conflict do nothing;
  if not found then
    return;
  end if;
  for c in
    select d.cleaner_id, sum(d.cents)::integer as due, bool_and(d.live) as live,
      (-coalesce(sum(d.cents) filter (where d.cents < 0), 0))::integer as too_much
    from private.cleaner_dues d
    join public.cleaner_accounts a on a.cleaner_id = d.cleaner_id and a.ready
    where d.cents < 0
      or (d.waiting is null and d.captured_at < p_week::timestamp at time zone 'America/Toronto')
    group by d.cleaner_id having sum(d.cents) > 0
  loop
    insert into private.payouts (cleaner_id, week, amount_cents, live)
    values (c.cleaner_id, p_week, c.due, c.live) returning id into payout;
    insert into private.payout_items (payout_id, payment_id, amount_cents, transfer_cents)
    select payout, x.payment_id, x.cents, case when x.cents < 0 then 0
      else x.cents - least(x.cents, greatest(0, c.too_much - x.before)) end
    from (
      select d.payment_id, d.cents, coalesce(sum(greatest(d.cents, 0)) over (
        order by d.captured_at, d.payment_id rows between unbounded preceding and 1 preceding), 0) as before
      from private.cleaner_dues d
      where d.cleaner_id = c.cleaner_id and (d.cents < 0
        or (d.waiting is null and d.captured_at < p_week::timestamp at time zone 'America/Toronto'))) x;
  end loop;
end;
$$;

-- As before, but Stripe only has to hold back what is already in the cleaner's own account.
create or replace function private.should_hold_payouts(p_cleaner uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.problems r join public.bookings b on b.id = r.booking_id
    where b.cleaner_id = p_cleaner and b.payment_required and r.kind in ('missed', 'damage')
      and r.resolved_at is null and exists (
        select 1 from public.payments p where p.booking_id = b.id and p.stripe_account is not null));
$$;

-- As before, and sending the cleaners their part.
create or replace view private.payment_work as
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
where r.status = 'pending'
union all
select a.cleaner_id, 'payouts', a.cleaner_id, null, null,
  case when a.payouts_held then 'resume_payouts' else 'hold_payouts' end, 0, 0,
  null, null, a.attempts, a.next_try_at
from public.cleaner_accounts a
where a.payouts_held <> private.should_hold_payouts(a.cleaner_id)
union all
select i.id, p.kind, o.cleaner_id, null, b.reference, 'transfer', i.transfer_cents, 0,
  p.stripe_payment, null, i.attempts, i.next_try_at
from private.payout_items i
join private.payouts o on o.id = i.payout_id
join public.payments p on p.id = i.payment_id
join public.bookings b on b.id = p.booking_id
where i.transfer_cents > 0 and i.stripe_transfer is null;

create or replace function public.take_payment_work() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  work jsonb;
  ids uuid[];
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
  ids := array(select (x ->> 'id')::uuid from jsonb_array_elements(work) x);
  update public.payments set attempts = attempts + 1, next_try_at = now() + interval '2 minutes'
  where id = any (ids);
  update public.refunds set attempts = attempts + 1, next_try_at = now() + interval '2 minutes'
  where id = any (ids);
  update public.cleaner_accounts set attempts = attempts + 1, next_try_at = now() + interval '2 minutes'
  where cleaner_id = any (ids);
  update private.payout_items set attempts = attempts + 1, next_try_at = now() + interval '1 hour' * (attempts + 1)
  where id = any (ids);
  return work;
end;
$$;

create or replace function public.report_payment(p_id uuid, p_result jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  op text := p_result ->> 'op';
  o private.payouts;
begin
  if op = 'transfer' then
    -- Answers arrive side by side. One at a time, so that the last one sees that all are in.
    perform 1 from private.payouts
    where id = (select payout_id from private.payout_items where id = p_id) for update;
    update private.payout_items set stripe_transfer = p_result ->> 'stripe_transfer',
      last_error = p_result ->> 'error'
    where id = p_id and stripe_transfer is null;
    if found and (p_result ->> 'ok')::boolean then
      update private.payouts set sent_at = now()
      where id = (select payout_id from private.payout_items where id = p_id) and sent_at is null
        and not exists (
          select 1 from private.payout_items i
          where i.payout_id = payouts.id and i.transfer_cents > 0 and i.stripe_transfer is null)
      returning * into o;
      if found then
        perform private.queue_message(o.cleaner_id, 'cleaner', 'payout_sent', null,
          jsonb_build_object('payout_cents', o.amount_cents));
      end if;
    end if;
  elsif op not in ('hold_payouts', 'resume_payouts') then
    perform private.report_money(p_id, p_result);
  elsif (p_result ->> 'ok')::boolean then
    update public.cleaner_accounts
    set payouts_held = (op = 'hold_payouts'), attempts = 0, next_try_at = now()
    where cleaner_id = p_id and payouts_held <> (op = 'hold_payouts');
    if found then
      perform private.queue_message(p_id, 'cleaner',
        case op when 'hold_payouts' then 'payouts_held' else 'payouts_resumed' end);
    end if;
  end if;
end;
$$;

-- As before, and a dispute that EzeVo won is over.
create or replace function public.payment_news(p_stripe_payment text, p_event text) returns void
language sql security definer set search_path = '' as $$
  update public.payments set
    disputed_at = case p_event when 'disputed' then coalesce(disputed_at, now())
      when 'dispute_won' then null else disputed_at end,
    -- A hold that ran out. If it is still needed, plan_payments() asks for a new one.
    status = case when p_event = 'expired' and status = 'held' then 'released' else status end
  where stripe_payment = p_stripe_payment;
$$;

create or replace function private.run_payments() returns void
language plpgsql security definer set search_path = '' as $$
declare
  url text;
  key text;
begin
  perform private.plan_payments();
  perform private.make_payouts(private.payout_week());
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

-- Nobody closes their account while we owe them.
create function private.pay_before_closing() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from private.cleaner_dues where cleaner_id = new.user_id and cents > 0)
    or exists (select 1 from private.payouts where cleaner_id = new.user_id and sent_at is null) then
    raise exception 'account_busy';
  end if;
  return new;
end;
$$;
create trigger pay_before_closing before update of status on public.cleaners
  for each row when (new.status = 'closed' and old.status <> 'closed')
  execute function private.pay_before_closing();

-- For the signed-in cleaner: what comes next Monday, what waits for a report, and what was sent.
create function public.get_my_payouts() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'next_day', private.payout_week() + 7,
    'next_cents', greatest(0, coalesce((select sum(cents) from private.cleaner_dues
      where cleaner_id = (select auth.uid()) and (cents < 0 or waiting is null)), 0)),
    'waiting_cents', coalesce((select sum(cents) from private.cleaner_dues
      where cleaner_id = (select auth.uid()) and cents > 0 and waiting is not null), 0),
    'payouts', coalesce((select jsonb_agg(to_jsonb(x) order by x.week desc) from (
      select id, week, amount_cents, sent_at from private.payouts
      where cleaner_id = (select auth.uid()) order by week desc limit 26) x), '[]'));
$$;

create function public.get_payouts() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.can('payments', 'see') then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'next_day', private.payout_week() + 7,
    'owed_cents', coalesce((select sum(cents) from private.cleaner_dues), 0),
    'waiting_cents', coalesce((select sum(cents) from private.cleaner_dues
      where cents > 0 and waiting is not null), 0),
    'payouts', coalesce((select jsonb_agg(to_jsonb(x) order by x.week desc, x.cleaner) from (
      select o.id, o.week, coalesce(c.display_name, c.email) as cleaner, o.amount_cents, o.sent_at,
        (select count(*) from private.payout_items i where i.payout_id = o.id and i.amount_cents > 0) as visits,
        o.sent_at is null and exists (select 1 from private.payout_items i
          where i.payout_id = o.id and i.stripe_transfer is null and i.attempts >= 8) as stuck,
        (select max(i.last_error) from private.payout_items i where i.payout_id = o.id
          and i.stripe_transfer is null) as last_error
      from private.payouts o join public.cleaners c on c.user_id = o.cleaner_id
      order by o.week desc limit 200) x), '[]'));
end;
$$;

create function public.retry_payout(p_payout uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.can('payments', 'change') then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  update private.payout_items set attempts = 0, next_try_at = now()
  where payout_id = p_payout and stripe_transfer is null and transfer_cents > 0;
end;
$$;

revoke execute on function private.payout_week(), private.make_payouts(date),
  private.pay_before_closing() from public, anon, authenticated;
revoke execute on function public.get_my_payouts(), public.get_payouts(), public.retry_payout(uuid)
  from public, anon;
grant execute on function public.get_my_payouts(), public.get_payouts(), public.retry_payout(uuid)
  to authenticated;
