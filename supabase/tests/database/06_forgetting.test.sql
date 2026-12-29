begin;
create extension if not exists pgtap with schema extensions;
select no_plan();
-- Registered long ago, so every price below has its tax. 15_sales_tax.test.sql is about before.
update tax_settings set gst_hst_number = '1', gst_hst_since = '2020-01-01', qst_number = '1', qst_since = '2020-01-01';

create function pg_temp.id(n integer) returns uuid language sql immutable as $$
  select ('00000000-0000-0000-0000-00000000000' || n)::uuid;
$$;
create function pg_temp.act_as(n integer) returns void language sql as $$
  select set_config('role', 'authenticated', true),
    set_config('request.jwt.claims', json_build_object('sub', pg_temp.id(n))::text, true);
$$;
insert into auth.users (id, email)
select pg_temp.id(n), 'person' || n || '@example.com' from generate_series(1, 9) n;
select private.make_owner('person1@example.com');
create function pg_temp.book() returns uuid language sql as $$
  select (create_booking(jsonb_build_object(
    'request_id', gen_random_uuid(), 'language', 'en', 'contact_name', 'Test Person',
    'contact_phone', '+14165550123', 'street', '1 Example Street', 'unit', '1204',
    'postal_code', 'M6K 3P6', 'city_id', 'toronto', 'home_type', 'condo', 'bedrooms', 2,
    'bathrooms', 1, 'clean_type', 'standard', 'extras', '[]'::jsonb, 'has_pets', false,
    'customer_has_supplies', false, 'photo_consent', true, 'access_method', 'lockbox',
    'access_code', '4821', 'notes', 'Blue door', 'visit_date', current_date + 10, 'window_start', 9,
    'frequency', 'once', 'photo_paths', '[]'::jsonb), 22035) ->> 'id')::uuid;
$$;

-- Cleaners: 4 approved long ago, 5 approved today, 6 refused long ago, 7 never finished, 9 paused.
insert into cleaners (user_id, email, status, display_name, legal_name, phone, birth_date,
  home_address, languages, has_supplies, areas, slots, decided_at, decision_note)
select pg_temp.id(n), 'person' || n || '@example.com', s, 'Cleaner ' || n, 'Cleaner ' || n,
  '+1416555010' || n, '1990-01-01', '1 Example Road', '{en}', true, '{toronto_west}',
  array(select (d * 100 + h)::smallint from generate_series(0, 6) d, unnest(array[9, 11, 13, 15]) h),
  now() - make_interval(days => ago), 'A note'
from (values (4, 'approved', 100), (5, 'approved', 0), (6, 'rejected', 100), (7, 'draft', 100),
  (9, 'paused', 1)) x(n, s, ago);
insert into cleaner_documents (cleaner_id, kind, path, status, expires_on, uploaded_at, decided_at)
select user_id, k, user_id || '/' || k || '/1.jpg', 'approved',
  case when k = 'insurance' then current_date + 300 end, decided_at, decided_at
from cleaners, unnest(array['id', 'selfie', 'record_check', 'insurance', 'profile_photo']) k;
insert into storage.objects (bucket_id, name, metadata)
select 'cleaner-documents', path, jsonb_build_object('eTag', 'tag-' || path) from cleaner_documents;

-- Old documents
select private.forget_old_documents();
select results_eq(
  $$ select right(cleaner_id::text, 1), string_agg(kind, ' ' order by kind) from cleaner_documents
     where file_deleted_at is not null group by 1 order by 1 $$,
  $$ values ('4', 'id selfie'), ('6', 'id insurance profile_photo record_check selfie') $$,
  'identity photos go 30 days after approval, and everything about a refused person after 90');
select is((select count(*) from cleaner_documents where cleaner_id = pg_temp.id(7)), 0::bigint,
  'an abandoned application loses its documents');
select is((select count(*) from private.clean_ups), 12::bigint, 'exactly those files wait to be deleted');
select private.forget_old_documents();
select is((select count(*) from private.clean_ups), 12::bigint, 'running again adds nothing');

-- The same file is still recognised after it was deleted.
insert into cleaners (user_id, email, status) values (pg_temp.id(8), 'person8@example.com', 'submitted');
insert into storage.objects (bucket_id, name, metadata)
select 'cleaner-documents', pg_temp.id(8) || '/id/1.jpg',
  jsonb_build_object('eTag', 'tag-' || pg_temp.id(4) || '/id/1.jpg');
insert into cleaner_documents (cleaner_id, kind, path)
values (pg_temp.id(8), 'id', pg_temp.id(8) || '/id/1.jpg');
select pg_temp.act_as(1);
select is(get_application_warnings(pg_temp.id(8)), '{same_file}', 'a deleted file is still recognised');
select is(get_application_warnings(pg_temp.id(5)), '{}', 'someone else gets no warning');
reset role;

