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
create function pg_temp.day(n integer) returns date language sql as $$
  select (now() at time zone 'America/Toronto')::date + n;
$$;
create function pg_temp.book(changes jsonb default '{}') returns uuid language sql as $$
  select (create_booking(jsonb_build_object(
    'request_id', gen_random_uuid(), 'language', 'en', 'contact_name', 'Test Person',
    'contact_phone', '+14165550123', 'street', '1 Example Street', 'unit', '',
    'postal_code', 'M6K 3P6', 'city_id', 'toronto', 'home_type', 'condo', 'bedrooms', 2,
    'bathrooms', 1, 'clean_type', 'standard', 'extras', '[]'::jsonb, 'has_pets', false,
    'customer_has_supplies', false, 'photo_consent', false, 'access_method', 'home',
    'access_code', '', 'notes', '', 'visit_date', pg_temp.day(10), 'window_start', 9,
    'frequency', 'once', 'photo_paths', '[]'::jsonb) || changes, 22035) ->> 'id')::uuid;
$$;
create function pg_temp.asked(b uuid) returns text language sql security definer as $$
  select coalesce(string_agg(right(cleaner_id::text, 1), ' ' order by cleaner_id), '')
  from public.offers where booking_id = b and status = 'open';
$$;
insert into auth.users (id, email)
select pg_temp.id(n), 'person' || n || '@example.com' from generate_series(1, 9) n;
insert into cleaners (user_id, email, language, status, display_name, legal_name, phone, birth_date,
  languages, has_supplies, areas, slots)
select pg_temp.id(n), 'person' || n || '@example.com', 'en', 'approved', 'Cleaner ' || n,
  'Cleaner ' || n, '+1416555010' || n, '1990-01-01', '{en}', true,
  '{toronto_west}', array(select (d * 100 + h)::smallint
    from generate_series(0, 6) d, unnest(array[9, 11, 13, 15]) h)
from generate_series(5, 6) n;
insert into cleaner_documents (cleaner_id, kind, path, status, expires_on)
select pg_temp.id(n), 'insurance', n || '.pdf', 'approved', pg_temp.day(300) from generate_series(5, 6) n;
create temp table b (name text primary key, id uuid);
grant all on b to authenticated;

-- The same cleaner again
select pg_temp.act_as(3);
insert into b values ('first', pg_temp.book());
select is(get_my_cleaners(), '[]', 'nobody has cleaned here yet');
insert into b values ('unknown', pg_temp.book(jsonb_build_object('cleaner_id', pg_temp.id(5))));
select is(pg_temp.asked((select id from b where name = 'unknown')), '5 6',
  'a stranger cannot be asked alone');
reset role;
update bookings set status = 'accepted', cleaner_id = pg_temp.id(5) where id = (select id from b where name = 'first');
update bookings set status = 'finished' where id = (select id from b where name = 'first');
delete from private.outbox;
select pg_temp.act_as(3);
select is(get_my_cleaners() -> 0 ->> 'name', 'Cleaner 5', 'whoever finished a visit is listed');
select is((get_my_cleaners() -> 0 ->> 'visits')::int, 1, 'with how often they came');
select ok(get_my_cleaners()::text !~ '1416|person5|1990', 'and no phone, email or birth date');
insert into b values ('again', pg_temp.book(jsonb_build_object('cleaner_id', pg_temp.id(5))));
select is(pg_temp.asked((select id from b where name = 'again')), '5', 'only they are asked');
select ok((select preferred_until > now() + interval '11 hours' from bookings
  where id = (select id from b where name = 'again')), 'for 12 hours, which the customer can see');
select throws_ok($$ select preferred_cleaner_id from bookings $$, '42501', null, 'but not who');
reset role;
select is((select data from private.outbox where kind = 'requested'), '{"same_cleaner_first": true}',
  'and the email says so');
select pg_temp.act_as(5);
select answer_offer((select id from b where name = 'again'), false);
reset role;
select private.check_requests();
select is(pg_temp.asked((select id from b where name = 'again')), '6', 'after a no, the others are asked');
update cleaners set status = 'paused' where user_id = pg_temp.id(5);
select pg_temp.act_as(3);
select is(get_my_cleaners(), '[]', 'someone paused is not listed');
insert into b values ('paused', pg_temp.book(jsonb_build_object('cleaner_id', pg_temp.id(5), 'visit_date', pg_temp.day(20))));
select is(pg_temp.asked((select id from b where name = 'paused')), '6', 'and is passed over');
reset role;
update cleaners set status = 'approved' where user_id = pg_temp.id(5);
update payment_mode set mode = 'test';
select pg_temp.act_as(3);
select throws_ok($$ select pg_temp.book(jsonb_build_object('cleaner_id', pg_temp.id(5))) $$, 'P0001',
  'card_needed', 'asking for the same cleaner is no way around the card');
select throws_ok($$ select pg_temp.book('{"frequency": "weekly"}') $$, 'P0001', 'card_needed',
  'nor is a new plan');
reset role;
update payment_mode set mode = 'off';

-- Milestones
select pg_temp.act_as(5);
select is(get_my_milestones() - 'compliments', '{"jobs": 1, "five_stars": 0, "returning_customers": 0}', 'one job so far');
select pg_temp.act_as(3);
select leave_review((select id from b where name = 'first'), 5, 'Great');
select pg_temp.act_as(5);
select is(get_my_milestones() ->> 'five_stars', '0', 'a review still hidden from them is not counted');
select leave_review((select id from b where name = 'first'), 5, '');
select is(get_my_milestones() ->> 'five_stars', '1', 'and it is once both have written');
reset role;

