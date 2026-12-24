-- Emails and phone notifications. Database changes put messages in private.outbox in the same
-- transaction, and the send-messages function delivers them, so none is lost or sent for a
-- change that did not happen. The words are in supabase/functions/_shared/messages.ts.

create table public.push_tokens (
  token text primary key check (token ~ '^Expo(nent)?PushToken\[[^\]]+\]$'),
  user_id uuid not null references auth.users (id) on delete cascade,
  app text not null check (app in ('customer', 'cleaner')),
  updated_at timestamptz not null default now()
);
create index on public.push_tokens (user_id, app);
alter table public.push_tokens enable row level security;
revoke all on public.push_tokens from anon, authenticated;

-- A phone belongs to whoever signed in on it last.
create function public.save_push_token(p_token text, p_app text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  insert into public.push_tokens (token, user_id, app) values (p_token, (select auth.uid()), p_app)
  on conflict (token) do update set user_id = excluded.user_id, app = excluded.app, updated_at = now();
end;
$$;

create function public.remove_push_token(p_token text) returns void
language sql security definer set search_path = '' as $$
  delete from public.push_tokens where token = p_token and user_id = (select auth.uid());
$$;

create table private.outbox (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  user_id uuid not null references auth.users (id) on delete cascade,
  app text not null check (app in ('customer', 'cleaner')),
  kind text not null,
  booking_id uuid references public.bookings (id) on delete cascade,
  data jsonb not null default '{}',
  attempts smallint not null default 0,
  next_try_at timestamptz not null default now(),
  sent_at timestamptz,
  last_error text
);
create index on private.outbox (next_try_at) where sent_at is null;

create function private.queue_message(
  p_user uuid, p_app text, p_kind text, p_booking uuid default null, p_data jsonb default '{}'
) returns void
language sql security definer set search_path = '' as $$
  insert into private.outbox (user_id, app, kind, booking_id, data)
  select p_user, p_app, p_kind, p_booking, p_data where p_user is not null;
$$;

create function private.queue_booking_message() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  b public.bookings;
begin
  select * into b from public.bookings where id = new.booking_id;
  if new.kind in ('requested', 'repeat_booked', 'accepted', 'no_match', 'on_the_way', 'arrived', 'in_progress',
    'finished', 'cleaner_cancelled', 'cleaner_paused', 'no_access', 'cleaner_left', 'cancelled',
    'payment_failed', 'price_requested') then
    perform private.queue_message(b.customer_id, 'customer',
      case new.kind when 'cleaner_paused' then 'cleaner_cancelled' else new.kind end, b.id,
      case when new.kind = 'price_requested' then (
        select jsonb_build_object('extra_cents', r.extra_cents, 'reason', r.reason)
        from public.price_requests r where r.booking_id = b.id order by r.created_at desc limit 1)
      else '{}' end);
  end if;
  if new.kind in ('cancelled', 'payment_failed', 'price_approved', 'price_declined', 'confirmed') then
    perform private.queue_message(b.cleaner_id, 'cleaner', 'job_' || new.kind, b.id);
  end if;
  return null;
end;
$$;
create trigger queue_booking_message after insert on public.booking_events
  for each row execute function private.queue_booking_message();

create function private.queue_offer_message() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.queue_message(new.cleaner_id, 'cleaner', 'new_offer', new.booking_id);
  return null;
end;
$$;
create trigger queue_offer_message after insert on public.offers
  for each row execute function private.queue_offer_message();
create trigger queue_reopened_offer_message after update of status on public.offers
  for each row when (new.status = 'open' and old.status <> 'open')
  execute function private.queue_offer_message();

create function private.queue_cleaner_message() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform private.queue_message(new.user_id, 'cleaner', 'welcome');
  elsif new.status <> old.status then
    perform private.queue_message(new.user_id, 'cleaner',
      case new.status when 'draft' then 'sent_back' else new.status end, null,
      jsonb_build_object('note', new.decision_note));
  end if;
  return null;
end;
$$;
create trigger queue_cleaner_message after insert or update of status on public.cleaners
  for each row execute function private.queue_cleaner_message();

create function private.queue_document_message() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.queue_message(new.cleaner_id, 'cleaner', 'document_rejected', null,
    jsonb_build_object('document', new.kind, 'note', new.note));
  return null;
end;
$$;
create trigger queue_document_message after update of status on public.cleaner_documents
  for each row when (new.status = 'rejected' and old.status <> 'rejected')
  execute function private.queue_document_message();

create function private.queue_problem_message() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.kind <> 'left' and tg_op = 'INSERT' then
    perform private.queue_message(new.reported_by, 'customer', 'problem_received', new.booking_id);
  elsif new.kind <> 'left' and new.resolved_at is not null and old.resolved_at is null then
    perform private.queue_message(new.reported_by, 'customer', 'problem_answered', new.booking_id,
      jsonb_build_object('answer', new.resolution));
  end if;
  return null;
end;
$$;
create trigger queue_problem_message after insert or update on public.problems
  for each row execute function private.queue_problem_message();

-- Once a day: visits tomorrow, and insurance that ends within 30 days.
create function private.queue_reminders() returns void
language plpgsql security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'America/Toronto')::date;
begin
  perform private.queue_message(b.customer_id, 'customer', 'reminder', b.id),
    private.queue_message(b.cleaner_id, 'cleaner', 'job_reminder', b.id)
  from public.bookings b where b.status = 'accepted' and b.visit_date = today + 1;

  perform private.queue_message(c.user_id, 'cleaner', 'insurance_ending', null,
    jsonb_build_object('date', d.expires_on))
  from public.cleaners c
  cross join lateral (
    select expires_on, status from public.cleaner_documents
    where cleaner_id = c.user_id and kind = 'insurance' order by uploaded_at desc limit 1) d
  where c.status = 'approved' and d.status = 'approved' and d.expires_on in (today + 30, today + 7);
