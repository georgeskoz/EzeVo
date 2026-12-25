begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

create function pg_temp.id(n integer) returns uuid language sql immutable as $$
  select ('00000000-0000-0000-0000-00000000000' || n)::uuid;
$$;
create function pg_temp.act_as(n integer, p_method text default 'otp') returns void language sql as $$
  select set_config('role', 'authenticated', true),
    set_config('request.jwt.claims', json_build_object('sub', pg_temp.id(n),
      'amr', json_build_array(json_build_object('method', p_method)))::text, true);
$$;
insert into auth.users (id, email, email_confirmed_at)
select pg_temp.id(n), 'person' || n || '@example.com', now() from generate_series(1, 6) n;
select private.make_owner('person1@example.com');
create function pg_temp.job(p_name text) returns uuid language sql security definer as $$
  select id from public.job_roles where name_en = p_name;
$$;
create function pg_temp.person(p_email text, p_job text) returns jsonb language sql as $$
  select jsonb_build_object('email', p_email, 'name', 'Someone', 'position', 'Manager, Montreal',
    'superadmin', p_job = 'Superadmin', 'job_role_id', pg_temp.job(p_job));
$$;
create function pg_temp.refused(p_sql text, p_why text) returns text language sql as $$
  select throws_ok(p_sql, '42501', 'not_allowed', p_why);
$$;


-- Strangers
select pg_temp.act_as(2);
select is(open_admin(), null, 'a stranger is not let in');
select pg_temp.refused($$ select get_team() $$, 'and does not see the team');
select pg_temp.refused($$ select save_admin(pg_temp.person('person2@example.com', 'Superadmin')) $$,
  'nobody makes themselves a superadmin');
select throws_ok($$ select * from admin_invites $$, '42501', null, 'the invitations are closed');
select throws_ok($$ select * from job_roles $$, '42501', null, 'and the job roles');

-- The superadmin adds people
select pg_temp.act_as(1);
select is(open_admin() ->> 'superadmin', 'true', 'the owner is a superadmin');
select throws_ok($$ select save_admin(pg_temp.person('PERSON1@example.com', 'Operator')) $$, 'P0001',
  'not_yourself', 'who cannot step down by mistake');
select throws_ok($$ select remove_admin('person1@example.com') $$, 'P0001', 'not_yourself', 'nor leave');
select throws_ok($$ select save_admin(pg_temp.person('person2@example.com', 'No such job')) $$, 'P0001',
  'value_out_of_range', 'everyone needs a job role');