-- The clean-up function's side
select is(jsonb_array_length(take_clean_ups()), 12, 'the work is handed out');
select is(jsonb_array_length(take_clean_ups()), 0, 'only once at a time');
select finish_clean_ups(array(select id from private.clean_ups));
select is((select count(*) from private.clean_ups), 0::bigint, 'finished work is gone');

-- Deleting a customer's account
select pg_temp.act_as(3);
create temp table made as select pg_temp.book() as id;
select throws_ok($$ select delete_my_account() $$, 'P0001', 'account_busy', 'not while a visit is coming');
select throws_ok($$ select take_clean_ups() $$, '42501', null, 'people cannot take the clean-up work');
select throws_ok($$ select private.forget_old_documents() $$, '42501', null, 'nor start it');
reset role;
update bookings set status = 'finished', cleaner_id = pg_temp.id(4), finished_at = now();
insert into reviews (booking_id, author, cleaner_id, customer_id, rating, comment)
select id, a, pg_temp.id(4), pg_temp.id(3), 5, 'Words' from made, unnest(array['customer', 'cleaner']) a;
insert into chat_messages (id, booking_id, cleaner_id, sender, body)
select gen_random_uuid(), id, pg_temp.id(4), 'customer', 'Hello' from made;
insert into payment_customers (user_id, stripe_customer) values (pg_temp.id(3), 'cus_3');
insert into storage.objects (bucket_id, name)
select 'booking-photos', pg_temp.id(3) || '/x/1.jpg' union all
select 'booking-photos', pg_temp.id(2) || '/x/1.jpg' union all
select 'job-photos', id || '/kitchen/1.jpg' from made;
insert into problems (booking_id, reported_by, kind, details)
select id, pg_temp.id(3), 'missed', 'The oven' from made;
select pg_temp.act_as(3);
select throws_ok($$ select delete_my_account() $$, 'P0001', 'account_busy', 'not while a problem is open');
reset role;
update problems set resolved_at = now();
select pg_temp.act_as(3);
select lives_ok($$ select delete_my_account() $$, 'then it can be deleted');
select throws_ok($$ select pg_temp.book() $$, '42501', 'not_allowed', 'an old sign-in cannot book any more');
reset role;
select is((select count(*) from auth.users where id = pg_temp.id(3)), 0::bigint, 'the sign-in is gone');
select results_eq(
  $$ select contact_name, street, unit, notes, postal_code, total_cents from bookings $$,
  $$ values ('—', '———', null::text, null::text, 'A0A 0A0', 22035) $$,
  'the booking keeps its amount and nothing personal');
select is((select count(*) from booking_access_codes), 0::bigint, 'door codes are gone');
select is((select count(*) from chat_messages), 0::bigint, 'messages are gone');
select results_eq($$ select author, rating::integer, comment from reviews $$,
  $$ values ('customer', 5, null::text) $$, 'the cleaner keeps the stars, without the words');
select results_eq($$ select kind || ' ' || split_part(name, '/', 2) from private.clean_ups order by 1 $$,
  $$ values ('booking-photos x'), ('job-photos kitchen'), ('stripe_customer ') $$,
  'their photos and card are deleted, nobody else’s');

-- Deleting a cleaner's account
select pg_temp.act_as(4);
select lives_ok($$ select delete_my_account() $$, 'a cleaner can delete their account');
select pg_temp.act_as(9);
select lives_ok($$ select delete_my_account() $$, 'so can a paused one');
select pg_temp.act_as(5);
select lives_ok($$ select delete_my_account() $$, 'and one who never worked');
reset role;
select results_eq(
  $$ select right(user_id::text, 1), last_status, keep_until > current_date + 2000 from private.closed_cleaners order by 1 $$,
  $$ values ('4', 'approved', true), ('9', 'paused', false) $$,
  'records are kept only for those who worked or were paused');
select is((select count(*) from cleaners where status = 'closed'
  and num_nonnulls(legal_name, phone, birth_date, home_address) = 0), 3::bigint, 'their details are gone from the app');
insert into auth.users (id, email) values (pg_temp.id(3), 'again@example.com');
insert into cleaners (user_id, email, status, legal_name, birth_date)
values (pg_temp.id(3), 'again@example.com', 'submitted', 'cleaner 9', '1990-01-01');
select pg_temp.act_as(1);
select is(get_application_warnings(pg_temp.id(3)), '{same_person}', 'coming back after a pause shows a warning');
select is((select count(*) from cleaners where status = 'closed'), 0::bigint, 'closed accounts are not listed');
select throws_ok($$ select delete_my_account() $$, '42501', 'not_allowed', 'the owner cannot delete themselves');
reset role;
update private.closed_cleaners set keep_until = current_date - 1 where user_id = pg_temp.id(9);
select private.forget_old_documents();
select is((select count(*) from private.closed_cleaners), 1::bigint, 'kept records go when their time is up');

select * from finish();
rollback;