-- Moving a visit
delete from private.outbox;
select pg_temp.act_as(4);
insert into b values ('move', pg_temp.book('{"frequency": "weekly"}'));
select throws_ok($$ select move_booking((select id from b where name = 'again'), pg_temp.day(12), 9) $$,
  'P0001', 'job_changed', 'only your own visit');
select pg_temp.act_as(6);
select answer_offer((select id from b where name = 'move'), true);
select pg_temp.act_as(4);
select throws_ok($$ select move_booking((select id from b where name = 'move'), pg_temp.day(10), 9) $$,
  'P0001', 'date_not_available', 'not to the same time');
select throws_ok($$ select move_booking((select id from b where name = 'move'), pg_temp.day(0), 9) $$,
  'P0001', 'date_not_available', 'or to today');
select throws_ok($$ select move_booking((select id from b where name = 'move'), pg_temp.day(91), 9) $$,
  'P0001', 'date_not_available', 'or too far ahead');
select move_booking((select id from b where name = 'move'), pg_temp.day(8), 13);
select results_eq($$ select status, visit_date, window_start::int, cleaner_id, total_cents from bookings
  where id = (select id from b where name = 'move') $$,
  $$ values ('requested', pg_temp.day(8), 13, null::uuid, 22035) $$, 'the visit moves, at the same price');
select is(pg_temp.asked((select id from b where name = 'move')), '6', 'and the same cleaner is asked first');
select move_booking((select id from b where name = 'move'), pg_temp.day(9), 13);
select is(pg_temp.asked((select id from b where name = 'move')), '6', 'also after a second change');
reset role;
select is((select string_agg(app || ':' || kind, ' ' order by app, kind) from private.outbox
  where booking_id = (select id from b where name = 'move') and kind like '%moved'),
  'cleaner:job_moved customer:moved customer:moved', 'both sides hear of it, the cleaner once');
select is((select data ->> 'date' from private.outbox where kind = 'job_moved'), pg_temp.day(10)::text,
  'with the day they lose');
select pg_temp.act_as(6);
select answer_offer((select id from b where name = 'move'), true);
reset role;
insert into private.auto_repeats (user_id) select pg_temp.id(n) from unnest(array[4, 7]) n;
update bookings set status = 'finished' where id = (select id from b where name = 'move');
select pg_temp.act_as(4);
select is((select visit_date from bookings where status = 'requested'), pg_temp.day(17),
  'the next visit of the plan keeps its own day');
reset role;
update bookings set status = 'accepted', cleaner_id = pg_temp.id(6), starts_at = now() + interval '23 hours'
where customer_id = pg_temp.id(4) and status = 'requested';
insert into b select 'late', id from bookings where customer_id = pg_temp.id(4) and status = 'accepted';
select pg_temp.act_as(4);
select throws_ok($$ select move_booking((select id from b where name = 'late'), pg_temp.day(30), 9) $$,
  'P0001', 'move_too_late', 'not once cancelling costs something');

-- A cancelled visit that was moved does not stop its plan
select pg_temp.act_as(7);
insert into b values ('plan', pg_temp.book('{"frequency": "weekly"}'));
select move_booking((select id from b where name = 'plan'), pg_temp.day(12), 9);
select cancel_booking((select id from b where name = 'plan'), 0);
select is((select visit_date from bookings where status = 'requested'), pg_temp.day(17), 'the plan goes on');
select move_booking((select id from bookings where status = 'requested'), pg_temp.day(11), 9);
select cancel_booking((select id from bookings where status = 'requested'), 0);
select is((select visit_date from bookings where status = 'requested'), pg_temp.day(24),
  'even when a visit moves before an earlier one');

-- Days off
select pg_temp.act_as(5);
select set_day_off(pg_temp.day(40), true);
select set_day_off(pg_temp.day(40), true);
select is((select count(*)::int from cleaner_days_off), 1, 'a day off, once');
select throws_ok($$ select set_day_off(pg_temp.day(-1), true) $$, 'P0001', 'date_not_available', 'not in the past');
select throws_ok($$ insert into cleaner_days_off values (pg_temp.id(5), pg_temp.day(3)) $$, '42501', null,
  'and only through the function');
select pg_temp.act_as(8);
insert into b values ('off', pg_temp.book(jsonb_build_object('visit_date', pg_temp.day(40))));
select is((select count(*)::int from cleaner_days_off), 0, 'nobody else sees it');
select is(pg_temp.asked((select id from b where name = 'off')), '6', 'no offer on a day off');
select throws_ok($$ select set_day_off(pg_temp.day(3), true) $$, '42501', null, 'a customer has none');
select pg_temp.act_as(6);
select set_day_off(pg_temp.day(40), true);
select is(pg_temp.asked((select id from b where name = 'off')), '', 'an open offer that day goes away');
select set_day_off(pg_temp.day(40), false);
reset role;
select private.check_requests();
select is(pg_temp.asked((select id from b where name = 'off')), '6', 'and comes back with the day');
update cleaners set status = 'closed' where user_id = pg_temp.id(5);
select is((select count(*)::int from cleaner_days_off), 0, 'a closed account leaves none behind');

select * from finish();
rollback;
