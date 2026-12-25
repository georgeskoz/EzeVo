-- Accounting: what EzeVo earned, what it spent, and the sales tax it owes, by province.
--
-- Income is never typed in. It is worked out from payments and refunds, so it always agrees with
-- them. Only expenses, tax payments and the tax settings are entered by a person.
-- The tax on a clean follows the home that is cleaned (its city's province), as the Canada Revenue
-- Agency asks for services on real property, and not where the customer or the cleaner lives.

-- ------------------------------------------------------------- who may look

alter table public.admin_users add column can_keep_books boolean not null default false;

create function private.can_keep_books() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.admin_users
    where user_id = (select auth.uid()) and (role = 'owner' or can_keep_books));
$$;

-- As before, with the right to keep the books.
drop function public.save_admin(text, text, boolean, boolean);
create function public.save_admin(
  p_email text, p_role text, p_prices boolean, p_cleaners boolean, p_books boolean default false
) returns void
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
  insert into public.admin_users
    (user_id, email, role, can_edit_prices, can_review_cleaners, can_keep_books)
  select id, email, p_role, p_prices, p_cleaners, p_books from auth.users where id = them
  on conflict (user_id) do update set role = excluded.role,
    can_edit_prices = excluded.can_edit_prices, can_review_cleaners = excluded.can_review_cleaners,
    can_keep_books = excluded.can_keep_books;
end;
$$;

-- ----------------------------------------------------------- dates and mode

-- Every payment so far is a test. The migration that allows real charges must set this to true
-- for them, or the books will leave them out.
alter table public.payments
  add column live boolean not null default false,
  add column captured_at timestamptz;
alter table public.refunds add column done_at timestamptz;
update public.payments set captured_at = created_at where status = 'captured';
update public.refunds set done_at = created_at where status = 'done';

create function private.note_captured() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status = 'captured' then
    new.captured_at := coalesce(new.captured_at, now());
  end if;
  return new;
end;
$$;
create trigger note_captured before insert or update of status on public.payments
  for each row execute function private.note_captured();

create function private.note_refunded() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status = 'done' then
    new.done_at := coalesce(new.done_at, now());
  end if;
  return new;
end;
$$;
create trigger note_refunded before insert or update of status on public.refunds
  for each row execute function private.note_refunded();

-- ----------------------------------------------------- what a person enters

create table public.tax_settings (
  only_row boolean primary key default true check (only_row),
  -- Tax paid on expenses can be claimed back from this day on.
  gst_hst_number text check (length(gst_hst_number) between 1 and 40),
  gst_hst_since date,
  qst_number text check (length(qst_number) between 1 and 40),
  qst_since date,
  -- The company's own income tax rate, for an estimate. Null until someone enters it.
  income_tax_bps integer check (income_tax_bps between 0 and 6000)
);
insert into public.tax_settings default values;

-- Nothing here is ever changed or deleted: a correction voids one row and adds another, because
-- tax records have to be kept for years.
create table public.expenses (
  id uuid primary key,
  paid_on date not null,
  vendor text not null check (length(vendor) between 1 and 120),
  category text not null check (category in
    ('software', 'payment_fees', 'marketing', 'insurance', 'professional', 'staff', 'phone',
     'office', 'equipment', 'travel', 'meals', 'licences', 'losses', 'other',
     -- Money sent to the government. It settles a debt, so it is not a cost.
     'tax_gst_hst', 'tax_qst', 'tax_income')),
  -- Null is for the whole business.
  province text check (province in ('ON', 'QC')),
  -- With taxes. Below zero is money that came back.
  total_cents integer not null check (total_cents <> 0),
  gst_hst_cents integer not null default 0,
  qst_cents integer not null default 0,
  note text check (length(note) <= 500),
  receipt_path text,
  created_by uuid,
  created_at timestamptz not null default now(),
  voided_by uuid,
  voided_at timestamptz,
  replaced_by uuid references public.expenses (id),
  check (sign(gst_hst_cents) in (0, sign(total_cents)) and sign(qst_cents) in (0, sign(total_cents))),
  check (abs(gst_hst_cents::bigint) + abs(qst_cents::bigint) < abs(total_cents::bigint)),
  check (category not like 'tax\_%' or (gst_hst_cents = 0 and qst_cents = 0 and province is null))
);
create index on public.expenses (paid_on);