end;
$$;

-- ------------------------------------------------- for the send-messages function only

-- Takes up to 20 messages with everything needed to write them. A message that is not reported
-- back as sent is taken again later, up to 6 times over about a day.
create function public.take_messages() returns jsonb
language sql volatile security definer set search_path = '' as $$
  with taken as (
    update private.outbox set attempts = attempts + 1,
      next_try_at = now() + interval '1 minute' * power(4, attempts)
    where id in (
      select id from private.outbox
      where sent_at is null and attempts < 6 and next_try_at <= now()
      order by created_at limit 20 for update skip locked)
    returning *
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', o.id, 'kind', o.kind, 'app', o.app, 'data', o.data, 'created_at', o.created_at,
    'email', u.email,
    'language', coalesce(case o.app when 'cleaner' then c.language else b.language end, 'en'),
    'push_tokens', array(
      select token from public.push_tokens p where p.user_id = o.user_id and p.app = o.app),
    'booking', case when b.id is not null then jsonb_build_object(
      'id', b.id, 'reference', b.reference, 'visit_date', b.visit_date,
      'window_start', b.window_start, 'clean_type', b.clean_type,
      'bedrooms', b.bedrooms, 'bathrooms', b.bathrooms, 'frequency', b.frequency,
      'cleaner_name', (select display_name from public.cleaners x where x.user_id = b.cleaner_id),
      'cancellation_fee_cents', b.cancellation_fee_cents)
      -- Each side gets only its own money, and only the customer gets their address.
      || case o.app when 'customer' then jsonb_build_object(
        'street', b.street, 'unit', b.unit, 'quote', b.quote,
        'taxes', (select jsonb_agg(jsonb_build_object('code', t.code, 'name_en', t.name_en,
            'name_fr', t.name_fr, 'rate', t.rate))
          from public.province_taxes t join public.cities ci using (province)
          where ci.id = b.city_id),
        'late_cancel_fee_cents', b.late_cancel_fee_cents, 'free_cancel_hours', b.free_cancel_hours)
      else jsonb_build_object('pay_cents', b.pay_cents,
        'area_en', a.name_en, 'area_fr', a.name_fr,
        'late_cancel_cleaner_share_cents', b.late_cancel_cleaner_share_cents) end
    end) order by o.created_at), '[]')
  from taken o
  join auth.users u on u.id = o.user_id
  left join public.cleaners c on c.user_id = o.user_id
  left join public.bookings b on b.id = o.booking_id
  left join public.service_areas a on a.id = private.area_for_postal_code(b.postal_code);
$$;

create function public.report_message(p_id uuid, p_error text, p_dead_tokens text[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update private.outbox set last_error = p_error,
    sent_at = case when p_error is null then now() end
  where id = p_id;
  delete from public.push_tokens where token = any (p_dead_tokens);
end;
$$;

revoke execute on function public.save_push_token(text, text), public.remove_push_token(text),
  public.take_messages(), public.report_message(uuid, text, text[]) from public, anon, authenticated;
grant execute on function public.save_push_token(text, text), public.remove_push_token(text)
  to authenticated;
grant execute on function public.take_messages(), public.report_message(uuid, text, text[])
  to service_role;
revoke all on private.outbox from public, anon, authenticated;
revoke execute on function
  private.queue_message(uuid, text, text, uuid, jsonb), private.queue_reminders()
from public, anon, authenticated;

-- ------------------------------------------------------------------- schedule

create extension if not exists pg_net;

-- The address and key are Vault secrets, set once per project (see README). Without them, messages
-- wait in the outbox.
create function private.send_messages() returns void
language plpgsql security definer set search_path = '' as $$
declare
  url text;
  key text;
begin
  if not exists (
    select 1 from private.outbox where sent_at is null and attempts < 6 and next_try_at <= now()) then
    return;
  end if;
  select decrypted_secret into url from vault.decrypted_secrets where name = 'send_messages_url';
  select decrypted_secret into key from vault.decrypted_secrets where name = 'send_messages_key';
  if url is not null and key is not null then
    perform net.http_post(url := url, body := '{}'::jsonb, timeout_milliseconds := 30000,
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-send-key', key));
  end if;
end;
$$;
revoke execute on function private.send_messages() from public, anon, authenticated;

select cron.schedule('send-messages', '10 seconds', 'select private.send_messages()');
-- 22:00 UTC is late afternoon in Toronto all year.
select cron.schedule('queue-reminders', '0 22 * * *', 'select private.queue_reminders()');
select cron.schedule('clear-old-messages', '0 8 * * *',
  $$delete from private.outbox where created_at < now() - interval '90 days'$$);
