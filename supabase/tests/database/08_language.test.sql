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
create function pg_temp.book() returns void language sql as $$
  select create_booking(jsonb_build_object(
    'request_id', gen_random_uuid(), 'language', 'en', 'contact_name', 'Test Person',
    'contact_phone', '+14165550123', 'street', '1 Example Street', 'unit', '',
    'postal_code', 'M6K 3P6', 'city_id', 'toronto', 'home_type', 'condo', 'bedrooms', 2,
    'bathrooms', 1, 'clean_type', 'standard', 'extras', '[]'::jsonb, 'has_pets', false,
    'customer_has_supplies', false, 'photo_consent', false, 'access_method', 'home',
    'access_code', '', 'notes', '', 'visit_date', current_date + 10, 'window_start', 9,
    'frequency', 'once', 'photo_paths', '[]'::jsonb), 22035);
$$;
insert into auth.users (id, email)
select pg_temp.id(n), 'person' || n || '@example.com' from generate_series(1, 4) n;

select pg_temp.act_as(1);
select pg_temp.book();
select pg_temp.act_as(2);
select pg_temp.book();
select start_application('en');
select pg_temp.act_as(3);
select start_application('en');

select pg_temp.act_as(2);
select lives_ok($$select set_language('fr')$$, 'someone signed in can change their language');
select throws_ok($$select set_language('de')$$, '23514', null, 'only the two languages exist');
reset role;
select is(language, 'fr', 'their bookings follow') from bookings where customer_id = pg_temp.id(2);
select is(language, 'fr', 'their cleaner account follows') from cleaners where user_id = pg_temp.id(2);
select is(language, 'en', 'other bookings stay') from bookings where customer_id = pg_temp.id(1);
select is(language, 'en', 'other cleaners stay') from cleaners where user_id = pg_temp.id(3);
select is(
  (select string_agg(distinct m ->> 'language', ',') from jsonb_array_elements(take_messages()) m
    where m ->> 'email' = 'person2@example.com'),
  'fr', 'messages already waiting go out in the new language');
set role anon;
select throws_ok($$select set_language('fr')$$, '42501', null, 'nobody signed in, nothing to change');
reset role;

select * from finish();
rollback;
