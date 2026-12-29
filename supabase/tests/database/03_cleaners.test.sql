begin;
create extension if not exists pgtap with schema extensions;
select no_plan();
-- Registered long ago, so every price below has its tax. 15_sales_tax.test.sql is about before.
update tax_settings set gst_hst_number = '1', gst_hst_since = '2020-01-01', qst_number = '1', qst_since = '2020-01-01';

insert into auth.users (id, email)
select ('00000000-0000-0000-0000-00000000000' || n)::uuid, 'person' || n || '@example.com'
from generate_series(1, 9) n;
select private.make_owner('person1@example.com');
insert into admin_users (user_id, email, job_role_id)
values ('00000000-0000-0000-0000-000000000008', 'person8@example.com',
  (select id from job_roles where name_en = 'Operator'));

create function pg_temp.id(n integer) returns uuid language sql immutable as $$
  select ('00000000-0000-0000-0000-00000000000' || n)::uuid;
$$;
create function pg_temp.act_as(n integer) returns void language sql as $$
  select set_config('role', 'authenticated', true),
    set_config('request.jwt.claims', json_build_object('sub', pg_temp.id(n))::text, true);
$$;
create function pg_temp.day(n integer) returns date language sql as $$
  select (now() at time zone 'America/Toronto')::date + n;
$$;
create function pg_temp.details() returns jsonb language sql as $$
  select '{"display_name":"Ana","legal_name":"Ana Example","phone":"+14165550199",
    "birth_date":"1990-05-01","home_address":"2 Example Street, Toronto","hst_number":"",
    "reference_contacts":[{"name":"One","phone":"+14165550101"},{"name":"Two","phone":"+14165550102"}]
  }'::jsonb;
