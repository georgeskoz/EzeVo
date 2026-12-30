begin;
create extension if not exists pgtap with schema extensions;
select no_plan();
create temp table v (name text primary key, id uuid);
grant all on v to authenticated;

create function pg_temp.act_as(n integer) returns void language sql as $$
  select set_config('role', 'authenticated', true),
    set_config('request.jwt.claims',
      json_build_object('sub', '00000000-0000-0000-0000-00000000000' || n)::text, true);
$$;
create function pg_temp.book(p_frequency text) returns uuid language sql as $$
  select (create_booking(jsonb_build_object(
    'request_id', gen_random_uuid(), 'language', 'en', 'contact_name', 'Test Person',
    'contact_phone', '+14165550123', 'street', '1 Example Street', 'unit', '',
    'postal_code', 'M6K 3P6', 'city_id', 'toronto', 'home_type', 'condo', 'bedrooms', 2,
    'bathrooms', 1, 'clean_type', 'standard', 'extras', '[]'::jsonb, 'has_pets', false,
    'customer_has_supplies', false, 'access_method', 'door_code', 'access_code', '4321',
    'notes', '', 'photo_consent', true, 'visit_date', (now() at time zone 'America/Toronto')::date + 3,
    'window_start', 9, 'frequency', p_frequency, 'photo_paths', '[]'::jsonb), 19500) ->> 'id')::uuid;
$$;
-- As if the visit had been n days ago
create function pg_temp.finish(p_name text, n integer) returns void language sql as $$
  update bookings b set status = 'no_match', visit_date = d.day,
    plan_date = d.day
  from (select (now() at time zone 'America/Toronto')::date - n as day) d
  where b.id = (select id from v where name = p_name);
$$;
create function pg_temp.codes() returns text language sql as $$
  select private.forget_old_codes();
  select coalesce(string_agg(v.name, ' ' order by v.name), '') from v
  join booking_access_codes a on a.booking_id = v.id;
$$;
insert into auth.users (id, email)
select ('00000000-0000-0000-0000-00000000000' || n)::uuid, n || '@example.com' from generate_series(1, 2) n;

-- ---------------------------------------------------------------- the terms
select pg_temp.act_as(1);
select lives_ok($$ select accept_terms('customer', '1', 'fr') $$, 'a customer accepts');
select lives_ok($$ select accept_terms('customer', '1', 'en') $$, 'and may press twice');
select results_eq($$ select kind, version, language from terms_acceptances $$,
  $$ values ('customer', '1', 'fr') $$, 'the first yes is kept');
select throws_ok($$ select accept_terms('admin', '1', 'en') $$, '23514', null, 'only known kinds');
select throws_ok($$ insert into terms_acceptances values ('00000000-0000-0000-0000-000000000001', 'cleaner', '1', 'en') $$,
  '42501', null, 'nobody writes it directly');
select throws_ok($$ delete from terms_acceptances $$, '42501', null, 'or removes it');
select pg_temp.act_as(2);
select is((select count(*)::int from terms_acceptances), 0, 'others do not see it');
set local role anon;
select throws_ok($$ select accept_terms('customer', '1', 'en') $$, '42501', null, 'signed in only');
reset role;

-- --------------------------------------------------------------- door codes
select pg_temp.act_as(1);
insert into v values ('once', pg_temp.book('once')), ('weekly', pg_temp.book('weekly')),
  ('stopped', pg_temp.book('weekly')), ('coming', pg_temp.book('once'));
reset role;
update repeat_plans set stopped_at = now()
where id = (select plan_id from bookings where id = (select id from v where name = 'stopped'));
select pg_temp.finish(n, 7) from unnest(array['once', 'weekly', 'stopped']) n;
select is(pg_temp.codes(), 'coming once stopped weekly', 'all stay for 7 days');
select pg_temp.finish(n, 8) from unnest(array['once', 'weekly', 'stopped']) n;
select is(pg_temp.codes(), 'coming weekly', 'then they go, but not while a plan goes on');
select pg_temp.finish('weekly', 14);
select is(pg_temp.codes(), 'coming weekly', 'the next visit counts too');
select pg_temp.finish('weekly', 15);
select is(pg_temp.codes(), 'coming', 'an unanswered plan does not keep a code');
update repeat_plans p set first_date = b.plan_date from bookings b
where b.plan_id = p.id and b.id = (select id from v where name = 'weekly');
select pg_temp.act_as(1);
select throws_ok($$ select request_next_visit((get_repeats() #>> '{next,0,plan_id}')::uuid,
    (get_repeats() #>> '{next,0,visit_date}')::date) $$,
  'P0001', 'access_code_required', 'and it is not booked without one');
reset role;

-- The email with the contract names both sides
select private.queue_message('00000000-0000-0000-0000-000000000001', 'customer', 'accepted',
  (select id from v where name = 'coming'), '{}');
select is((select x #>> '{booking,contact_name}' from jsonb_array_elements(take_messages()) x
  where x ->> 'kind' = 'accepted'), 'Test Person', 'the customer is named in the email');

-- ------------------------------------------ the reviewers' visits, once tax has started
update tax_settings set gst_hst_number = '1', gst_hst_since = '2020-01-01';
select lives_ok($$ select private.review_visit('00000000-0000-0000-0000-000000000002',
  (now() at time zone 'America/Toronto')::date + 4, 13, false) $$, 'they are priced with tax');

select * from finish();
rollback;
