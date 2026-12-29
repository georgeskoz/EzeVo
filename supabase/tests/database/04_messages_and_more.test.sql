begin;
create extension if not exists pgtap with schema extensions;
select no_plan();
-- Registered long ago, so every price below has its tax. 15_sales_tax.test.sql is about before.
update tax_settings set gst_hst_number = '1', gst_hst_since = '2020-01-01', qst_number = '1', qst_since = '2020-01-01';

insert into auth.users (id, email)
select ('00000000-0000-0000-0000-00000000000' || n)::uuid, 'person' || n || '@example.com'
from generate_series(1, 9) n;
select private.make_owner('person1@example.com');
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
insert into cleaners (user_id, email, language, status, display_name, legal_name, phone, birth_date,
  languages, has_supplies, areas, slots)
select pg_temp.id(n), 'person' || n || '@example.com', case n when 6 then 'fr' else 'en' end,
  'approved', 'Cleaner ' || n, 'Cleaner ' || n, '+1416555010' || n, '1990-01-01', '{en}', true,
  '{toronto_west}', array(select (d * 100 + h)::smallint
    from generate_series(0, 6) d, unnest(array[9, 11, 13, 15]) h)
from generate_series(5, 6) n;
insert into cleaner_documents (cleaner_id, kind, path, status, expires_on)
select pg_temp.id(n), 'insurance', n || '.pdf', 'approved', pg_temp.day(300) from generate_series(5, 6) n;
delete from private.outbox;

select pg_temp.act_as(3);
select create_booking(jsonb_build_object(
  'request_id', gen_random_uuid(), 'language', 'fr', 'contact_name', 'Test Person',
  'contact_phone', '+14165550123', 'street', '1 Example Street', 'unit', '',
  'postal_code', 'M6K 3P6', 'city_id', 'toronto', 'home_type', 'condo', 'bedrooms', 2,
  'bathrooms', 1, 'clean_type', 'standard', 'extras', '[]'::jsonb, 'has_pets', true,
  'customer_has_supplies', false, 'photo_consent', false, 'access_method', 'lockbox',
  'access_code', '4821', 'notes', '', 'visit_date', pg_temp.day(10), 'window_start', 9,
  'frequency', 'weekly', 'photo_paths', '[]'::jsonb), 22035);
create temp table b as select id, plan_id from bookings;
grant all on b to authenticated;

-- Messages
reset role;
select is((select string_agg(app || ':' || kind, ' ' order by app, kind) from private.outbox),
  'cleaner:new_offer cleaner:new_offer customer:requested', 'a request writes to the customer and tells cleaners');
select pg_temp.act_as(5);
select throws_ok($$ select take_messages() $$, '42501', null, 'nobody but the sender takes messages');
select throws_ok($$ select * from private.outbox $$, '42501', null, 'or reads the queue');
select save_push_token('ExponentPushToken[aaa]', 'cleaner');
set local role service_role;
create temp table taken as select m from jsonb_array_elements(take_messages()) m;
select is((select count(*)::int from taken), 3, 'the sender takes them all');
select is((select m ->> 'language' from taken where m ->> 'app' = 'customer'), 'fr',
  'in the language of the booking');
select ok((select bool_and(m ->> 'app' = 'customer' or m::text !~ 'Example Street|total|4821') from taken),
  'an offer message carries no address, code or customer price');
select is((select m -> 'push_tokens' ->> 0 from taken where m ->> 'email' = 'person5@example.com'),
  'ExponentPushToken[aaa]', 'and the phone to notify');
select is(take_messages(), '[]', 'nothing is taken twice at once');
select report_message((m ->> 'id')::uuid, null, '{ExponentPushToken[aaa]}') from taken;
reset role;
select is((select count(*)::int from private.outbox where sent_at is null), 0, 'and marked as sent');
select is((select count(*)::int from push_tokens), 0, 'a phone without the app is forgotten');