$$;
create function pg_temp.availability(changes jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object('areas', '["toronto_west"]'::jsonb, 'languages', '["en","fr"]'::jsonb,
    'has_supplies', true, 'slots',
    (select jsonb_agg(d * 100 + h) from generate_series(0, 6) d, unnest(array[9, 11, 13, 15]) h))
    || changes;
$$;
-- A booking made by customer 3, worth $195 before tax.
create function pg_temp.book(changes jsonb default '{}') returns uuid language sql as $$
  select (create_booking(jsonb_build_object(
    'request_id', gen_random_uuid(), 'language', 'en', 'contact_name', 'Test Person',
    'contact_phone', '+14165550123', 'street', '1 Example Street', 'unit', '1204',
    'postal_code', 'M6K 3P6', 'city_id', 'toronto', 'home_type', 'condo', 'bedrooms', 2,
    'bathrooms', 1, 'clean_type', 'standard', 'extras', '[]'::jsonb, 'has_pets', true,
    'customer_has_supplies', false, 'photo_consent', true, 'access_method', 'lockbox',
    'access_code', '4821', 'notes', '', 'visit_date', pg_temp.day(10), 'window_start', 9,
    'frequency', 'once', 'photo_paths', '[]'::jsonb) || changes, 22035) ->> 'id')::uuid;
$$;
create function pg_temp.add_documents(n integer) returns void language sql as $$
  insert into storage.objects (bucket_id, name)
  select 'cleaner-documents', pg_temp.id(n) || '/' || k || '/1.jpg'
  from unnest(array['id', 'selfie', 'record_check', 'insurance', 'profile_photo']) k;
$$;
-- A finished, approved sign-up.
create function pg_temp.approved_cleaner(n integer) returns void language plpgsql as $$
begin
  perform pg_temp.add_documents(n);
  insert into public.cleaners (user_id, email, status, display_name, legal_name, phone, birth_date,
    home_address, languages, has_supplies, areas, slots)
  select pg_temp.id(n), 'person' || n || '@example.com', 'approved', 'Cleaner ' || n, 'Cleaner ' || n,
    '+1416555010' || n, '1990-01-01', '1 Example Road', '{en}', true, '{toronto_west}',
    array(select (d * 100 + h)::smallint
      from generate_series(0, 6) d, unnest(array[9, 11, 13, 15]) h);
  insert into public.cleaner_documents (cleaner_id, kind, path, status, expires_on)
  select pg_temp.id(n), k, pg_temp.id(n) || '/' || k || '/1.jpg', 'approved',
    case when k = 'insurance' then pg_temp.day(200) end
  from unnest(array['id', 'selfie', 'record_check', 'insurance', 'profile_photo']) k;
end;
$$;
create temp table made (name text primary key, id uuid);
grant all on made to authenticated;
create function pg_temp.made(p text) returns uuid language sql as $$
  select id from pg_temp.made where name = p;
$$;

-- Signing up
select pg_temp.add_documents(5);
select pg_temp.act_as(5);
select start_application('en');
select throws_ok($$ select submit_application() $$, 'P0001', 'application_incomplete',
  'an empty application cannot be sent');
select throws_ok($$ select save_cleaner_details(pg_temp.details() || jsonb_build_object(
  'birth_date', pg_temp.day(-17 * 365))) $$, 'P0001', 'too_young', 'cleaners are adults');
select save_cleaner_details(pg_temp.details());
select throws_ok($$ select save_cleaner_availability(pg_temp.availability('{"areas":["paris"]}')) $$,
  'P0001', 'invalid_availability', 'only areas we serve');
select save_cleaner_availability(pg_temp.availability());
select throws_ok($$ select add_cleaner_document('id', pg_temp.id(6) || '/id/1.jpg') $$, 'P0001',
  'photo_missing', 'not somebody else''s document');
select throws_ok($$ select add_cleaner_document('record_check',
  pg_temp.id(5) || '/record_check/1.jpg') $$, 'P0001', 'consent_required',
  'a record check needs written consent');
select add_cleaner_document(k, pg_temp.id(5) || '/' || k || '/1.jpg', true)
from unnest(array['id', 'selfie', 'record_check', 'insurance']) k;
select throws_ok($$ select submit_application() $$, 'P0001', 'application_incomplete',
  'every document is needed');
select add_cleaner_document('profile_photo', pg_temp.id(5) || '/profile_photo/1.jpg');
select lives_ok($$ select submit_application() $$, 'a complete application is sent');
select throws_ok($$ select save_cleaner_details(pg_temp.details()) $$, '42501', 'not_allowed',
  'and can no longer be edited');
select throws_ok($$ update cleaners set status = 'approved' $$, '42501', null,
  'a cleaner cannot approve themselves');
select throws_ok($$ select decide_cleaner(pg_temp.id(5), 'approved', null) $$, '42501', 'not_allowed',
  'not through the function either');

-- Reviewing
select pg_temp.act_as(4);
select is((select count(*)::int from cleaners) + (select count(*)::int from cleaner_documents), 0,
  'strangers see no application');
select is((select count(*)::int from storage.objects where bucket_id = 'cleaner-documents'), 0,
  'and no document');
select pg_temp.act_as(8);
select is((select count(*)::int from cleaner_documents)
  + (select count(*)::int from storage.objects where bucket_id = 'cleaner-documents'), 0,
  'an operator sees no document either, unless the owner allows it');
select throws_ok($$ select decide_cleaner(pg_temp.id(5), 'rejected', 'x') $$, '42501', 'not_allowed',
  'and decides nothing');
select pg_temp.act_as(1);
select throws_ok($$ select decide_cleaner(pg_temp.id(5), 'approved', null) $$, 'P0001',
  'checks_incomplete', 'nobody is approved before every check');
select throws_ok($$ select review_document((select id from cleaner_documents where kind = 'insurance'),
  true, null, null) $$, 'P0001', 'expiry_required', 'insurance needs an end date');
select throws_ok($$ select review_document((select id from cleaner_documents where kind = 'id'),
  false, ' ', null) $$, 'P0001', 'reason_required', 'a refusal needs a reason');
select review_document(id, true, null, case when kind = 'insurance' then pg_temp.day(300) end)
from cleaner_documents;
select throws_ok($$ select decide_cleaner(pg_temp.id(5), 'approved', null) $$, 'P0001',
  'checks_incomplete', 'references and the call count too');
select save_cleaner_checks(pg_temp.id(5), true, true);
select decide_cleaner(pg_temp.id(5), 'approved', null);
select is((select status from cleaners where user_id = pg_temp.id(5)), 'approved', 'then approved');
reset role;

-- Offers: 6 and 7 are also free; 9 works elsewhere
select pg_temp.approved_cleaner(6);
select pg_temp.approved_cleaner(7);
select pg_temp.approved_cleaner(9);
update cleaners set areas = '{ottawa_east}' where user_id = pg_temp.id(9);
select pg_temp.act_as(3);
insert into made values ('first', pg_temp.book());
reset role;
select is((select count(*)::int from offers where status = 'open'), 3,
  'offered to everyone in the area who is free');
select is((select pay_cents from bookings), 14625, 'the pay is $195 less 25%');
select pg_temp.act_as(9);
select is(get_offers(), '[]', 'not to someone who works elsewhere');
select pg_temp.act_as(5);
select is(get_offers() -> 0 ->> 'pay_cents', '14625', 'a cleaner sees the pay');
select is(get_offers() -> 0 ->> 'area_id', 'toronto_west', 'and the area');
select ok(get_offers()::text !~ 'Example|1204|M6K|Test Person|4165550123|4821',
  'but no name, address, phone or code');
select is((select count(*)::int from bookings), 0, 'nor the booking itself');
select pg_temp.act_as(6);
select answer_offer(pg_temp.made('first'), false);
select is(get_offers(), '[]', 'a declined offer goes away');
select pg_temp.act_as(5);
select answer_offer(pg_temp.made('first'), true);
select pg_temp.act_as(7);
select throws_ok($$ select answer_offer(pg_temp.made('first'), true) $$, 'P0001', 'offer_gone',
  'the first to accept gets it');
select is(get_jobs(), '[]', 'and only they see the job');

-- The accepted job
select pg_temp.act_as(5);
select is(get_jobs() -> 0 ->> 'street', '1 Example Street', 'the cleaner now sees the address');
select is(get_jobs() -> 0 ->> 'access_code', null, 'but not the code before the day');
select throws_ok($$ select advance_job(pg_temp.made('first'), 'on_the_way') $$, 'P0001', 'not_today',
  'and cannot start early');
select pg_temp.act_as(3);
select is(get_my_cleaner(pg_temp.made('first')) ->> 'name', 'Ana', 'the customer sees who is coming');
select is(get_my_cleaner(pg_temp.made('first')) -> 'checks', '["id","insurance","record_check"]',
  'and what was checked');
select is((select count(*)::int from storage.objects where bucket_id = 'cleaner-documents'), 1,
  'the customer can open the profile photo and no other document');
insert into made values ('same time', pg_temp.book());
select pg_temp.act_as(5);
select is(get_offers(), '[]', 'a busy cleaner is not offered another job at that time');

-- The cleaner cancels
select cleaner_cancel(pg_temp.made('first'));
select is(get_jobs(), '[]', 'a cancelled job leaves the cleaner');
reset role;
select is((select status || '/' || coalesce(cancellation_fee_cents, 0) from bookings
  where id = pg_temp.made('first')), 'requested/0', 'it is offered again and the customer pays nothing');
select is((select string_agg(right(cleaner_id::text, 1) || ' ' || status, ', ' order by cleaner_id)
  from offers where booking_id = pg_temp.made('first')), '5 released, 6 declined, 7 open',
  'to the others, never back to someone who said no');

-- On the day
select pg_temp.act_as(7);
select answer_offer(pg_temp.made('first'), true);
reset role;
update bookings set visit_date = pg_temp.day(0), starts_at = now() - interval '5 minutes'
where id = pg_temp.made('first');
select pg_temp.act_as(7);
select is(get_jobs() -> 0 ->> 'access_code', '4821', 'the code shows on the day');
select throws_ok($$ select advance_job(pg_temp.made('first'), 'in_progress') $$, 'P0001',
  'job_changed', 'steps cannot be skipped');
select advance_job(pg_temp.made('first'), 'on_the_way');
select advance_job(pg_temp.made('first'), 'arrived');
select throws_ok($$ select report_no_access(pg_temp.made('first')) $$, 'P0001', 'wait_longer',
  'a cleaner waits 20 minutes at the door');
select throws_ok($$ select request_price(pg_temp.made('first'), 50000, 'Larger home') $$, 'P0001',
  'value_out_of_range', 'a new price cannot more than double');
select request_price(pg_temp.made('first'), 4000, 'There is a third bedroom');
select throws_ok($$ select advance_job(pg_temp.made('first'), 'in_progress') $$, 'P0001',
  'price_pending', 'work waits for the customer''s answer');
select pg_temp.act_as(4);
select is((select count(*)::int from price_requests), 0, 'strangers see no price request');
select pg_temp.act_as(3);
select throws_ok($$ select cancel_booking(pg_temp.made('first'), 99999) $$, 'P0001', 'cannot_cancel',
  'too late to cancel once the cleaner is there');
select answer_price((select id from price_requests), true);
select is((select total_cents from bookings where id = pg_temp.made('first')), 26555,
  'the approved price adds up: $235 + 13% HST');
select pg_temp.act_as(7);
select is(get_jobs() -> 0 ->> 'pay_cents', '17625', 'and the cleaner earns more');
select advance_job(pg_temp.made('first'), 'in_progress');
select set_task(pg_temp.made('first'), 'floors', true);
select throws_ok($$ select set_task(pg_temp.made('first'), 'roof', true) $$, 'P0001', 'job_changed',
  'only the listed tasks');
select throws_ok($$ select finish_job(pg_temp.made('first'), '{}') $$, 'P0001', 'tasks_left',
  'every task must be ticked');
select set_task(pg_temp.made('first'), t, true)
from unnest(array['dust', 'kitchen', 'appliances', 'bathroom', 'bins']) t;
select throws_ok($$ select finish_job(pg_temp.made('first'), '{}') $$, 'P0001', 'photo_missing',
  'and the photos added');
select throws_ok($$ insert into storage.objects (bucket_id, name)
  values ('job-photos', pg_temp.made('same time') || '/kitchen.jpg') $$, '42501', null,
  'photos go only to the cleaner''s own job');
insert into storage.objects (bucket_id, name)
select 'job-photos', pg_temp.made('first') || '/' || n
from unnest(array['kitchen.jpg', 'bathroom.jpg']) n;
select finish_job(pg_temp.made('first'), jsonb_build_object(
  'kitchen', pg_temp.made('first') || '/kitchen.jpg',
  'bathroom', pg_temp.made('first') || '/bathroom.jpg'));
select is(get_jobs() -> 0 ->> 'contact_phone', null, 'the phone number goes once the job is over');
select is(get_jobs() -> 0 ->> 'access_code', null, 'and so does the code');

-- Afterwards
select pg_temp.act_as(3);
select is((select count(*)::int from storage.objects where bucket_id = 'job-photos'), 2,
  'the customer sees the finish photos');
select report_problem(pg_temp.made('first'), 'missed', 'The tub was not cleaned', '{}');
select confirm_job(pg_temp.made('first'));
select throws_ok($$ select confirm_job(pg_temp.made('first')) $$, 'P0001', 'job_changed',
  'confirmed once');
reset role;
update bookings set finished_at = now() - interval '25 hours' where id = pg_temp.made('first');
select pg_temp.act_as(3);
select throws_ok($$ select report_problem(pg_temp.made('first'), 'missed', 'Late report', '{}') $$,
  'P0001', 'too_late', 'missed work is reported within 24 hours');
select lives_ok($$ select report_problem(pg_temp.made('first'), 'damage', 'A lamp is broken', '{}') $$,
  'damage within 7 days');
select pg_temp.act_as(4);
select throws_ok($$ select report_problem(pg_temp.made('first'), 'damage', 'Not mine', '{}') $$,
  'P0001', 'job_changed', 'only by the customer');
select pg_temp.act_as(1);
select resolve_problem((select id from problems where kind = 'missed'), 'Free return visit');
select is((select count(*)::int from problems where resolved_at is null), 1, 'an owner settles reports');

-- Nobody takes it
reset role;
update bookings set offers_until = now() - interval '1 minute' where id = pg_temp.made('same time');
select private.check_requests();
select is((select status from bookings where id = pg_temp.made('same time')), 'no_match',
  'after two hours the customer is told');
select is((select count(*)::int from offers
  where booking_id = pg_temp.made('same time') and status = 'open'), 0, 'and the offers close');
select pg_temp.act_as(3);
select choose_another_time(pg_temp.made('same time'), pg_temp.day(12), 13);
select is((select status || ' ' || window_start from bookings where id = pg_temp.made('same time')),
  'requested 13', 'another time starts the search again');

-- Not getting in, and pausing
select pg_temp.act_as(6);
select answer_offer(pg_temp.made('same time'), true);
reset role;
update bookings set status = 'arrived', arrived_at = now() - interval '21 minutes',
  starts_at = now() - interval '21 minutes', visit_date = pg_temp.day(0)
where id = pg_temp.made('same time');
select pg_temp.act_as(6);
select report_no_access(pg_temp.made('same time'));
reset role;
select is((select cancel_reason || '/' || cancellation_fee_cents from bookings
  where id = pg_temp.made('same time')), 'no_access/4500', 'the late fee is recorded');

select pg_temp.act_as(3);
insert into made values ('later', pg_temp.book());
select pg_temp.act_as(6);
select answer_offer(pg_temp.made('later'), true);
select pg_temp.act_as(1);
select decide_cleaner(pg_temp.id(6), 'paused', 'Insurance question');
reset role;
select is((select status from bookings where id = pg_temp.made('later')), 'requested',
  'pausing a cleaner hands their jobs to others');
update cleaner_documents set expires_on = pg_temp.day(5) where kind = 'insurance';
select pg_temp.act_as(3);
insert into made values ('uninsured', pg_temp.book());
reset role;
select is((select count(*)::int from offers where booking_id = pg_temp.made('uninsured')), 0,
  'nobody is offered a job their insurance does not cover');

-- Customers cannot reach the pay or the internals
select pg_temp.act_as(3);
select throws_ok($$ select pay_cents from bookings $$, '42501', null, 'the customer cannot read the pay');
select throws_ok($$ select private.release_job(null::public.bookings) $$, '42501', null,
  'internal steps cannot be called');

select * from finish();
rollback;
