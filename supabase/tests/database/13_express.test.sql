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
create function pg_temp.hour() returns integer language sql as $$
  select extract(hour from now() at time zone 'America/Toronto')::integer;
$$;
create function pg_temp.price(hour integer, express boolean, often text default 'once') returns integer
language sql as $$
  select (quote_clean('toronto', 2, 1, 'standard', '{}', often, hour, express) ->> 'total')::integer;
$$;
create function pg_temp.book(changes jsonb, total integer) returns uuid language sql as $$
  select (create_booking(jsonb_build_object(
    'request_id', gen_random_uuid(), 'language', 'en', 'contact_name', 'Test Person',
    'contact_phone', '+14165550123', 'street', '1 Example Street', 'unit', '',
    'postal_code', 'M6K 3P6', 'city_id', 'toronto', 'home_type', 'condo', 'bedrooms', 2,
    'bathrooms', 1, 'clean_type', 'standard', 'extras', '[]'::jsonb, 'has_pets', false,
    'customer_has_supplies', false, 'photo_consent', false, 'access_method', 'home',
    'access_code', '', 'notes', '', 'visit_date', pg_temp.day(10), 'window_start', 9,
    'frequency', 'once', 'photo_paths', '[]'::jsonb) || changes, total) ->> 'id')::uuid;
$$;
create function pg_temp.asap() returns uuid language sql as $$
  select pg_temp.book(jsonb_build_object('asap', true, 'visit_date', pg_temp.day(0),
    'window_start', pg_temp.hour()), pg_temp.price(pg_temp.hour(), true));
$$;
create function pg_temp.asked(b uuid) returns text language sql security definer as $$
  select coalesce(string_agg(right(cleaner_id::text, 1), ' ' order by cleaner_id), '')
  from public.offers where booking_id = b and status = 'open';
$$;
create function pg_temp.lines(q jsonb) returns text language sql as $$
  select string_agg(l ->> 'code' || ' ' || (l ->> 'cents'), ', ' order by n)
  from jsonb_array_elements(q -> 'lines') with ordinality as x (l, n);
$$;

-- 2 takes Express, 3 takes after-hours jobs, 4 takes both, 5 neither. 6 and 7 are customers.
insert into auth.users (id, email)
select pg_temp.id(n), 'person' || n || '@example.com' from generate_series(1, 9) n;
insert into cleaners (user_id, email, language, status, display_name, legal_name, phone, birth_date,
  languages, has_supplies, areas, slots, takes_express, takes_after_hours)
select pg_temp.id(n), 'person' || n || '@example.com', 'en', 'approved', 'Cleaner ' || n,
  'Cleaner ' || n, '+1416555010' || n, '1990-01-01', '{en}', true, '{toronto_west}',
  array(select d * 100 + h from generate_series(0, 6) d, unnest(array[9, 11, 13, 15]) h),
  n in (2, 4), n in (3, 4)
from generate_series(2, 5) n;
insert into cleaner_documents (cleaner_id, kind, path, status, expires_on)
select pg_temp.id(n), 'insurance', 'x' || n, 'approved', pg_temp.day(200) from generate_series(2, 5) n;

-- ------------------------------------------------------------------------ prices

select is(pg_temp.lines(quote_clean('toronto', 2, 1, 'standard', '{}', 'once', 9, false)), 'base 19500',
  'a planned morning costs what it always did');
select is(pg_temp.lines(quote_clean('toronto', 2, 1, 'standard', '{}', 'once', 9, true)),
  'base 19500, express 2500', 'Express adds its fee');
select is(pg_temp.lines(quote_clean('toronto', 2, 1, 'standard', '{}', 'once', 19, false)),
  'base 19500, after_hours 9750', 'an evening is time and a half');
select is(pg_temp.lines(quote_clean('toronto', 2, 1, 'standard', '{}', 'once', 19, true)),
  'base 19500, after_hours 9750', 'which takes the place of the Express fee');
select is(pg_temp.lines(quote_clean('toronto', 2, 1, 'standard', '{}', 'once', 15, false)),
  'base 19500, after_hours 3250', 'from 3 PM, a 3-hour visit has one hour after hours');
