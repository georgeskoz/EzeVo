begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

create function pg_temp.id(n integer) returns uuid language sql immutable as $$
  select ('00000000-0000-0000-0000-00000000000' || n)::uuid;
$$;
create function pg_temp.act_as(n integer) returns void language sql as $$
  select set_config('role', 'authenticated', true),
    set_config('request.jwt.claims', json_build_object('sub', pg_temp.id(n))::text, true);
$$;
insert into auth.users (id, email)
select pg_temp.id(n), 'person' || n || '@example.com' from generate_series(1, 9) n;
select private.make_owner('person1@example.com');
create function pg_temp.book() returns uuid language sql as $$
  select (create_booking(jsonb_build_object(
    'request_id', gen_random_uuid(), 'language', 'en', 'contact_name', 'Test Person',
    'contact_phone', '+14165550123', 'street', '1 Example Street', 'unit', '',
    'postal_code', 'M6K 3P6', 'city_id', 'toronto', 'home_type', 'condo', 'bedrooms', 2,
    'bathrooms', 1, 'clean_type', 'standard', 'extras', '[]'::jsonb, 'has_pets', false,
    'customer_has_supplies', false, 'photo_consent', false, 'access_method', 'home',
    'access_code', '', 'notes', '', 'visit_date', current_date + 10, 'window_start', 9,
    'frequency', 'weekly', 'photo_paths', '[]'::jsonb), 22035) ->> 'id')::uuid;
$$;
create function pg_temp.ops() returns text language sql as $$
  select coalesce(string_agg(op, ', '), '') from private.payment_work;
$$;

-- Payouts wait while a problem is open
insert into cleaners (user_id, email, status, display_name)
select pg_temp.id(n), 'person' || n || '@example.com', 'approved', 'Cleaner ' || n from generate_series(5, 6) n;
insert into cleaner_accounts (cleaner_id, stripe_account, ready)
select pg_temp.id(n), 'acct_' || n, true from generate_series(5, 6) n;
select pg_temp.act_as(3);
create temp table made as select pg_temp.book() as id;
grant all on made to authenticated;
reset role;
update bookings set status = 'finished', cleaner_id = pg_temp.id(5), finished_at = now(),
  payment_required = true where id = (select id from made);
select is(pg_temp.ops(), '', 'nothing to do without a report');
select pg_temp.act_as(3);
select report_problem((select id from made), 'missed', 'The oven', '{}');
reset role;
select is(pg_temp.ops(), 'hold_payouts', 'a report holds the payouts of that cleaner only');
select is(take_payment_work() #>> '{0,account}', 'acct_5', 'on their account');
select is(jsonb_array_length(take_payment_work()), 0, 'handed out once at a time');
select report_payment(pg_temp.id(5), '{"op": "hold_payouts", "ok": false, "error": "x"}');
select is(pg_temp.ops(), 'hold_payouts', 'a failure is tried again');
select report_payment(pg_temp.id(5), '{"op": "hold_payouts", "ok": true}');
select report_payment(pg_temp.id(5), '{"op": "hold_payouts", "ok": true}');
select is(pg_temp.ops(), '', 'then they stay held');
select is((select count(*) from private.outbox where kind = 'payouts_held'), 1::bigint, 'the cleaner is told once');
select pg_temp.act_as(5);
select is(get_my_payout_status(), 'held', 'and sees it');
select pg_temp.act_as(1);
select resolve_problem((select id from problems), 'We gave a refund');
reset role;
select is(pg_temp.ops(), 'resume_payouts', 'settling it lets them go');
select report_payment(pg_temp.id(5), '{"op": "resume_payouts", "ok": true}');
select is(pg_temp.ops(), '', 'once');
select pg_temp.act_as(5);
select is(get_my_payout_status(), 'ready', 'and they are paid as usual');

-- Blocking a customer
select throws_ok($$ select block_customer(pg_temp.id(3), 'No') $$, '42501', 'not_allowed', 'cleaners cannot block');
select throws_ok($$ select get_blocked_customers() $$, '42501', 'not_allowed', 'nor see who is');
select throws_ok($$ select private.report_money(pg_temp.id(5), '{}') $$, '42501', null, 'nor report payments');
select pg_temp.act_as(3);
create temp table coming as select pg_temp.book() as id;
grant all on coming to authenticated;
select pg_temp.act_as(1);
select throws_ok($$ select block_customer(pg_temp.id(3), ' ') $$, 'P0001', 'reason_required', 'a block needs a reason');
select block_customer(pg_temp.id(3), 'Threatened a cleaner');
select is(get_blocked_customers() ->> pg_temp.id(3)::text, 'Threatened a cleaner', 'admins see it');
select pg_temp.act_as(3);
select throws_ok($$ select pg_temp.book() $$, 'P0001', 'account_blocked', 'no new bookings');
select is((select status from bookings where id = (select id from coming)), 'requested', 'what was booked stays');
reset role;
select is((select count(*) from repeat_plans where stopped_at is null), 0::bigint, 'repeat visits stop');
update bookings set status = 'finished', cleaner_id = pg_temp.id(5), finished_at = now()
where id = (select id from coming);
-- Three: the first visit, the next one it had already booked, and the one just finished.
select is((select count(*) from bookings), 3::bigint, 'so finishing one books no other');
update bookings set status = 'cancelled', cancelled_at = now() where status = 'requested';

select pg_temp.act_as(3);
select delete_my_account();
reset role;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000033', 'Person3@example.com');
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-000000000033"}', true), set_config('role', 'authenticated', true);
select throws_ok($$ select pg_temp.book() $$, 'P0001', 'account_blocked', 'a new account does not undo it');
select pg_temp.act_as(1);
select block_customer(pg_temp.id(3), null);
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-000000000033"}', true);
select lives_ok($$ select pg_temp.book() $$, 'lifting it does');

-- The team
select throws_ok($$ select save_admin('person2@example.com', 'owner', true, true) $$, '42501', 'not_allowed',
  'nobody makes themselves an admin');
select pg_temp.act_as(1);
select throws_ok($$ select save_admin('nobody@example.com', 'operator', true, true) $$, 'P0001', 'no_such_user',
  'they must have signed in');
select throws_ok($$ select save_admin('PERSON1@example.com', 'operator', true, true) $$, 'P0001', 'not_yourself',
  'an owner cannot step down alone');
select save_admin(' Person2@example.com ', 'operator', true, false);
select results_eq($$ select role, can_edit_prices, can_review_cleaners from admin_users where user_id = pg_temp.id(2) $$,
  $$ values ('operator', true, false) $$, 'an operator with one right');
select pg_temp.act_as(2);
select throws_ok($$ select save_admin('person4@example.com', 'owner', true, true) $$, '42501', 'not_allowed',
  'operators do not add admins');
select throws_ok($$ select remove_admin(pg_temp.id(1)) $$, '42501', 'not_allowed', 'nor remove them');
select pg_temp.act_as(1);
select throws_ok($$ select remove_admin(pg_temp.id(1)) $$, 'P0001', 'not_yourself', 'the owner stays');
select remove_admin(pg_temp.id(2));
select is((select count(*) from admin_users), 1::bigint, 'an owner removes an operator');

select * from finish();
rollback;
