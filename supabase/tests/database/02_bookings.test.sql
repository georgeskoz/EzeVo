begin;
create extension if not exists pgtap with schema extensions;
select plan(35);
-- Registered long ago, so every price below has its tax. 15_sales_tax.test.sql is about before.
update tax_settings set gst_hst_number = '1', gst_hst_since = '2020-01-01', qst_number = '1', qst_since = '2020-01-01';

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'owner@example.com'),
  ('00000000-0000-0000-0000-000000000003', 'customer@example.com'),
  ('00000000-0000-0000-0000-000000000004', 'other@example.com');
select private.make_owner('owner@example.com');
insert into cleaners (user_id, email)
values ('00000000-0000-0000-0000-000000000004', 'other@example.com');
insert into storage.objects (bucket_id, name) values
  ('booking-photos', '00000000-0000-0000-0000-000000000003/r/1.jpg'),
  ('booking-photos', '00000000-0000-0000-0000-000000000004/r/1.jpg');

create function pg_temp.act_as(n integer) returns void language sql as $$
  select set_config('role', 'authenticated', true),
    set_config('request.jwt.claims',
      json_build_object('sub', '00000000-0000-0000-0000-00000000000' || n)::text, true);
$$;
create function pg_temp.form(changes jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object(
    'request_id', gen_random_uuid(), 'language', 'en', 'contact_name', 'Test Person',
    'contact_phone', '+14165550123', 'street', '1 Example Street', 'unit', '1204',
    'postal_code', 'M6K 3P6', 'city_id', 'toronto', 'home_type', 'condo', 'bedrooms', 2,
    'bathrooms', 1, 'clean_type', 'standard', 'extras', '["oven"]'::jsonb, 'has_pets', true,
    'customer_has_supplies', false, 'access_method', 'home', 'notes', '',
    'photo_consent', true,
    'visit_date', (now() at time zone 'America/Toronto')::date + 10, 'window_start', 9,
    'frequency', 'once', 'photo_paths', '[]'::jsonb) || changes;
$$;

-- Prices
select is((quote_clean('toronto', 2, 1, 'standard', '{oven}', 'once') ->> 'total')::int, 25425,
  'the example on the review screen: $225 + 13% HST');
select is(quote_clean('montreal', 2, 1, 'standard', '{}', 'once') -> 'taxes',
  '[{"code":"gst","cents":825},{"code":"qst","cents":1646}]', 'Quebec shows GST and QST');
select is((quote_clean('toronto', 3, 3, 'deep', '{windows,oven}', 'once') ->> 'subtotal')::int,
  26500 + 9000 + 3000 + 3000 + 4000, 'larger home, one extra bathroom, deep, two extras');
select is((quote_clean('toronto', 3, 3, 'deep', '{windows,oven}', 'once') ->> 'minutes')::int,
  240 + 90 + 90, 'and its length');
select is((quote_clean('toronto', 2, 1, 'standard', '{}', 'weekly') ->> 'repeat_total')::int,
  18730, 'weekly visits are 15% off from the second');
select throws_ok($$ select quote_clean('paris', 2, 1, 'standard', '{}', 'once') $$, 'P0001',
  'invalid_booking', 'an unknown city has no price');

-- Postal codes
select is(city_for_postal_code('m5v 2t6'), 'toronto', 'Toronto');
select is(city_for_postal_code('H2X 1Y4'), 'montreal', 'Montreal');
select is(city_for_postal_code('H7A 1A1'), null, 'Laval is not Montreal');
select is(city_for_postal_code('J8X 1A1'), 'gatineau', 'Gatineau');

-- Booking
set local role anon;
select throws_ok($$ select create_booking('{}', 1) $$, '42501', null, 'a visitor cannot book');
reset role;
select pg_temp.act_as(3);
select lives_ok($$ select create_booking(pg_temp.form(
  '{"request_id":"10000000-0000-0000-0000-000000000000"}'), 25425) $$, 'a customer books');
select lives_ok($$ select create_booking(pg_temp.form(
  '{"request_id":"10000000-0000-0000-0000-000000000000"}'), 25425) $$, 'a retry is accepted');
select is((select count(*)::int from bookings), 1, 'but makes only one booking');
select is((select late_cancel_fee_cents || '/' || free_cancel_hours from bookings), '4500/24',
  'the agreed cancellation rule is kept');
select throws_ok($$ select commission_bps from bookings $$, '42501', null,
  'the customer cannot read the commission');
select throws_ok($$ select create_booking(pg_temp.form(), 20000) $$, 'P0001', 'price_changed',
  'a different price is refused');
select throws_ok($$ select create_booking(pg_temp.form(
  '{"city_id":"ottawa","postal_code":"K1P 1J1"}'), 25425) $$, 'P0001', 'service_not_open',
  'a city that is coming soon is refused');
select throws_ok($$ select create_booking(pg_temp.form('{"postal_code":"K1P 1J1"}'), 25425) $$,
  'P0001', 'postal_code_not_served', 'the postal code must be in the city');
select throws_ok($$ select create_booking(pg_temp.form(jsonb_build_object('visit_date',
  (now() at time zone 'America/Toronto')::date)), 25425) $$, 'P0001', 'date_not_available',
  'today is too late');
select throws_ok($$ select create_booking(pg_temp.form('{"clean_type":"move"}'), 42375) $$,
  'P0001', 'photos_required', 'a move-out clean needs photos');
select throws_ok($$ select create_booking(pg_temp.form('{"clean_type":"move","photo_paths":
  ["00000000-0000-0000-0000-000000000004/r/1.jpg"]}'), 42375) $$, 'P0001', 'photo_missing',
  'not somebody else''s photos');
select lives_ok($$ select create_booking(pg_temp.form('{"clean_type":"move","photo_paths":
  ["00000000-0000-0000-0000-000000000003/r/1.jpg"]}'), 42375) $$, 'and works with them');
select throws_ok($$ select create_booking(pg_temp.form('{"access_method":"lockbox"}'), 25425) $$,
  'P0001', 'access_code_required', 'a lockbox needs its code');
select lives_ok($$ select create_booking(pg_temp.form(
  '{"access_method":"lockbox","access_code":"4821"}'), 25425) $$, 'with the code it works');
select is((select count(*)::int from booking_access_codes), 1, 'the customer can see their code');
select throws_ok($$ update bookings set total_cents = 1 $$, '42501', null,
  'a customer cannot edit a booking directly');

-- Who sees what
select pg_temp.act_as(4);
select is((select count(*)::int from bookings), 0, 'another customer sees nothing');
select throws_ok($$ select cancel_booking('00000000-0000-0000-0000-000000000000', 0) $$, 'P0001',
  'cannot_cancel', 'and cannot cancel');
select pg_temp.act_as(1);
select is((select count(*)::int from bookings), 3, 'an admin sees every booking');
select is((select count(*)::int from booking_access_codes), 0, 'but no door codes');
reset role;

-- Cancelling, at 24 hours' notice and a $45 fee
create temp table b as select * from public.bookings limit 1;
update b set status = 'accepted', created_at = now() - interval '2 days';
select results_eq($$
  select private.cancellation_fee(b::text::public.bookings, starts_at - interval '24 hours'),
    private.cancellation_fee(b::text::public.bookings, starts_at - interval '23 hours 59 minutes'),
    private.cancellation_fee(b::text::public.bookings, created_at + interval '5 minutes')
  from b $$, $$ values (0, 4500, 0) $$, 'free until 24 hours before, then the fee');
update b set status = 'requested';
select is((select private.cancellation_fee(b::text::public.bookings, starts_at) from b), 0,
  'free while nobody has accepted');
update public.bookings set status = 'accepted',
  cleaner_id = '00000000-0000-0000-0000-000000000004', created_at = now() - interval '2 days',
  starts_at = now() + interval '3 hours'
where request_id = '10000000-0000-0000-0000-000000000000';
select pg_temp.act_as(3);
select throws_ok($$ select cancel_booking((select id from bookings
  where request_id = '10000000-0000-0000-0000-000000000000'), 0) $$, 'P0001', 'fee_changed',
  'the customer must have been shown the fee');
select is(cancel_booking((select id from bookings
  where request_id = '10000000-0000-0000-0000-000000000000'), 4500), 4500, 'then the fee is recorded');

select * from finish();
rollback;
