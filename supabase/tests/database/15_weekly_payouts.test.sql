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

insert into cleaners (user_id, email, status, display_name)
select pg_temp.id(n), 'person' || n || '@example.com', 'approved', 'Cleaner ' || n from generate_series(5, 7) n;
insert into cleaner_accounts (cleaner_id, stripe_account, ready)
values (pg_temp.id(5), 'acct_5', true), (pg_temp.id(6), 'acct_6', false);
create function pg_temp.monday(n integer default 0) returns timestamptz language sql as $$
  select (private.payout_week() + 7 * n)::timestamp at time zone 'America/Toronto';
$$;
-- A finished visit of $195 and tax: $146.25 for the cleaner.
create function pg_temp.visit(p_name text, p_cleaner integer, p_at timestamptz) returns void
language plpgsql as $$
declare
  b uuid;
begin
  perform pg_temp.act_as(3);
  b := (create_booking(jsonb_build_object(
    'request_id', gen_random_uuid(), 'language', 'en', 'contact_name', 'Test Person',
    'contact_phone', '+14165550123', 'street', '1 Example Street', 'unit', '',
    'postal_code', 'M6K 3P6', 'city_id', 'toronto', 'home_type', 'condo', 'bedrooms', 2,
    'bathrooms', 1, 'clean_type', 'standard', 'extras', '[]'::jsonb, 'has_pets', false,
    'customer_has_supplies', false, 'photo_consent', false, 'access_method', 'home',
    'access_code', '', 'notes', '', 'visit_date', pg_temp.day(10), 'window_start', 9,
    'frequency', 'once', 'photo_paths', '[]'::jsonb), 22035) ->> 'id')::uuid;
  perform set_config('role', 'postgres', true);
  update bookings set status = 'finished', cleaner_id = pg_temp.id(p_cleaner), finished_at = now(),
    payment_required = true where id = b;
  insert into payments (booking_id, cleaner_id, kind, status, amount_cents, captured_cents,
    platform_cents, captured_at, stripe_payment)
  values (b, pg_temp.id(p_cleaner), 'visit', 'captured', 22035, 22035, 7410, p_at, 'pi_' || p_name);
end;
$$;
create function pg_temp.of(p_name text) returns uuid language sql as $$
  select id from payments where stripe_payment = 'pi_' || p_name;
$$;
-- What Stripe is asked to send, by visit.
create function pg_temp.sends() returns text language sql as $$
  select coalesce(string_agg(stripe_payment || ' ' || amount_cents, ', ' order by stripe_payment), '')
  from private.payment_work where op = 'transfer';
$$;
create function pg_temp.pay(answer jsonb default '{"ok": true}') returns void language sql as $$
  select report_payment((w ->> 'id')::uuid, jsonb_build_object('op', w ->> 'op', 'amount_cents',
    w -> 'amount_cents', 'stripe_transfer', case when (answer ->> 'ok')::boolean then 'tr_' || (w ->> 'id') end) || answer)
  from jsonb_array_elements(take_payment_work()) w;
$$;
create function pg_temp.refund(p_name text, p_cents integer) returns void language sql as $$
  insert into refunds (payment_id, amount_cents, reason, status) values (pg_temp.of(p_name), p_cents, 'x', 'done');
  update payments set refunded_cents = refunded_cents + p_cents where id = pg_temp.of(p_name);
$$;

-- The week before, and nothing else
delete from private.payout_runs;
select pg_temp.visit('a', 5, pg_temp.monday() - interval '1 minute');
select pg_temp.visit('b', 5, pg_temp.monday() - interval '2 days');
select pg_temp.visit('new', 5, pg_temp.monday() + interval '1 minute');
select pg_temp.visit('nobank', 6, pg_temp.monday() - interval '1 day');
insert into payments (booking_id, cleaner_id, kind, status, amount_cents, captured_cents, captured_at, stripe_payment)
select booking_id, cleaner_id, 'tip', 'captured', 2000, 2000, captured_at, 'pi_tip' from payments where id = pg_temp.of('a');
insert into payments (booking_id, cleaner_id, kind, status, amount_cents, captured_cents, captured_at, stripe_payment, stripe_account)
select booking_id, cleaner_id, 'late_fee', 'captured', 4500, 4500, captured_at, 'pi_direct', 'acct_5'
from payments where id = pg_temp.of('a');
select pg_temp.act_as(5);
select is(get_my_payouts() ->> 'next_cents', '45875', 'the cleaner sees what they are owed: three visits and a tip');
select throws_ok($$ select get_payouts() $$, '42501', 'not_allowed', 'and not what others are');
select throws_ok($$ select retry_payout(gen_random_uuid()) $$, '42501', 'not_allowed', 'or tries again');
select throws_ok($$ select * from private.payouts $$, '42501', null, 'the tables are closed');
reset role;
select private.make_payouts(private.payout_week());
select is(pg_temp.sends(), 'pi_a 14625, pi_b 14625, pi_tip 2000',
  'the cleaner''s part of last week, with the whole tip. Not this week, not what was paid direct');
