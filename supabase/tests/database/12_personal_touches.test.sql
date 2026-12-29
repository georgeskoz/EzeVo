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

-- What matters most
select pg_temp.act_as(3);
insert into b values ('one', pg_temp.book('{"frequency": "weekly"}'));
select set_focus((select id from b), '{kitchen,bathroom,kitchen}');
select is((select focus from bookings), '{bathroom,kitchen}', 'the customer chooses, without doubles');
select throws_ok($$ select set_focus((select id from b), '{kitchen,bathroom,dust,floors}') $$, 'P0001',
  'job_changed', 'three at most');
select throws_ok($$ select set_focus((select id from b), '{walls}') $$, 'P0001', 'job_changed',
  'only what this clean includes');
select pg_temp.act_as(4);
select throws_ok($$ select set_focus((select id from b), '{dust}') $$, 'P0001', 'job_changed', 'only their own');
insert into b values ('other', pg_temp.book());
select is((select focus from bookings), '{}', 'someone else at the same address starts with none');
reset role;
update bookings set status = 'accepted', cleaner_id = pg_temp.id(5) where id = (select id from b where name = 'one');
select pg_temp.act_as(5);
select is(get_jobs() -> 0 -> 'focus', '["bathroom", "kitchen"]', 'the cleaner sees it');

-- Running late
select throws_ok($$ select report_late((select id from b where name = 'one'), 20) $$, 'P0001', 'job_changed',
  'not days ahead');
reset role;
update bookings set status = 'on_the_way' where id = (select id from b where name = 'one');
select pg_temp.act_as(6);
select throws_ok($$ select report_late((select id from b where name = 'one'), 20) $$, 'P0001', 'job_changed',
  'not by someone else');
select pg_temp.act_as(5);
select throws_ok($$ select report_late((select id from b where name = 'one'), 500) $$, '23514', null,
  'only the offered times');
select report_late((select id from b where name = 'one'), 20);
select report_late((select id from b where name = 'one'), 20);
reset role;
select is((select string_agg(data ->> 'minutes', ' ') from private.outbox where kind = 'running_late'), '20',
  'the customer is told once');
select pg_temp.act_as(3);
select is((select late_minutes from bookings where status = 'on_the_way')::int, 20, 'and sees it');
reset role;
update bookings set starts_at = starts_at + interval '1 day' where id = (select id from b where name = 'one');
select is((select late_minutes from bookings where id = (select id from b where name = 'one')), null,
  'another day starts on time');
insert into private.auto_repeats (user_id) values (pg_temp.id(3));
update bookings set status = 'finished' where id = (select id from b where name = 'one');
select pg_temp.act_as(3);
select is((select focus from bookings where status = 'requested'), '{bathroom,kitchen}',
  'the next visit keeps the choice');
select throws_ok($$ select set_focus((select id from b where name = 'one'), '{dust}') $$, 'P0001',
  'job_changed', 'a finished visit does not change');

-- Compliments
select throws_ok($$ select leave_review((select id from b where name = 'one'), 5, '', '{rude}') $$, '23514',
  null, 'only the ready-made words');
select leave_review((select id from b where name = 'one'), 5, 'Lovely', '{thorough,on_time,thorough}');
select is(get_reviews((select id from b where name = 'one')) -> 'mine' -> 'compliments',
  '["on_time", "thorough"]', 'kept with the review');
select is(get_my_cleaner((select id from b where name = 'one')) -> 'compliments', '[]', 'hidden like the review');
select pg_temp.act_as(5);
select is(get_my_milestones() -> 'compliments', '[]', 'from the cleaner too');
select leave_review((select id from b where name = 'one'), 5, '', '{friendly}');
select is(get_my_milestones() -> 'compliments',
  '[{"kind": "on_time", "count": 1}, {"kind": "thorough", "count": 1}]', 'until both have written');
select is(get_my_rating() -> 'comments' -> 0 -> 'compliments', '["on_time", "thorough"]',
  'next to the comment too');
reset role;
select is((select compliments from reviews where author = 'cleaner'), '{}', 'customers get none');
update bookings set status = 'accepted', cleaner_id = pg_temp.id(5) where id = (select id from b where name = 'other');
update bookings set status = 'finished' where id = (select id from b where name = 'other');
select pg_temp.act_as(4);
select leave_review((select id from b where name = 'other'), 2, 'Not good', '{friendly}');
select is(get_reviews((select id from b where name = 'other')) -> 'mine' -> 'compliments', '[]',
  'none with a poor rating');

-- The admin site reads reviews through the team roles
reset role;
insert into public.admin_users (user_id, email, job_role_id)
  select pg_temp.id(9), 'person9@example.com', id from public.job_roles where name_en = 'Administrator';
select pg_temp.act_as(9);
select ok(get_all_reviews() @> '[{"compliments": ["on_time", "thorough"]}]', 'the admin site gets them too');

select * from finish();
rollback;