select is(pg_temp.lines(quote_clean('toronto', 1, 1, 'standard', '{}', 'once', 15, true)),
  'base 16500, express 2500', 'when little of it is after hours, the fee is the larger one');
select is(pg_temp.lines(quote_clean('toronto', 2, 1, 'standard', '{}', 'once', 5, true)),
  'base 19500, after_hours 6500', 'the night ends at 7 AM');
select is((quote_clean('toronto', 2, 1, 'standard', '{}', 'weekly', 19, false) ->> 'repeat_total')::int,
  28094, 'the repeat discount counts on the whole price');
select throws_ok($$ select quote_clean('toronto', 2, 1, 'standard', '{}', 'once', 24, false) $$,
  'P0001', 'invalid_booking', 'there is no 24th hour');

-- ------------------------------------------------------------- the tests run at any hour

update setting_definitions set min_value = 0, max_value = 24 where key like 'after_hours_%'
  and unit = 'hours';
create function pg_temp.make_it(what text) returns void language sql security definer as $$
  update public.settings set value = case when key = 'after_hours_start' or what = 'night' then 24 else 0 end
  where key in ('after_hours_start', 'after_hours_end');
$$;
create temporary table b (name text, id uuid);
grant all on b to authenticated;

-- ------------------------------------------------------------- as soon as possible

select pg_temp.make_it('day');
select pg_temp.act_as(6);
insert into b select 'day', pg_temp.asap();
select is((select status || ' ' || express || ' ' || total_cents || ' ' || late_cancel_fee_cents || ' '
    || late_cancel_cleaner_share_cents from bookings where id = (select id from b where name = 'day')),
  'requested true 24860 2500 1875', 'anyone can ask, at any hour');
select is(pg_temp.asked((select id from b where name = 'day')), '2 4',
  'by day it goes to everyone who takes Express');
select is(preview_cancellation((select id from b where name = 'day')), 0, 'free while we look');
select throws_ok($$ select pg_temp.book(jsonb_build_object('asap', true, 'visit_date', pg_temp.day(-1),
  'window_start', pg_temp.hour()), 24860) $$, 'P0001', 'price_changed', 'not for another day');
select throws_ok($$ select pg_temp.book(jsonb_build_object('asap', true, 'frequency', 'weekly',
  'visit_date', pg_temp.day(0), 'window_start', pg_temp.hour()), 24860) $$,
  'P0001', 'invalid_booking', 'and only once');
select throws_ok($$ select pg_temp.book('{"express":true}', 24860) $$, 'P0001', 'date_not_available',
  'Express is for today');

select pg_temp.act_as(2);
select is((get_offers() -> 0 ->> 'asap') || (get_offers() -> 0 ->> 'pay_cents'), 'true16500',
  'the cleaner gets 75% of the price with its fee');
reset role;
update bookings set visit_date = visit_date - 1, starts_at = starts_at - interval '1 hour'
  where id = (select id from b where name = 'day');
select pg_temp.act_as(2);
select answer_offer((select id from b where name = 'day'), true);
select is((get_jobs() -> 0 ->> 'visit_date')::date, pg_temp.day(0),
  'the visit counts from the moment someone takes it');
select lives_ok($$ select advance_job((select id from b where name = 'day'), 'on_the_way') $$,
  'and they can leave at once');
select pg_temp.act_as(4);
select throws_ok($$ select answer_offer((select id from b where name = 'day'), true) $$, 'P0001',
  'offer_gone', 'the first to accept gets it');
select pg_temp.act_as(6);
select is(preview_cancellation((select id from b where name = 'day')), 2500,
  'from then on cancelling costs the Express fee, even in the first minutes');
select throws_ok($$ select move_booking((select id from b where name = 'day'), pg_temp.day(8), 9) $$,
  'P0001', 'job_changed', 'and it cannot move');
select pg_temp.act_as(2);
select cleaner_cancel((select id from b where name = 'day'));
select is(pg_temp.asked((select id from b where name = 'day')), '4', 'if they cannot come, others are asked');
reset role;
select private.check_requests();
select is((select status from bookings where id = (select id from b where name = 'day')), 'requested',
  'with time to answer');
update bookings set offers_until = now() where id = (select id from b where name = 'day');
select private.check_requests();
select is((select status from bookings where id = (select id from b where name = 'day')), 'no_match',
  'nobody could come');
