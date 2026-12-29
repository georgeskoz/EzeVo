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
create function pg_temp.book(days integer) returns uuid language sql as $$
  select (create_booking(jsonb_build_object(
    'request_id', gen_random_uuid(), 'language', 'en', 'contact_name', 'Test Person',
    'contact_phone', '+14165550123', 'street', '1 Example Street', 'unit', '',
    'postal_code', 'M6K 3P6', 'city_id', 'toronto', 'home_type', 'condo', 'bedrooms', 2,
    'bathrooms', 1, 'clean_type', 'standard', 'extras', '[]'::jsonb, 'has_pets', false,
    'customer_has_supplies', false, 'photo_consent', false, 'access_method', 'home',
    'access_code', '', 'notes', '', 'visit_date', pg_temp.day(days), 'window_start', 9,
    'frequency', 'once', 'photo_paths', '[]'::jsonb), 22035) ->> 'id')::uuid;
$$;
-- What Stripe is asked for now, as "op amount platform-part".
create function pg_temp.work() returns text language sql as $$
  select coalesce(string_agg(concat_ws(' ', op, amount_cents, platform_cents), ', ' order by op), '')
  from private.payment_work;
$$;
-- Carries it all out, as run-payments would.
create function pg_temp.pay(answer jsonb default '{"ok": true}') returns void language sql as $$
  select report_payment((w ->> 'id')::uuid, jsonb_build_object('op', w ->> 'op', 'amount_cents',
    w -> 'amount_cents', 'platform_cents', w -> 'platform_cents',
    'stripe_payment', coalesce(w ->> 'stripe_payment', 'pi_' || (w ->> 'id'))) || answer)
  from jsonb_array_elements(take_payment_work()) w;
$$;
insert into cleaners (user_id, email, status, display_name, phone, languages, has_supplies, areas, slots)
select pg_temp.id(n), 'person' || n || '@example.com', 'approved', 'Cleaner ' || n,
  '+1416555010' || n, '{en}', true, '{toronto_west}', array(select (d * 100 + h)::smallint
    from generate_series(0, 6) d, unnest(array[9, 11, 13, 15]) h)
from generate_series(5, 6) n;
insert into cleaner_documents (cleaner_id, kind, path, status, expires_on)
select pg_temp.id(n), 'insurance', n || '.pdf', 'approved', pg_temp.day(300) from generate_series(5, 6) n;

-- Switching payments on
select pg_temp.act_as(3);
select throws_ok($$ select set_payment_mode('test') $$, '42501', 'not_allowed', 'only owners switch payments on');
select throws_ok($$ select take_payment_work() $$, '42501', null, 'people cannot take the work');
select pg_temp.act_as(1);
select throws_ok($$ select set_payment_mode('live') $$, '23514', null, 'real charges are impossible');
select set_payment_mode('test');
select is((select new_value from change_history where item = 'payments'), 'test', 'it is in the history');

select pg_temp.act_as(3);
select throws_ok($$ select pg_temp.book(10) $$, 'P0001', 'card_needed', 'a booking needs a card first');
reset role;
insert into payment_customers values
  (pg_temp.id(3), 'cus_3', 'cs_3', 'pm_3', 'visa', '4242', now() - interval '1 hour');
insert into cleaner_accounts values (pg_temp.id(5), 'acct_5', true);
select pg_temp.act_as(3);
select is(get_my_card(), '{"brand": "visa", "last4": "4242"}', 'the customer sees their card');
create temp table b as select pg_temp.book(10) as id;
grant all on b to authenticated;
reset role;
select is((select string_agg(right(cleaner_id::text, 1), '') from offers), '5',
  'only cleaners who can be paid get the offer');
select pg_temp.act_as(5);
select answer_offer((select id from b), true);

-- The hold
reset role;
select private.plan_payments();
select is(pg_temp.work(), '', 'nothing happens while cancelling is free');
update bookings set visit_date = pg_temp.day(0), starts_at = now() + interval '1 hour';
select private.plan_payments();
select private.plan_payments();
select is(pg_temp.work(), 'hold 22035 7410', 'then the price is held, once: the cleaner is due $146.25');
select pg_temp.act_as(5);
select throws_ok($$ select advance_job((select id from b), 'on_the_way') $$, 'P0001', 'payment_waiting',
  'nobody sets off before it is');
select is(get_job_payments() -> (select id::text from b) ->> 'waiting', 'true', 'and the cleaner sees why');
reset role;
select pg_temp.pay('{"ok": false, "refused": true, "error": "Your card was declined."}');
select is((select status from payments), 'failed', 'the bank can refuse');
select is((select count(*)::int from private.outbox where kind = 'card_declined'), 1, 'the customer is told');
select private.plan_payments();
select is(pg_temp.work(), '', 'and the same card is not tried again');
update payment_customers set payment_method = 'pm_new', card_saved_at = clock_timestamp() + interval '1 second';
select private.plan_payments();
select is(pg_temp.work(), 'hold 22035 7410', 'a new card is');
select is(take_payment_work() -> 0 ->> 'payment_method', 'pm_new', 'with its own number');
select is(take_payment_work(), '[]', 'the same work is not handed out twice');
update payments set next_try_at = now();
select pg_temp.pay();
select pg_temp.act_as(5);
select lives_ok($$ select advance_job((select id from b), 'on_the_way') $$, 'then they can set off');