alter table public.tax_settings enable row level security;
alter table public.expenses enable row level security;
revoke all on public.tax_settings, public.expenses from anon, authenticated;
grant select on public.tax_settings, public.expenses to authenticated;
create policy "bookkeepers read the tax settings" on public.tax_settings for select to authenticated
  using ((select private.can_keep_books()));
create policy "bookkeepers read expenses" on public.expenses for select to authenticated
  using ((select private.can_keep_books()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('receipts', 'receipts', false, 10485760,
  array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/pdf']);
create policy "bookkeepers add receipts" on storage.objects for insert to authenticated
  with check (bucket_id = 'receipts' and (select private.can_keep_books()));
create policy "bookkeepers see receipts" on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and (select private.can_keep_books()));

-- p.id is chosen by the page, so sending the form twice adds one expense.
-- p_replaces: the expense this one corrects.
create function public.save_expense(p jsonb, p_replaces uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  receipt text := nullif(p ->> 'receipt_path', '');
begin
  if not private.can_keep_books() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if exists (select 1 from public.expenses where id = (p ->> 'id')::uuid) then
    return;
  end if;
  if (p ->> 'paid_on')::date > (now() at time zone 'America/Toronto')::date then
    raise exception 'value_out_of_range';
  end if;
  if receipt is not null and not exists (
    select 1 from storage.objects where bucket_id = 'receipts' and name = receipt) then
    raise exception 'photo_missing';
  end if;
  insert into public.expenses (id, paid_on, vendor, category, province, total_cents,
    gst_hst_cents, qst_cents, note, receipt_path, created_by)
  values ((p ->> 'id')::uuid, (p ->> 'paid_on')::date, trim(p ->> 'vendor'), p ->> 'category',
    nullif(p ->> 'province', ''), (p ->> 'total_cents')::integer,
    coalesce((p ->> 'gst_hst_cents')::integer, 0), coalesce((p ->> 'qst_cents')::integer, 0),
    nullif(trim(p ->> 'note'), ''), receipt, (select auth.uid()));
  if p_replaces is not null then
    update public.expenses
    set voided_at = now(), voided_by = (select auth.uid()), replaced_by = (p ->> 'id')::uuid
    where id = p_replaces and voided_at is null;
    if not found then
      raise exception 'job_changed';
    end if;
  end if;
exception when check_violation or not_null_violation then
  raise exception 'value_out_of_range';
end;
$$;

create function public.void_expense(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.can_keep_books() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  update public.expenses set voided_at = now(), voided_by = (select auth.uid())
  where id = p_id and voided_at is null;
end;
$$;

create function public.save_tax_settings(p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.can_keep_books() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  update public.tax_settings set
    gst_hst_number = nullif(trim(p ->> 'gst_hst_number'), ''),
    gst_hst_since = nullif(p ->> 'gst_hst_since', '')::date,
    qst_number = nullif(trim(p ->> 'qst_number'), ''),
    qst_since = nullif(p ->> 'qst_since', '')::date,
    income_tax_bps = (p ->> 'income_tax_bps')::integer
  where only_row;
exception when check_violation then
  raise exception 'value_out_of_range';
end;
$$;

-- ---------------------------------------------------------------- the books

-- Only half of the tax on meals and entertainment can be claimed back.
create function private.claimable(p_category text, p_cents integer) returns integer
language sql immutable set search_path = '' as $$
  select case when p_category = 'meals' then trunc(p_cents / 2.0)::integer else p_cents end;
$$;

-- One row for each time money moved. For income: total = gst_hst + qst + cleaner + net, and net is
-- EzeVo's share, after any promotion. For an expense: total = gst_hst + qst + net, where the taxes
-- are only what can be claimed back, and net is the cost. Tips are the cleaner's, so they are not here.
create function private.book_entries(p_test boolean) returns table (
  id uuid, day date, kind text, label text, category text, province text, total integer,
  gst_hst integer, qst integer, cleaner integer, net integer, note text, receipt_path text
)
language sql stable security definer set search_path = '' as $$
  with paid as (
    select p.id, p.kind, b.reference, c.province, p.captured_at, p.captured_cents as total,
      p.platform_cents as platform,
      -- A late-cancellation fee includes the tax, in the same proportion as the price.
      round(t.gst_hst::numeric * p.captured_cents / b.total_cents) as gst_hst,
      round(t.qst::numeric * p.captured_cents / b.total_cents) as qst
    from public.payments p
    join public.bookings b on b.id = p.booking_id
    join public.cities c on c.id = b.city_id
    cross join lateral (
      select coalesce(sum((x ->> 'cents')::integer) filter (where x ->> 'code' <> 'qst'), 0) as gst_hst,
        coalesce(sum((x ->> 'cents')::integer) filter (where x ->> 'code' = 'qst'), 0) as qst
      from jsonb_array_elements(b.quote -> 'taxes') x) t
    where p.status = 'captured' and p.kind <> 'tip' and p.captured_cents > 0 and (p.live or p_test)
  ),
  -- Each side gives back its part. Counting from the running total makes the parts of several
  -- refunds add up to the whole, to the cent.
  given_back as (
    select r.id, r.done_at, r.reason, r.amount_cents, paid.reference, paid.province, paid.total,
      paid.platform, paid.gst_hst, paid.qst,
      sum(r.amount_cents) over (partition by r.payment_id order by r.done_at, r.id) as upto
    from public.refunds r join paid on paid.id = r.payment_id
    where r.status = 'done'
  ),
  income as (
    select id, captured_at as at, kind, reference, province, total, gst_hst, qst, platform,
      null::text as note
    from paid
    union all
    select g.id, g.done_at, 'refund', g.reference, g.province, -g.amount_cents,
      round(g.gst_hst * (g.upto - g.amount_cents) / g.total) - round(g.gst_hst * g.upto / g.total),
      round(g.qst * (g.upto - g.amount_cents) / g.total) - round(g.qst * g.upto / g.total),
      round(g.platform::numeric * (g.upto - g.amount_cents) / g.total)
        - round(g.platform::numeric * g.upto / g.total),
      g.reason
    from given_back g
  ),
  spent as (
    select e.*,
      case when e.paid_on >= s.gst_hst_since then private.claimable(e.category, e.gst_hst_cents) else 0 end as g,
      case when e.paid_on >= s.qst_since then private.claimable(e.category, e.qst_cents) else 0 end as q
    from public.expenses e cross join public.tax_settings s
    where e.voided_at is null
  )
  select id, (at at time zone 'America/Toronto')::date, kind, reference, null, province,
    total::integer, gst_hst::integer, qst::integer, (total - platform)::integer,
    (platform - gst_hst - qst)::integer, note, null
  from income
  union all
  select id, paid_on, case when category like 'tax\_%' then 'tax_payment' else 'expense' end,
    vendor, category, province, total_cents, g, q, 0, total_cents - g - q, note, receipt_path
  from spent;
$$;

-- owed: the sales tax still to send at the end of p_to, counted from the very first day.
-- Below zero, the government owes it to EzeVo.
create function public.get_books(p_from date, p_to date, p_test boolean default false) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.can_keep_books() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return (
    with e as materialized (select * from private.book_entries(p_test) where day <= p_to)
    select jsonb_build_object(
      'entries', coalesce(jsonb_agg(to_jsonb(e) order by day desc, kind, label, id)
        filter (where day >= p_from), '[]'),
      'owed', jsonb_build_object(
        'gst_hst', coalesce(sum(case kind when 'expense' then -gst_hst
          when 'tax_payment' then case when category = 'tax_gst_hst' then -total else 0 end
          else gst_hst end), 0),
        'qst', coalesce(sum(case kind when 'expense' then -qst
          when 'tax_payment' then case when category = 'tax_qst' then -total else 0 end
          else qst end), 0)))
    from e);
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array['save_admin(text, text, boolean, boolean, boolean)',
    'save_expense(jsonb, uuid)', 'void_expense(uuid)', 'save_tax_settings(jsonb)',
    'get_books(date, date, boolean)'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end;
$$;
revoke execute on function private.book_entries(boolean), private.claimable(text, integer),
  private.note_captured(), private.note_refunded() from public, anon, authenticated;