select pg_temp.act_as(6);
select is(preview_time((select id from b where name = 'day'), 9), 22035, 'a planned time has no fee');
select throws_ok($$ select choose_another_time((select id from b where name = 'day'), pg_temp.day(8), 9) $$,
  'P0001', 'price_changed', 'the customer sees the new price first');
select choose_another_time((select id from b where name = 'day'), pg_temp.day(8), 9, 22035);
select is((select status || ' ' || express || asap || ' ' || total_cents || ' ' || late_cancel_fee_cents
    from bookings where id = (select id from b where name = 'day')),
  'requested falsefalse 22035 4500', 'and it is an ordinary booking');
select is(pg_temp.asked((select id from b where name = 'day')), '2 3 4 5', 'for everyone with these hours');

-- -------------------------------------------------------------------- after hours

reset role;
select pg_temp.make_it('night');
select pg_temp.act_as(7);
insert into b select 'night', pg_temp.asap();
select is((select total_cents from bookings where id = (select id from b where name = 'night')), 33053,
  'at night the higher rate counts, not the fee');
select is(pg_temp.asked((select id from b where name = 'night')), '4',
  'and only those who take both are asked');
select move_booking((select id from b where name = 'night'), pg_temp.day(9), 9, 33053);
select is((select express || ' ' || total_cents from bookings
  where id = (select id from b where name = 'night')), 'false 33053', 'it can still be planned instead');

reset role;
update settings set value = 17 where key = 'after_hours_start';
update settings set value = 7 where key = 'after_hours_end';
select pg_temp.act_as(7);
insert into b select 'evening', pg_temp.book('{"window_start":19,"frequency":"weekly"}', 33053);
select is(pg_temp.asked((select id from b where name = 'evening')), '3 4',
  'a planned evening goes to those who take after-hours jobs');
select throws_ok($$ select pg_temp.book('{"window_start":18}', 33053) $$, '23514', null,
  'planned visits have fixed windows');
select throws_ok($$ select move_booking((select id from b where name = 'evening'), pg_temp.day(12), 9) $$,
  'P0001', 'price_changed', 'moving to the morning costs less, so an old app has to look again');
select is(preview_time((select id from b where name = 'evening'), 9), 22035, 'the morning price');
select move_booking((select id from b where name = 'evening'), pg_temp.day(12), 9, 22035);
select is((select total_cents || ' ' || (quote ->> 'repeat_total') from bookings
  where id = (select id from b where name = 'evening')), '22035 18730', 'is what it now costs');
select move_booking((select id from b where name = 'evening'), pg_temp.day(12), 21, 33053);

-- ------------------------------------------------------------------- the two switches

select pg_temp.act_as(3);
select ok(get_offers() @> '[{"window_start":21}]', 'the evening visit is among the offers');
select set_extra_work(false, false);
select is(pg_temp.asked((select id from b where name = 'evening')), '4', 'switched off, the offer goes');
select set_extra_work(false, true);
select is(pg_temp.asked((select id from b where name = 'evening')), '3 4', 'switched on, it is back at once');
select pg_temp.act_as(9);
select throws_ok($$ select set_extra_work(true, true) $$, '42501', null, 'only cleaners have them');

-- -------------------------------------------------------------------- past midnight

reset role;
update bookings set status = 'accepted', cleaner_id = pg_temp.id(3), visit_date = pg_temp.day(-1),
  starts_at = now() - interval '2 hours' where id = (select id from b where name = 'evening');
select pg_temp.act_as(3);
select lives_ok($$ select advance_job((select id from b where name = 'evening'), 'on_the_way') $$,
  'last evening''s visit still goes on after midnight');
reset role;
update bookings set status = 'accepted', starts_at = now() - interval '9 hours'
  where id = (select id from b where name = 'evening');
select pg_temp.act_as(3);
select throws_ok($$ select advance_job((select id from b where name = 'evening'), 'on_the_way') $$,
  'P0001', 'not_today', 'but not the next day');

-- ------------------------------------------------------------------- the example

reset role;
set local role anon;
select is(example_pay('toronto'), 14625, 'anyone sees what a two-bedroom clean pays');
select is((select count(*)::integer from settings where key = 'commission'), 0, 'and not our share');

select * from finish();
rollback;