-- A higher price is held before work starts
select advance_job((select id from b), 'arrived');
select request_price((select id from b), 4000, 'Third bedroom');
select pg_temp.act_as(3);
select answer_price((select id from price_requests), true);
select pg_temp.act_as(5);
select throws_ok($$ select advance_job((select id from b), 'in_progress') $$, 'P0001', 'payment_waiting',
  'a higher price must be held too');
reset role;
select private.plan_payments();
select is(pg_temp.work(), 'hold 26555 8930', 'the new total is held');
select pg_temp.pay();
select is(pg_temp.work(), 'release 22035 7410', 'and the old hold is let go');
select pg_temp.pay();
select pg_temp.act_as(5);
select advance_job((select id from b), 'in_progress');
select set_task((select id from b), t, true) from unnest(
  array['floors', 'dust', 'kitchen', 'appliances', 'bathroom', 'bins']) t;
select finish_job((select id from b), '{}');
reset role;
select is(pg_temp.work(), 'capture 26555 8930', 'finishing takes the money');
select pg_temp.pay();
select is((select captured_cents from payments where status = 'captured'), 26555, 'once');
select is(pg_temp.work(), '', 'and nothing is left to do');

-- Tips
select pg_temp.act_as(3);
select throws_ok($$ select add_tip((select id from b), 50) $$, 'P0001', 'value_out_of_range', 'a tip is at least $1');
select add_tip((select id from b), 2000);
select throws_ok($$ select add_tip((select id from b), 2000) $$, 'P0001', 'job_changed', 'one tip a visit');
reset role;
select is(pg_temp.work(), 'charge 2000 0', 'all of it goes to the cleaner');
select pg_temp.pay();
select pg_temp.act_as(5);
select is(get_job_payments() -> (select id::text from b) ->> 'tip_cents', '2000', 'who sees it');

-- Refunds
create temp table visit as select null::uuid as id;
grant all on visit to authenticated;
reset role;
update visit set id = (select id from payments where kind = 'visit' and status = 'captured');
select pg_temp.act_as(5);
select throws_ok($$ select refund_payment((select id from visit), 100, 'x') $$, '42501', 'not_allowed', 'only owners refund');
select throws_ok($$ select get_payments() $$, '42501', 'not_allowed', 'or see all payments');
select pg_temp.act_as(1);
select refund_payment((select id from visit), 5000, 'Tub missed');
select throws_ok($$ select refund_payment((select id from visit), 21556, 'x') $$, 'P0001', 'value_out_of_range',
  'never more than was paid');
reset role;
select is(pg_temp.work(), 'refund 5000 0', 'a refund is asked for');
select pg_temp.pay();
select is((select refunded_cents from payments where id = (select id from visit)), 5000, 'and recorded');
select payment_news((select stripe_payment from payments where id = (select id from visit)), 'disputed');
select pg_temp.act_as(1);
select ok((select bool_or(x ->> 'disputed_at' is not null) from jsonb_array_elements(get_payments()) x),
  'the owner sees a dispute');

-- Late cancellation, with and without a hold
select pg_temp.act_as(3);
create temp table late as select pg_temp.book(12) as id;
select pg_temp.act_as(5);
select answer_offer((get_offers() -> 0 ->> 'booking_id')::uuid, true);
reset role;
update bookings set starts_at = now() + interval '3 hours', created_at = now() - interval '1 day'
where id = (select id from late);
select private.plan_payments();
select pg_temp.pay();
select is((select count(*)::int from payments where status = 'held'), 1, 'held for the next visit');
grant all on late to authenticated;
select pg_temp.act_as(3);
select cancel_booking((select id from late), 4500);
reset role;
select private.plan_payments();
select matches(pg_temp.work(), '^capture 4500 \d+$', 'only the fee is taken from the hold');
delete from payments where booking_id = (select id from late);
select private.plan_payments();
select matches(pg_temp.work(), '^charge 4500 \d+$', 'or charged, when nothing was held yet');
select pg_temp.pay();
select private.plan_payments();
select is(pg_temp.work(), '', 'once');

-- The cleaner gives the job back
select pg_temp.act_as(3);
create temp table back as select pg_temp.book(14) as id;
grant all on back to authenticated;
select pg_temp.act_as(5);
select answer_offer((select id from back), true);
reset role;
update bookings set starts_at = now() + interval '3 hours' where id = (select id from back);
select private.plan_payments();
select pg_temp.pay();
select pg_temp.act_as(5);
select cleaner_cancel((select id from back));
reset role;
select is((select op from private.payment_work), 'release', 'the hold for that cleaner is let go');
select pg_temp.pay();

-- A card that never works
update bookings set status = 'accepted', cleaner_id = pg_temp.id(5), starts_at = now()
where id = (select id from back);
select private.plan_payments();
select is((select cancel_reason from bookings where id = (select id from back)), 'payment_failed',
  'without a hold the visit is cancelled when the day comes');
select is(pg_temp.work(), '', 'at no cost');

select * from finish();
rollback;