select is((select string_agg(amount_cents::text, ',') from private.payouts), '31250',
  'one payout, and none without bank details');
select private.make_payouts(private.payout_week());
select is((select count(*)::int from private.payouts), 1, 'once a week');

-- Never twice
select is((select w ->> 'account' from jsonb_array_elements(take_payment_work()) w limit 1), 'acct_5', 'to their account');
select is(jsonb_array_length(take_payment_work()), 0, 'the same work is not handed out twice');
update private.payout_items set next_try_at = now();
select pg_temp.pay('{"ok": false, "error": "Insufficient funds"}');
select is((select sent_at from private.payouts), null, 'a failure is not a payout');
select is(jsonb_array_length(take_payment_work()), 0, 'and waits an hour or more');
update private.payout_items set attempts = 8;
select pg_temp.act_as(1);
select is(get_payouts() #>> '{payouts,0,stuck}', 'true', 'after 8 tries a person has to look');
select is(get_payouts() #>> '{payouts,0,last_error}', 'Insufficient funds', 'and sees why');
select retry_payout((get_payouts() #>> '{payouts,0,id}')::uuid);
reset role;
select pg_temp.pay();
select is(pg_temp.sends(), '', 'all sent');
select isnt((select sent_at from private.payouts), null, 'and it says so');
select is((select data ->> 'payout_cents' from private.outbox where kind = 'payout_sent'), '31250', 'the cleaner is told once');
update cleaner_accounts set ready = true where cleaner_id = pg_temp.id(6);
select pg_temp.act_as(5);
select is(get_my_payouts() ->> 'next_cents', '14625', 'only this week is left');

-- Refunds. $50 of $220.35 takes $33.19 from the cleaner, as in the books.
reset role;
select pg_temp.refund('a', 5000);
select is((select -sum(cleaner)::int from private.book_entries(true) where kind = 'refund'), 3319, 'the books say so');
select pg_temp.refund('new', 5000);
select pg_temp.visit('report', 5, pg_temp.monday() + interval '1 hour');
insert into problems (booking_id, reported_by, kind, details)
select booking_id, pg_temp.id(3), 'missed', 'The tub' from payments where id = pg_temp.of('report');
select pg_temp.visit('fight', 5, pg_temp.monday() + interval '1 hour');
select payment_news('pi_fight', 'disputed');
select pg_temp.act_as(5);
select is(get_my_payouts() - 'payouts' - 'next_day', '{"next_cents": 7987, "waiting_cents": 29250}',
  'a refund after the payout comes off the next one, and an open report or dispute waits');
reset role;
select private.make_payouts(private.payout_week() + 7);
select is(pg_temp.sends(), 'pi_new 7987, pi_nobank 14625', 'so does the transfer, and bank details added later work');
select is((select string_agg(i.amount_cents::text, ',' order by i.amount_cents) from private.payout_items i
  join private.payouts o on o.id = i.payout_id where o.week = private.payout_week() + 7), '-3319,11306,14625',
  'each visit keeps its own part');
select pg_temp.pay();

-- Then the report is settled, the dispute is won, and a refund is larger than what is owed
update problems set resolved_at = now(), resolution = 'x';
select payment_news('pi_fight', 'dispute_won');
select pg_temp.refund('report', 22035);
select pg_temp.refund('fight', 22035);
select pg_temp.refund('b', 22035);
select private.make_payouts(private.payout_week() + 14);
select is(pg_temp.sends(), '', 'nothing is sent to someone who was paid too much');
select is((select sum(cents)::int from private.cleaner_dues where cleaner_id = pg_temp.id(5)), -14625, 'it stays to be made up');
select pg_temp.visit('later', 5, pg_temp.monday(2));
select pg_temp.visit('later2', 5, pg_temp.monday(2));
select private.make_payouts(private.payout_week() + 21);
select is((select sum(amount_cents)::int from private.payment_work where op = 'transfer'), 14625, 'from later visits');
select is((select sum(amount_cents)::int from private.payouts where cleaner_id = pg_temp.id(5)),
  (select sum(captured_cents - refunded_cents - platform_cents + round(platform_cents::numeric * refunded_cents / captured_cents))::int
   from payments where cleaner_id = pg_temp.id(5) and stripe_account is null), 'in the end, exactly their part');

-- Closing the account
select throws_ok($$ update cleaners set status = 'closed' where user_id = pg_temp.id(5) $$, 'P0001',
  'account_busy', 'not while money is on its way');
select pg_temp.pay();
select lives_ok($$ update cleaners set status = 'closed' where user_id = pg_temp.id(5) $$, 'then it can close');

select * from finish();
rollback;
