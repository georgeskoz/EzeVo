-- Deleting an account from inside the apps, and deleting identity documents that are no longer
-- needed. What must be kept, such as amounts and dates, is kept without the person's details.

-- ------------------------------------------------ files and card records

-- Files are deleted through the storage service, and cards at Stripe, so both wait here for the
-- clean-up function.
create table private.clean_ups (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('booking-photos', 'job-photos', 'cleaner-documents', 'stripe_customer')),
  name text not null,
  attempts integer not null default 0,
  next_try_at timestamptz not null default now(),
  unique (kind, name)
);
create index on private.clean_ups (next_try_at);

create function public.take_clean_ups() returns jsonb
language sql security definer set search_path = '' as $$
  with taken as (
    update private.clean_ups set attempts = attempts + 1,
      next_try_at = now() + least(interval '10 minutes' * power(2, attempts), interval '1 day')
    where id in (
      select id from private.clean_ups where next_try_at <= now()
      order by next_try_at limit 100 for update skip locked)
    returning id, kind, name)
  select coalesce(jsonb_agg(to_jsonb(taken)), '[]') from taken;
$$;

create function public.finish_clean_ups(p_ids uuid[]) returns void
language sql security definer set search_path = '' as $$
  delete from private.clean_ups where id = any (p_ids);
$$;

create function private.run_clean_up() returns void
language plpgsql security definer set search_path = '' as $$
declare
  url text;
  key text;