select save_admin(pg_temp.person(' Person2@example.com ', 'Customer support'));
select is(get_team() #>> '{people,1,position}', 'Manager, Montreal', 'with a position');
select is(get_team() #>> '{people,1,job_role,name_fr}', 'Service à la clientèle', 'and a job role');
select save_admin(pg_temp.person('person3@example.com', 'Accountant'));
select save_admin(pg_temp.person('person4@example.com', 'Superadmin'));
select save_admin(pg_temp.person('person5@example.com', 'Administrator'));

-- What each job role opens
select pg_temp.act_as(2);
select is(open_admin() #>> '{job_role,name_en}', 'Customer support', 'support is let in');
select is((select count(*) from settings where key = 'commission') > 0, true, 'support sees prices');
select pg_temp.refused($$ select save_settings('home_cleaning', '[]') $$, 'and does not change them');
select lives_ok($$ select get_payments() $$, 'support sees payments');
select pg_temp.refused($$ select refund_payment(pg_temp.id(9), 1, 'x') $$, 'and gives no refund');
select throws_ok($$ select block_customer(pg_temp.id(6), '') $$, 'P0001', 'reason_required', 'support may block a customer');
select throws_ok($$ select resolve_problem(pg_temp.id(9), 'x') $$, 'P0001', 'job_changed', 'and settle a problem');
select throws_ok($$ select hide_review(pg_temp.id(9), 'customer', '') $$, 'P0001', null, 'and hide a review');
select pg_temp.refused($$ select get_books('2026-01-01', '2026-12-31') $$, 'support does not see the books');
select pg_temp.refused($$ select get_promotions() $$, 'nor the promotions');
select pg_temp.refused($$ select decide_cleaner(pg_temp.id(9), 'approved', '') $$, 'nor approves cleaners');
select pg_temp.refused($$ select set_service_status('home_cleaning', 'ottawa', 'active') $$, 'nor opens a city');
select pg_temp.refused($$ select save_admin(pg_temp.person('person6@example.com', 'Operator')) $$, 'nor adds people');
select pg_temp.refused($$ select remove_admin('person3@example.com') $$, 'nor removes them');
select pg_temp.refused($$ select save_job_role(pg_temp.job('Customer support'), 'x', 'x', '{"prices": "change"}') $$,
  'nor gives more rights to a job role');
select pg_temp.refused($$ select delete_job_role(pg_temp.job('Marketing')) $$, 'nor deletes one');

select pg_temp.act_as(3);
select lives_ok($$ select get_books('2026-01-01', '2026-12-31') $$, 'the accountant sees the books');
select lives_ok($$ select save_tax_settings('{}') $$, 'and keeps them');
select is((select count(*) from settings where key = 'commission'), 0::bigint, 'the accountant sees no hidden prices');
select pg_temp.refused($$ select get_all_reviews() $$, 'nor reviews');
select pg_temp.refused($$ select get_cleaner_summaries() $$, 'nor cleaners');
select pg_temp.refused($$ select get_blocked_customers() $$, 'nor blocked customers');

select pg_temp.act_as(5);
select throws_ok($$ select refund_payment(pg_temp.id(9), 1, 'x') $$, 'P0001', 'value_out_of_range', 'an administrator may refund');
select pg_temp.refused($$ select set_payment_mode('test') $$, 'but not switch payments on');
select pg_temp.refused($$ select save_admin(pg_temp.person('person5@example.com', 'Superadmin')) $$,
  'nor make themselves a superadmin');

-- A second superadmin, and the main account
select pg_temp.act_as(4);
select throws_ok($$ select save_admin(pg_temp.person('person1@example.com', 'Operator')) $$, 'P0001',
  'main_account', 'nobody changes the main account');
select throws_ok($$ select remove_admin('person1@example.com') $$, 'P0001', 'main_account', 'nor removes it');
select lives_ok($$ select set_payment_mode('off') $$, 'another superadmin may do the rest');
select pg_temp.act_as(4, 'password');
select is(open_admin(), null, 'a password never opens the admin site');
select pg_temp.refused($$ select get_team() $$, 'whatever is asked');

-- Rights of a job role change at once
select pg_temp.act_as(1);
select throws_ok($$ select save_job_role(null, 'x', 'x', '{"team": "change"}') $$, 'P0001', 'value_out_of_range',
  'no job role manages the team');
select save_job_role(null, 'Night shift', 'Équipe de nuit', '{"bookings": "see"}');
select save_admin(pg_temp.person('person2@example.com', 'Night shift'));
select throws_ok($$ select delete_job_role(pg_temp.job('Night shift')) $$, 'P0001', 'job_role_in_use',
  'a job role in use stays');
select pg_temp.act_as(2);
select pg_temp.refused($$ select get_payments() $$, 'the new job role closes payments');
select pg_temp.refused($$ select block_customer(pg_temp.id(6), 'x') $$, 'and seeing is not changing');
select pg_temp.act_as(1);
select save_job_role(pg_temp.job('Night shift'), 'Night shift', 'Équipe de nuit', '{"payments": "see"}');
select pg_temp.act_as(2);
select lives_ok($$ select get_payments() $$, 'until it opens them');

-- Someone who has never signed in
select pg_temp.act_as(1);
select save_admin(pg_temp.person('New@example.com', 'Marketing'));
select is(jsonb_array_length(get_team() -> 'people'), 6, 'the superadmin sees who is still to come');
select pg_temp.act_as(2);
select is(jsonb_array_length(get_team() -> 'people'), 5, 'the others do not');
reset role;
insert into auth.users (id, email) values (pg_temp.id(7), 'new@example.com');
select pg_temp.act_as(7);
select is(open_admin(), null, 'an address that is not confirmed opens nothing');
reset role;
update auth.users set email_confirmed_at = now() where id = pg_temp.id(7);
select pg_temp.act_as(7, 'password');
select is(open_admin(), null, 'nor does a password');
select pg_temp.act_as(6);
select is(open_admin(), null, 'nor another address');
select pg_temp.act_as(7);
select is(open_admin() #>> '{job_role,name_en}', 'Marketing', 'their own does');
select lives_ok($$ select get_promotions() $$, 'with the rights of the job role');
select pg_temp.act_as(1);
select save_admin(pg_temp.person('gone@example.com', 'Marketing'));
select remove_admin('gone@example.com');
select remove_admin('new@example.com');
select is(jsonb_array_length(get_team() -> 'people'), 5, 'the superadmin removes people, and invitations');
select pg_temp.act_as(7);
select is(open_admin(), null, 'who are then out');
select pg_temp.refused($$ select get_promotions() $$, 'at once');

select * from finish();
rollback;
