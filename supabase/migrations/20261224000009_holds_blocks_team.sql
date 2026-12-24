-- Payouts wait while a problem is open, owners can block a customer, and owners manage the admins.

-- ------------------------------------------------ payouts during a problem

alter table public.cleaner_accounts
  add column payouts_held boolean not null default false,
  add column attempts integer not null default 0,
  add column next_try_at timestamptz not null default now();

-- Reported by a customer about a visit that was paid, and not settled yet.
create function private.should_hold_payouts(p_cleaner uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.problems r join public.bookings b on b.id = r.booking_id
    where b.cleaner_id = p_cleaner and b.payment_required and r.kind in ('missed', 'damage')
      and r.resolved_at is null);
$$;

-- As before, and holding or releasing a cleaner's payouts.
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
where a.payouts_held <> private.should_hold_payouts(a.cleaner_id);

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
  return work;
end;
$$;

alter function public.report_payment(uuid, jsonb) rename to report_money;
alter function public.report_money(uuid, jsonb) set schema private;

create function public.report_payment(p_id uuid, p_result jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  op text := p_result ->> 'op';
begin
  if op not in ('hold_payouts', 'resume_payouts') then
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

create or replace function public.get_my_payout_status() returns text
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case when payouts_held then 'held' when ready then 'ready' else 'started' end
    from public.cleaner_accounts where cleaner_id = (select auth.uid())), 'none');
$$;

-- ----------------------------------------------------- blocked customers

-- The email stays after the account is deleted, so a new account does not undo the block.
create table private.blocked_customers (
  user_id uuid primary key,
  email text not null,
  reason text not null,
  blocked_at timestamptz not null default now(),
  blocked_by uuid
);
create index on private.blocked_customers (lower(email));

create or replace function private.require_account() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  address text;
begin
  select email into address from auth.users where id = new.customer_id;
  if not found then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if exists (
    select 1 from private.blocked_customers
    where user_id = new.customer_id or lower(email) = lower(address)) then
    raise exception 'account_blocked';
  end if;
  return new;
end;
$$;

-- Keeps visits already booked, and stops new ones. A null reason lifts the block.
create function public.block_customer(p_customer uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_reason is null then
    delete from private.blocked_customers where user_id = p_customer;
    return;
  end if;
  if trim(p_reason) = '' then
    raise exception 'reason_required';
  end if;
  insert into private.blocked_customers (user_id, email, reason, blocked_by)
  select id, email, trim(p_reason), (select auth.uid()) from auth.users where id = p_customer
  on conflict (user_id) do update set reason = excluded.reason;
  if not found then
    raise exception 'job_changed';
  end if;
  update public.repeat_plans set stopped_at = now()
  where customer_id = p_customer and stopped_at is null;
end;
$$;

create function public.get_blocked_customers() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return (select coalesce(jsonb_object_agg(user_id, reason), '{}') from private.blocked_customers);
end;
$$;

create function private.forget_old_blocks() returns void
language sql security definer set search_path = '' as $$
  delete from private.blocked_customers b
  where blocked_at < now() - interval '2 years'
    and not exists (select 1 from auth.users where id = b.user_id);
$$;
select cron.schedule('forget-old-blocks', '10 7 * * *', 'select private.forget_old_blocks()');

-- ----------------------------------------------------------------- team

-- Adds someone who has signed in to the admin site once, or changes what they may do.
create function public.save_admin(p_email text, p_role text, p_prices boolean, p_cleaners boolean)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  them uuid;
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select id into them from auth.users where lower(email) = lower(trim(p_email));
  if not found then
    raise exception 'no_such_user';
  end if;
  -- So that there is always an owner left.
  if them = (select auth.uid()) then
    raise exception 'not_yourself';
  end if;
  insert into public.admin_users (user_id, email, role, can_edit_prices, can_review_cleaners)
  select id, email, p_role, p_prices, p_cleaners from auth.users where id = them
  on conflict (user_id) do update set role = excluded.role,
    can_edit_prices = excluded.can_edit_prices, can_review_cleaners = excluded.can_review_cleaners;
end;
$$;

create function public.remove_admin(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_owner() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_user = (select auth.uid()) then
    raise exception 'not_yourself';
  end if;
  delete from public.admin_users where user_id = p_user;
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array['block_customer(uuid, text)', 'get_blocked_customers()',
    'save_admin(text, text, boolean, boolean)', 'remove_admin(uuid)'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end;
$$;
revoke execute on function public.report_payment(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.report_payment(uuid, jsonb) to service_role;
revoke execute on function private.report_money(uuid, jsonb), private.should_hold_payouts(uuid),
  private.forget_old_blocks() from public, anon, authenticated, service_role;
