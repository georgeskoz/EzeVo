begin;
create extension if not exists pgtap with schema extensions;
select no_plan();
-- Registered long ago, so every price below has its tax. 15_sales_tax.test.sql is about before.
update tax_settings set gst_hst_number = '1', gst_hst_since = '2020-01-01', qst_number = '1', qst_since = '2020-01-01';

create function pg_temp.id(n integer) returns uuid language sql immutable as $$
  select ('00000000-0000-0000-0000-00000000000' || n)::uuid;
$$;
create function pg_temp.act_as(who uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
    set_config('request.jwt.claims', json_build_object('sub', who)::text, true);
$$;
create function pg_temp.day(n integer) returns date language sql as $$
  select (now() at time zone 'America/Toronto')::date + n;
$$;
create function pg_temp.book(d integer) returns uuid language sql as $$
  select (create_booking(jsonb_build_object(
    'request_id', gen_random_uuid(), 'language', 'en', 'contact_name', 'Test Person',
    'contact_phone', '+14165550123', 'street', '1 Example Street', 'unit', '',
    'postal_code', 'M6K 3P6', 'city_id', 'toronto', 'home_type', 'condo', 'bedrooms', 2,
    'bathrooms', 1, 'clean_type', 'standard', 'extras', '[]'::jsonb, 'has_pets', false,
    'customer_has_supplies', false, 'photo_consent', false, 'access_method', 'home',
    'access_code', '', 'notes', '', 'visit_date', pg_temp.day(d), 'window_start', 9,
    'frequency', 'once', 'photo_paths', '[]'::jsonb), 22035) ->> 'id')::uuid;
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

-- Report and block
select pg_temp.act_as(pg_temp.id(1));
insert into b values ('met', pg_temp.book(10)), ('waiting', pg_temp.book(12));
select throws_ok($$ select report_person((select id from b where name = 'met'), 'Rude', false) $$,
  'P0001', 'job_changed', 'nobody to report before someone accepts');
reset role;
update bookings set status = 'accepted', cleaner_id = pg_temp.id(5) where id = (select id from b where name = 'met');
select pg_temp.act_as(pg_temp.id(2));
select throws_ok($$ select report_person((select id from b where name = 'met'), 'Rude', false) $$,
  'P0001', 'job_changed', 'a stranger reports nobody');
select pg_temp.act_as(pg_temp.id(5));
select lives_ok($$ select report_person((select id from b where name = 'met'), ' Rude messages ', false) $$,
  'the cleaner reports the customer');
select is((get_chat((select id from b where name = 'met')) ->> 'open')::boolean, true, 'reporting alone closes nothing');
select pg_temp.act_as(pg_temp.id(1));
select is((select count(*)::integer from problems), 0, 'the customer cannot see that report');
select is(pg_temp.asked((select id from b where name = 'waiting')), '5 6', 'both were asked before');
select lives_ok($$ select report_person((select id from b where name = 'met'), 'Rude too', true) $$,
  'the customer reports and blocks');
select is(pg_temp.asked((select id from b where name = 'waiting')), '6', 'an open offer is taken back');
select is((get_chat((select id from b where name = 'met')) ->> 'open')::boolean, false, 'the conversation is closed');
insert into b values ('after', pg_temp.book(14));
select is(pg_temp.asked((select id from b where name = 'after')), '6', 'they are not matched again');
select throws_ok($$ select report_person((select id from b where name = 'met'), ' ', false) $$,
  '23514', null, 'it needs a reason');
reset role;
select is((select string_agg(details, ', ' order by details) from problems where kind = 'conduct'),
  'Rude messages, Rude too', 'our team has both');
select is((select count(*)::integer from private.outbox where kind like 'problem%'), 0, 'no message about either');

-- The reviewers' accounts
select throws_ok($$ select private.set_review_accounts('r@example.com', 's@example.com', 'short') $$,
  'P0001', 'password_too_short', 'a short password is refused');
create temp table before as select count(*) as n from private.outbox;
select private.set_review_accounts('Review@example.com', 'review.pro@example.com', 'a long password');
create temp table r as select side, user_id from private.review_accounts;
grant all on r to authenticated;
create function pg_temp.who(s text) returns uuid language sql as $$ select user_id from r where side = s $$;
select is((select count(*)::integer from auth.users u join r on r.user_id = u.id
  where u.encrypted_password = extensions.crypt('a long password', u.encrypted_password)
    and email_confirmed_at is not null), 2, 'both can sign in');
create function pg_temp.states() returns text language sql as $$
  select string_agg(status, ' ' order by status) from bookings
  where customer_id = (select user_id from private.review_accounts where side = 'customer');
$$;
select is(pg_temp.states(), 'accepted finished requested', 'three visits to look at');
select private.keep_review_accounts();
select is(pg_temp.states(), 'accepted finished requested', 'running it again adds nothing');
select is((select count(*) from private.outbox), (select n from before), 'nothing is mailed to them');
select is((select count(*)::integer from offers o join bookings x on x.id = o.booking_id
  where private.is_reviewer(o.cleaner_id) <> private.is_reviewer(x.customer_id)), 0,
  'real people never meet them');
select pg_temp.act_as(pg_temp.who('cleaner'));
select is(jsonb_array_length(get_offers()), 1, 'the cleaner has an offer');
select is(jsonb_array_length(get_jobs()), 2, 'and two jobs');
select lives_ok($$ select advance_job((x ->> 'id')::uuid, 'on_the_way')
  from jsonb_array_elements(get_jobs()) x where x ->> 'status' = 'accepted' $$, 'the job can start now');
select answer_offer((get_offers() -> 0 ->> 'booking_id')::uuid, false);
reset role;
select private.keep_review_accounts();
select pg_temp.act_as(pg_temp.who('cleaner'));
select is(jsonb_array_length(get_offers()), 1, 'a refused offer is followed by another');
select pg_temp.act_as(pg_temp.id(1));
insert into b values ('real', pg_temp.book(16));
select is(pg_temp.asked((select id from b where name = 'real')), '6', 'a real booking goes to real cleaners');

-- A day later
reset role;
update bookings set status = 'accepted', starts_at = now() - interval '1 day', visit_date = pg_temp.day(-1)
where status = 'on_the_way';
update bookings set visit_date = pg_temp.day(1), offers_until = now() + interval '1 hour'
where status = 'requested' and private.is_reviewer(customer_id);
select private.keep_review_accounts();
select is((select visit_date from bookings where status = 'accepted' and private.is_reviewer(customer_id)),
  pg_temp.day(0), 'the visit for today moves along');
select ok((select min(offers_until) > now() + interval '12 hours' and min(visit_date) = pg_temp.day(4)
  from bookings x where status = 'requested' and private.is_reviewer(customer_id)
    and exists (select 1 from offers where booking_id = x.id and status = 'open')), 'so does the offer');

-- Deleting
select pg_temp.act_as(pg_temp.who('customer'));
select lives_ok('select delete_my_account()', 'a reviewer can delete the account');
select pg_temp.act_as(pg_temp.id(1));
select throws_ok('select delete_my_account()', 'P0001', 'account_busy', 'others still settle their visits first');
reset role;
select private.keep_review_accounts();
select is(pg_temp.states(), 'accepted finished requested', 'and it is there again for the next reviewer');
select pg_temp.act_as(pg_temp.who('cleaner'));
select lives_ok('select delete_my_account()', 'the cleaner too');
reset role;
select lives_ok('select private.keep_review_accounts()', 'which also comes back');
select is((select status from cleaners where user_id = (
  select user_id from private.review_accounts where side = 'cleaner')), 'approved', 'approved');

select * from finish();
rollback;
