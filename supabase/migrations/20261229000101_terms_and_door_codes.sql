-- What the terms and the privacy policy promise: a record of who accepted which version, and door
-- codes that do not stay.

create table public.terms_acceptances (
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('customer', 'cleaner')),
  version text not null check (version ~ '^[0-9.]{1,10}$'),
  language text not null check (language in ('en', 'fr')),
  accepted_at timestamptz not null default now(),
  primary key (user_id, kind, version)
);
alter table public.terms_acceptances enable row level security;
revoke all on public.terms_acceptances from anon, authenticated;
grant select on public.terms_acceptances to authenticated;
create policy "people read what they accepted" on public.terms_acceptances for select to authenticated
  using (user_id = (select auth.uid()));

-- The first yes to a version is the one that counts.
create function public.accept_terms(p_kind text, p_version text, p_language text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then
    raise exception 'sign_in_required' using errcode = '42501';
  end if;
  insert into public.terms_acceptances (user_id, kind, version, language)
  values ((select auth.uid()), p_kind, p_version, p_language) on conflict do nothing;
end;
$$;
revoke execute on function public.accept_terms(text, text, text) from public, anon;
grant execute on function public.accept_terms(text, text, text) to authenticated;

-- Once a day: door and lockbox codes go 7 days after the last planned visit. In a repeat plan that
-- goes on, the next visit counts as planned, even while the customer has not said yes to it.
create function private.forget_old_codes() returns void
language sql security definer set search_path = '' as $$
  with today as (select (now() at time zone 'America/Toronto')::date as day)
  delete from public.booking_access_codes a
  using public.bookings b, today
  where b.id = a.booking_id and today.day > 7 + greatest(b.visit_date, coalesce((
    select max(greatest(x.visit_date, case when p.stopped_at is null then
      (x.plan_date + case p.frequency when 'weekly' then interval '7 days'
        when 'biweekly' then interval '14 days' else interval '1 month' end)::date end))
    from public.bookings x join public.repeat_plans p on p.id = x.plan_id
    where x.plan_id = b.plan_id), b.visit_date));
$$;
revoke execute on function private.forget_old_codes() from public, anon, authenticated;
select cron.schedule('forget-old-codes', '30 7 * * *', 'select private.forget_old_codes()');

-- As before, but a home that needs a code is not booked again without one: the customer books anew
-- and types it.
create or replace function public.request_next_visit(p_plan uuid, p_date date) returns uuid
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
  if b.access_method in ('lockbox', 'door_code')
    and not exists (select 1 from public.booking_access_codes where booking_id = b.id) then
    raise exception 'access_code_required';
  end if;
  return private.book_next_visit(b);
end;
$$;

-- As before, with the customer's name, which the law wants on the copy of the contract.
create or replace function public.take_messages() returns jsonb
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
      'window_start', b.window_start, 'express', b.express, 'asap', b.asap, 'clean_type', b.clean_type,
      'bedrooms', b.bedrooms, 'bathrooms', b.bathrooms, 'frequency', b.frequency,
      'cleaner_name', (select display_name from public.cleaners x where x.user_id = b.cleaner_id),
      'cancellation_fee_cents', b.cancellation_fee_cents)
      -- Each side gets only its own money, and only the customer gets their address.
      || case o.app when 'customer' then jsonb_build_object(
        'contact_name', b.contact_name, 'street', b.street, 'unit', b.unit, 'quote', b.quote,
        'taxes', (select jsonb_agg(jsonb_build_object('code', t.code, 'name_en', t.name_en,
            'name_fr', t.name_fr, 'rate', t.rate))
          from public.province_taxes t join public.cities ci using (province)
          where ci.id = b.city_id),
        'late_cancel_fee_cents', b.late_cancel_fee_cents, 'free_cancel_hours', b.free_cancel_hours,
        'tax_numbers', (select jsonb_build_object('gst_hst', s.gst_hst_number, 'qst', s.qst_number)
          from public.tax_settings s))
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

-- As before, and the price is for the day of the visit, now that the day decides the tax.
create or replace function private.review_visit(p_customer uuid, p_day date, p_hour integer, p_asap boolean) returns uuid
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
    (public.quote_clean('toronto', 1, 1, 'standard', '{}', 'once', p_hour, p_asap, p_day) ->> 'total')::integer);
  perform private.act_as(null);
  return (made ->> 'id')::uuid;
end;
$$;