-- Chat
select pg_temp.act_as(3);
select throws_ok($$ select send_chat_message(gen_random_uuid(), (select id from b), 'Hi') $$, 'P0001',
  'chat_closed', 'no chat before someone accepts');
select pg_temp.act_as(5);
select answer_offer((select id from b), true);
select send_chat_message(gen_random_uuid(), (select id from b), 'Is there parking?');
select send_chat_message(gen_random_uuid(), (select id from b), 'Thank you');
select pg_temp.act_as(3);
select is(get_unread() ->> (select id::text from b), '2', 'two messages wait');
select is(jsonb_array_length(get_chat((select id from b)) -> 'messages'), 2, 'the customer reads them');
select is(get_unread(), '{}', 'and then none wait');
select pg_temp.act_as(6);
select is(get_chat((select id from b)) -> 'messages', '[]', 'another cleaner reads nothing');
select throws_ok($$ select send_chat_message(gen_random_uuid(), (select id from b), 'Hi') $$, 'P0001',
  'chat_closed', 'or writes');
reset role;
select is((select count(*)::int from private.outbox where kind = 'chat_message'), 1,
  'a run of messages is one notification');

-- Location
update bookings set visit_date = pg_temp.day(0), plan_date = pg_temp.day(0), starts_at = now() where id = (select id from b);
update repeat_plans set first_date = pg_temp.day(0);
select pg_temp.act_as(5);
select throws_ok($$ select share_position((select id from b), 43.6, -79.4) $$, 'P0001', 'job_changed',
  'no location before the cleaner sets off');
select advance_job((select id from b), 'on_the_way');
select share_position((select id from b), 43.6, -79.4);
select pg_temp.act_as(3);
select is(get_position((select id from b)) ->> 'latitude', '43.6', 'the customer sees where they are');
select pg_temp.act_as(6);
select is(get_position((select id from b)), null, 'nobody else does');
select pg_temp.act_as(5);
select advance_job((select id from b), 'arrived');
reset role;
select is((select count(*)::int from positions), 0, 'the location is deleted on arrival');

-- After a finished visit the customer is asked, and books the next one
select pg_temp.act_as(5);
select advance_job((select id from b), 'in_progress');
select set_task((select id from b), t, true) from unnest(
  array['floors', 'dust', 'kitchen', 'appliances', 'bathroom', 'bins']) t;
select finish_job((select id from b), '{}');
reset role;
select private.check_requests();
select is((select count(*)::int from bookings where status = 'requested'), 0,
  'nothing is booked until the customer says so');
select pg_temp.act_as(4);
select is(get_repeats(), '{"automatic": false, "next": []}', 'nobody else is asked');
select throws_ok($$ select request_next_visit((select plan_id from b), pg_temp.day(7)) $$, 'P0001',
  'job_changed', 'or can answer');
select pg_temp.act_as(3);
select is(get_repeats() -> 'next' -> 0 ->> 'visit_date', pg_temp.day(7)::text, 'the customer sees the day');
select is(get_repeats() -> 'next' -> 0 ->> 'total_cents', '18730', 'and the price');
select throws_ok($$ select request_next_visit((select plan_id from b), pg_temp.day(6)) $$, 'P0001',
  'job_changed', 'only the day they saw can be booked');
select request_next_visit((select plan_id from b), pg_temp.day(7));
select throws_ok($$ select request_next_visit((select plan_id from b), pg_temp.day(7)) $$, 'P0001',
  'job_changed', 'and only once');
select is(get_repeats() -> 'next', '[]', 'then there is nothing to ask');
select is((select visit_date from bookings where status = 'requested'), pg_temp.day(7),
  'the next weekly visit is booked');
select is((select total_cents from bookings where status = 'requested'), 18730,
  'at the repeat price shown at the start');
reset role;
select is((select code from booking_access_codes c join bookings k on k.id = c.booking_id
  where k.status = 'requested'), '4821', 'with the same way in');