begin
  if not exists (select 1 from private.clean_ups where next_try_at <= now()) then
    return;
  end if;
  select decrypted_secret into url from vault.decrypted_secrets where name = 'clean_up_url';
  select decrypted_secret into key from vault.decrypted_secrets where name = 'send_messages_key';
  if url is not null and key is not null then
    perform net.http_post(url := url, body := '{}'::jsonb, timeout_milliseconds := 60000,
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-send-key', key));
  end if;
end;
$$;

-- ---------------------------------------------------- identity documents

alter table public.cleaner_documents
  add column file_deleted_at timestamptz,
  -- Identifies the file without showing it, so the same one is still recognised if sent again.
  add column file_tag text;

create function private.delete_document_files(p_ids uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into private.clean_ups (kind, name)
  select 'cleaner-documents', path from public.cleaner_documents where id = any (p_ids)
  on conflict do nothing;
  update public.cleaner_documents d set file_deleted_at = now(),
    file_tag = (select o.metadata ->> 'eTag' from storage.objects o
      where o.bucket_id = 'cleaner-documents' and o.name = d.path)
  where id = any (p_ids);
end;
$$;

-- Once a day. The profile photo, record check and insurance of a working cleaner stay.
create function private.forget_old_documents() returns void
language plpgsql security definer set search_path = '' as $$
declare
  abandoned uuid[];
begin
  -- Applications never sent, or sent back and left: the documents go, and can be added again.
  abandoned := array(
    select d.id from public.cleaner_documents d join public.cleaners c on c.user_id = d.cleaner_id
    where c.status = 'draft' and not exists (
      select 1 from public.cleaner_documents n
      where n.cleaner_id = c.user_id and n.uploaded_at > now() - interval '90 days')
      and coalesce(c.decided_at, '-infinity') < now() - interval '90 days');
  perform private.delete_document_files(abandoned);
  delete from public.cleaner_documents where id = any (abandoned);

  perform private.delete_document_files(array(
    select d.id from public.cleaner_documents d join public.cleaners c on c.user_id = d.cleaner_id
    where d.file_deleted_at is null and (
      -- Identity photos, once they have served to approve someone.
      (d.kind in ('id', 'selfie') and d.status = 'approved' and c.status in ('approved', 'paused')
        and greatest(d.decided_at, c.decided_at) < now() - interval '30 days')
      -- Everything about someone who was not approved.
      or (c.status = 'rejected' and c.decided_at < now() - interval '90 days')
      -- Whatever was refused, or replaced by a newer approved one.
      or (c.status <> 'draft' and d.status = 'rejected' and d.decided_at < now() - interval '30 days')
      or exists (
        select 1 from public.cleaner_documents n
        where n.cleaner_id = d.cleaner_id and n.kind = d.kind and n.status = 'approved'
          and n.uploaded_at > d.uploaded_at and n.decided_at < now() - interval '30 days'))));

  delete from private.closed_cleaners where keep_until < current_date;
end;
$$;

-- -------------------------------------------------------------- accounts

-- What has to be kept about a cleaner who left: income records for the tax rules, and the
-- decision, so that someone who was paused cannot simply start again.
create table private.closed_cleaners (
  user_id uuid primary key,
  closed_at timestamptz not null default now(),
  keep_until date not null,
  legal_name text,
  birth_date date,
  phone text,
  home_address text,
  hst_number text,
  last_status text not null,
  decision_note text
);

alter table public.cleaners drop constraint cleaners_status_check, drop constraint cleaners_user_id_fkey,
  add constraint cleaners_status_check
    check (status in ('draft', 'submitted', 'approved', 'paused', 'rejected', 'closed'));

-- Bookings outlive the account that made them, so they no longer depend on it.
alter table public.bookings drop constraint bookings_customer_id_fkey;
alter table public.repeat_plans drop constraint repeat_plans_customer_id_fkey;
alter table public.reviews drop constraint reviews_customer_id_fkey;

create function private.require_account() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from auth.users where id = new.customer_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger require_account before insert on public.bookings
  for each row execute function private.require_account();

create function public.delete_my_account() returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  c public.cleaners;
  their_bookings uuid[];
begin
  perform 1 from auth.users where id = uid for update;
  -- Someone who runs the marketplace is removed from the admins first.
  if not found or exists (select 1 from public.admin_users where user_id = uid) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select * into c from public.cleaners where user_id = uid for update;
  perform 1 from public.bookings where uid in (customer_id, cleaner_id) for update;

  if exists (
    select 1 from public.bookings b where uid in (b.customer_id, b.cleaner_id) and (
      b.status in ('requested', 'accepted', 'on_the_way', 'arrived', 'in_progress')
      or exists (select 1 from public.problems p where p.booking_id = b.id and p.resolved_at is null)
      or exists (
        select 1 from public.payments p left join public.refunds r on r.payment_id = p.id
        where p.booking_id = b.id and (p.status in ('pending', 'held') or r.status = 'pending')))
  ) then
    raise exception 'account_busy';
  end if;

  -- As a customer
  their_bookings := array(select id from public.bookings where customer_id = uid);
  insert into private.clean_ups (kind, name)
  select bucket_id, name from storage.objects
  where (bucket_id in ('booking-photos', 'cleaner-documents') and starts_with(name, uid || '/'))
    or (bucket_id = 'job-photos' and split_part(name, '/', 1) = any (their_bookings::text[]))
  union all
  select 'stripe_customer', stripe_customer from public.payment_customers where user_id = uid
  on conflict do nothing;
  update public.repeat_plans set stopped_at = now() where customer_id = uid and stopped_at is null;
  delete from public.booking_access_codes where booking_id = any (their_bookings);
  delete from public.chat_messages where booking_id = any (their_bookings);
  delete from public.reviews where customer_id = uid and author = 'cleaner';
  update public.reviews set comment = null where customer_id = uid;
  update public.problems set photo_paths = '{}' where booking_id = any (their_bookings);
  update public.bookings set contact_name = '—', contact_phone = '+12000000000', street = '———',
    unit = null, postal_code = 'A0A 0A0', notes = null, photo_consent = false, finish_photos = '{}',
    -- A move-out clean must have a photo, so its place is kept.
    photo_paths = case when clean_type = 'move' then '{deleted}'::text[] else '{}' end
  where customer_id = uid;

  -- As a cleaner
  if c.user_id is not null then
    if exists (select 1 from public.payments where cleaner_id = uid)
      or exists (select 1 from public.bookings where cleaner_id = uid)
      or c.status in ('paused', 'rejected') then
      insert into private.closed_cleaners
        (user_id, keep_until, legal_name, birth_date, phone, home_address, hst_number, last_status, decision_note)
      values (uid, current_date + case
          when exists (select 1 from public.bookings where cleaner_id = uid) then interval '7 years'
          else interval '2 years' end,
        c.legal_name, c.birth_date, c.phone, c.home_address, c.hst_number, c.status, c.decision_note);
    end if;
    delete from public.cleaner_documents where cleaner_id = uid;
    delete from public.chat_messages where cleaner_id = uid;
    update public.offers set status = 'closed' where cleaner_id = uid and status = 'open';
    update public.cleaners set status = 'closed', email = '', display_name = '—', legal_name = null,
      phone = null, birth_date = null, home_address = null, hst_number = null,
      reference_contacts = '[]', record_check_consent_at = null, languages = '{}', areas = '{}',
      slots = '{}', decision_note = null
    where user_id = uid;
  end if;

  -- Signs them out everywhere, and takes their phones, waiting messages and saved card along.
  delete from auth.users where id = uid;
end;
$$;

-- ------------------------------------------- what admins see from now on

drop policy "cleaners read themselves" on public.cleaners;
create policy "cleaners read themselves" on public.cleaners for select to authenticated
  using (user_id = (select auth.uid())
    or (status <> 'closed' and (select private.can_review_cleaners())));

create or replace function public.get_application_warnings(p_cleaner uuid) returns text[]
language plpgsql stable security definer set search_path = '' as $$
declare
  c public.cleaners;
begin
  if not private.can_review_cleaners() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select * into c from public.cleaners where user_id = p_cleaner;
  return array(
    with others as (
      select legal_name, birth_date, phone from public.cleaners where user_id <> c.user_id
      union all
      select legal_name, birth_date, phone from private.closed_cleaners),
    files as (
      select d.cleaner_id, coalesce(d.file_tag, o.metadata ->> 'eTag') as tag
      from public.cleaner_documents d
      left join storage.objects o on o.bucket_id = 'cleaner-documents' and o.name = d.path)
    select 'same_person' where exists (
      select 1 from others o
      where lower(o.legal_name) = lower(c.legal_name) and o.birth_date = c.birth_date)
    union all
    select 'same_phone' where exists (select 1 from others o where o.phone = c.phone)
    union all
    select 'same_file' where exists (
      select 1 from files mine join files theirs using (tag)
      where mine.cleaner_id = c.user_id and theirs.cleaner_id <> c.user_id)
    union all
    select 'reference_is_cleaner' where exists (
      select 1 from public.cleaners o, jsonb_array_elements(c.reference_contacts) r
      where o.user_id <> c.user_id and o.phone = r ->> 'phone'));
end;
$$;

-- ---------------------------------------------------------------- access

revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
revoke execute on function public.take_clean_ups(), public.finish_clean_ups(uuid[])
  from public, anon, authenticated;
grant execute on function public.take_clean_ups(), public.finish_clean_ups(uuid[]) to service_role;
revoke execute on function private.run_clean_up(), private.delete_document_files(uuid[]),
  private.forget_old_documents(), private.require_account() from public, anon, authenticated;

select cron.schedule('clean-up', '* * * * *', 'select private.run_clean_up()');
select cron.schedule('forget-old-documents', '0 7 * * *', 'select private.forget_old_documents()');