select is((select string_agg(right(o.cleaner_id::text, 1), '') from offers o join bookings k
  on k.id = o.booking_id where k.status = 'requested'), '5', 'and the same cleaner is asked first');
select pg_temp.act_as(5);
select answer_offer((get_offers() -> 0 ->> 'booking_id')::uuid, false);
reset role;
select private.check_requests();
select is((select string_agg(right(o.cleaner_id::text, 1), '') from offers o join bookings k
  on k.id = o.booking_id where k.status = 'requested' and o.status = 'open'), '6',
  'then the others');
update bookings set visit_date = pg_temp.day(-1), plan_date = pg_temp.day(-1), status = 'no_match' where status = 'requested';
update repeat_plans set first_date = pg_temp.day(-8);
update bookings set visit_date = pg_temp.day(-8) where id = (select id from b);
delete from private.outbox;
select private.ask_about_repeats();
select private.ask_about_repeats();
select is((select string_agg(kind || ' ' || (data ->> 'visit_date') || ' ' || (data ->> 'total_cents'), ',')
  from private.outbox), 'repeat_asked ' || pg_temp.day(6) || ' 18730', 'the customer is asked once by message');
select pg_temp.act_as(3);
select set_auto_repeat(true);
reset role;
select is((select visit_date from bookings where status = 'requested'), pg_temp.day(6),
  'a visit nobody took does not end the plan, and turning on automatic booking books what waited');
select pg_temp.act_as(4);
select throws_ok($$ select stop_repeating((select plan_id from b)) $$, 'P0001', 'job_changed',
  'only the customer can stop it');
select pg_temp.act_as(3);
select is(get_repeats() ->> 'automatic', 'true', 'the profile shows it');
select cancel_booking((select id from bookings where status = 'requested'), 0);
select is((select visit_date from bookings where status = 'requested'), pg_temp.day(13),
  'and the one after a cancelled visit books itself');
select set_auto_repeat(false);
select is(get_repeats() ->> 'automatic', 'false', 'until it is turned off');
select stop_repeating((select plan_id from b));
select cancel_booking((select id from bookings where status = 'requested'), 0);
select is((select count(*)::int from bookings where status = 'requested'), 0,
  'after stopping, nothing more is booked');

-- Reviews
select leave_review((select id from b), 4, 'Careful work');
select throws_ok($$ select leave_review((select id from b), 5, '') $$, 'P0001', 'job_changed', 'one each');
select pg_temp.act_as(5);
select is(get_reviews((select id from b)) ->> 'theirs', null, 'hidden until both have written');
select is(get_my_rating() ->> 'count', '0', 'and not counted');
select leave_review((select id from b), 5, null);
select is(get_reviews((select id from b)) -> 'theirs' ->> 'rating', '4', 'then shown');
select is(get_my_rating() ->> 'average', '4.0', 'and counted');
select throws_ok($$ select hide_review((select id from b), 'customer', 'x') $$, '42501', 'not_allowed',
  'a cleaner cannot hide a review');
select pg_temp.act_as(1);
select hide_review((select id from b), 'customer', 'Names a neighbour');
select pg_temp.act_as(5);
select is(get_my_rating() ->> 'count', '0', 'an owner can');

-- Warnings about repeat applicants
reset role;
insert into cleaners (user_id, email, status, legal_name, birth_date, phone, reference_contacts)
values (pg_temp.id(7), 'person7@example.com', 'submitted', 'CLEANER 5', '1990-01-01', '+14165550177',
  '[{"name":"A","phone":"+14165550106"}]');
select pg_temp.act_as(1);
select is(get_application_warnings(pg_temp.id(7)), '{same_person,reference_is_cleaner}',
  'the reviewer is warned');
select pg_temp.act_as(5);
select throws_ok($$ select get_application_warnings(pg_temp.id(7)) $$, '42501', 'not_allowed',
  'and only the reviewer');

select * from finish();
rollback;
