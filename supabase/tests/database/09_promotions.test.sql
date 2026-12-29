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
create function pg_temp.book(total integer, code text, changes jsonb default '{}') returns uuid
language sql as $$
  select (create_booking(jsonb_build_object(
    'request_id', gen_random_uuid(), 'language', 'en', 'contact_name', 'Test Person',
    'contact_phone', '+14165550123', 'street', '1 Example Street', 'unit', '',
    'postal_code', 'M6K 3P6', 'city_id', 'toronto', 'home_type', 'condo', 'bedrooms', 2,
    'bathrooms', 1, 'clean_type', 'standard', 'extras', '[]'::jsonb, 'has_pets', false,
    'customer_has_supplies', false, 'photo_consent', false, 'access_method', 'home',
    'access_code', '', 'notes', '', 'visit_date', pg_temp.day(10), 'window_start', 9,
    'frequency', 'once', 'photo_paths', '[]'::jsonb, 'promo_code', code) || changes,
    total) ->> 'id')::uuid;
$$;
create function pg_temp.promo(changes jsonb) returns uuid language sql as $$
  select create_promotion(jsonb_build_object('code', 'HELLO20', 'percent_bps', 2000,
    'amount_cents', null, 'min_subtotal_cents', 0, 'city_ids', null, 'starts_on', pg_temp.day(0),
    'ends_on', pg_temp.day(0), 'max_uses', null, 'first_booking_only', false) || changes);
$$;
insert into auth.users (id, email)
select pg_temp.id(n), 'person' || n || '@example.com' from generate_series(1, 8) n;
select private.make_owner('person1@example.com');
insert into admin_users (user_id, email, job_role_id)
values (pg_temp.id(2), 'person2@example.com', (select id from job_roles where name_en = 'Operator'));

-- The platform's share
select is(array_agg(distinct value), '{2500}', 'the platform keeps 25% in every city')
from settings where key = 'commission';

-- Making promotions
select pg_temp.act_as(2);
select throws_ok($$ select pg_temp.promo('{}') $$, '42501', 'not_allowed', 'an operator cannot make one');
select lives_ok($$ select get_promotions() $$, 'but can look');
select pg_temp.act_as(3);
select throws_ok($$ select get_promotions() $$, '42501', 'not_allowed', 'a customer cannot');
select pg_temp.act_as(1);
select lives_ok($$ select pg_temp.promo('{"code": "hello 20"}') $$, 'the owner makes one');
select throws_ok($$ select pg_temp.promo('{}') $$, 'P0001', 'code_taken', 'each code once');
select throws_ok($$ select pg_temp.promo('{"code":"A26", "percent_bps":2600}') $$, 'P0001',
  'discount_above_share', 'never more than the platform keeps');
select throws_ok($$ select pg_temp.promo('{"code":"A40", "percent_bps":null, "amount_cents":4000}') $$,
  'P0001', 'discount_above_share', '$40 is too much on the smallest clean');
select lives_ok($$ select pg_temp.promo('{"code":"FORTY", "percent_bps":null, "amount_cents":4000,
  "min_subtotal_cents":16000, "city_ids":["toronto"]}') $$, 'and fine from $160');
select throws_ok($$ select pg_temp.promo(jsonb_build_object('code', 'OLD', 'ends_on', pg_temp.day(-1),
  'starts_on', pg_temp.day(-2))) $$, 'P0001', 'promo_ended', 'not in the past');
select pg_temp.promo('{"code":"FIRST", "percent_bps":1000, "first_booking_only":true}');
select pg_temp.promo('{"code":"ONCE", "percent_bps":1000, "max_uses":1}');
select pg_temp.promo('{"code":"PARIS", "percent_bps":1000, "city_ids":["montreal"]}');
select pg_temp.promo(jsonb_build_object('code', 'LATER', 'starts_on', pg_temp.day(1), 'ends_on', pg_temp.day(2)));

-- Using them
reset role;
set local role anon;
select is(check_promotion('hello20', 'toronto', 19500), 3900, 'a visitor sees the discount on its last day');
reset role;
select pg_temp.act_as(3);
select throws_ok($$ select check_promotion('NOPE', 'toronto', 19500) $$, 'P0001', 'promo_unknown', 'unknown');
select throws_ok($$ select check_promotion('PARIS', 'toronto', 19500) $$, 'P0001', 'promo_not_here', 'elsewhere');
select throws_ok($$ select check_promotion('LATER', 'toronto', 19500) $$, 'P0001', 'promo_not_started', 'later');
select throws_ok($$ select check_promotion('FORTY', 'toronto', 15900) $$, 'P0001', 'promo_minimum', 'too small');
select throws_ok($$ select pg_temp.book(22035, 'HELLO20') $$, 'P0001', 'price_changed',
  'the total must be the discounted one');
create temp table made as
  select pg_temp.book(17628, 'HELLO20', '{"frequency":"weekly"}') as id;
grant all on made to authenticated;
select is((select quote - 'minutes' from bookings), '{"lines": [{"code": "base", "cents": 19500},
  {"code": "promotion", "cents": -3900}], "subtotal": 15600, "taxes": [{"code": "hst", "cents": 2028}],
  "total": 17628, "discount_bps": 1500, "repeat_total": 18730}', 'the customer sees it, with less tax');
select throws_ok($$ select check_promotion('HELLO20', 'toronto', 19500) $$, 'P0001', 'promo_used', 'once each');
select throws_ok($$ select check_promotion('FIRST', 'toronto', 19500) $$, 'P0001', 'promo_first_only',
  'not a first booking any more');
select pg_temp.act_as(4);
select throws_ok($$ select pg_temp.book(17628, 'HELLO20') $$, 'P0001', 'promo_used',
  'nor again with the same phone and another email');
select throws_ok($$ select pg_temp.book(19832, 'FIRST') $$, 'P0001', 'promo_first_only', 'same here');
select pg_temp.book(19832, 'ONCE', '{"contact_phone":"+14165550124"}');
select pg_temp.act_as(5);
select throws_ok($$ select check_promotion('ONCE', 'toronto', 19500) $$, 'P0001', 'promo_used_up', 'the limit holds');
select pg_temp.act_as(4);
select cancel_booking(id, 0) from bookings;
select pg_temp.act_as(5);
select is(check_promotion('ONCE', 'toronto', 19500), 1950, 'a cancelled request gives its use back');

-- The cleaner's pay
reset role;
select is((select pay_cents || '/' || promo_cents from bookings where id = (select id from made)),
  '14625/3900', 'the cleaner is paid on the full $195');
insert into cleaners (user_id, email, status, display_name, phone)
values (pg_temp.id(6), 'person6@example.com', 'approved', 'Ana', '+14165550106');
update bookings set status = 'arrived', cleaner_id = pg_temp.id(6) where id = (select id from made);
insert into price_requests (booking_id, extra_cents, reason) select id, 4000, 'More work' from made;
select pg_temp.act_as(6);
select is(get_jobs() -> 0 ->> 'subtotal_cents', '19500', 'and sees the price before the discount');
select pg_temp.act_as(3);
select answer_price((select id from price_requests), true);
reset role;
select is((select pay_cents || '/' || total_cents from bookings where id = (select id from made)),
  '17625/22148', 'an added price is paid in full: $235 less 25%, and $196 + HST for the customer');
insert into private.auto_repeats (user_id) values (pg_temp.id(3));
update bookings set status = 'finished' where id = (select id from made);
select is((select total_cents || '/' || promo_cents || '/' || pay_cents from bookings
  where plan_id is not null and id <> (select id from made)), '18730/0/12431',
  'the next visit is at the repeat price, without the promotion');
select set_config('request.jwt.claims', '', true);
update settings set value = 1000 where key = 'commission';
select is(check_promotion('HELLO20', 'toronto', 10000), 1000, 'a lower share later on limits the discount');
update settings set value = 2500 where key = 'commission';

-- Who agreed
select pg_temp.act_as(5);
select is(get_offer_choices(), null, 'nobody agrees by default');
select save_offer_choices(true, true, '+14165550125', 'toronto', 'fr', 'offers_page');
select throws_ok($$ select save_offer_choices(true, true, '416', 'toronto', 'fr', 'offers_page') $$,
  '23514', null, 'texts need a real number');
select pg_temp.act_as(7);
select save_offer_choices(true, false, null, 'montreal', 'en', 'booking');
select pg_temp.act_as(3);
select save_offer_choices(true, false, null, 'toronto', 'en', 'booking');
select throws_ok($$ select * from private.offer_choices $$, '42501', null, 'the list is private');

-- Sending
select pg_temp.act_as(1);
create temp table p as select (x ->> 'id')::uuid as id, x ->> 'code' as code
  from jsonb_array_elements(get_promotions() -> 'promotions') x;
create function pg_temp.send(c text, channel text, test boolean default false, fr text default '')
returns integer language sql as $$
  select send_promotion((select id from p where code = c), channel, 'Hi', coalesce(nullif(fr, ''), 'Allô'), test);
$$;
select throws_ok($$ select pg_temp.send('FIRST', 'email') $$, 'P0001', 'address_needed',
  'nothing goes out without a mailing address');
select save_mailing_address('PO Box 1, Toronto ON M5V 1A1');
reset role;
update private.offer_settings set sms_ready = false;
select pg_temp.act_as(1);
select throws_ok($$ select pg_temp.send('FIRST', 'sms') $$, 'P0001', 'sms_not_ready', 'no text account');
select throws_ok($$ select send_promotion((select id from p where code = 'FIRST'), 'email', 'Hi', ' ', false) $$,
  'P0001', 'note_needs_both', 'both languages or none');
select throws_ok($$ select pg_temp.send('LATER', 'email') $$, 'P0001', 'promo_ended', 'only while it runs');
select is(pg_temp.send('FIRST', 'email'), 2, 'goes to those who agreed and never booked');
select throws_ok($$ select pg_temp.send('FIRST', 'email') $$, 'P0001', 'already_sent', 'once');
select is(pg_temp.send('PARIS', 'email'), 1, 'only in its city');
select is(pg_temp.send('FORTY', 'email', true), 1, 'a test is always possible');
select pg_temp.act_as(2);
select throws_ok($$ select pg_temp.send('ONCE', 'email') $$, '42501', 'not_allowed', 'only owners send');

-- One of them says stop before their message leaves.
reset role;
create temp table token as select token from private.offer_choices where user_id = pg_temp.id(5);
grant all on token to anon;
set local role anon;
select is(stop_offers('nothing'), false, 'an unknown link does nothing');
select is(stop_offers((select token from token)), true, 'the link works without signing in');
select throws_ok($$ select take_promotion_messages() $$, '42501', null, 'visitors cannot take the messages');
reset role;
create temp table taken as select * from jsonb_array_elements(take_promotion_messages()) m(m);
select results_eq($$ select m ->> 'email', m -> 'promotion' ->> 'code' from taken order by 1, 2 $$,
  $$ values ('person1@example.com', 'FORTY'), ('person7@example.com', 'FIRST'), ('person7@example.com', 'PARIS') $$,
  'and gets nothing more');
select is(take_promotion_messages(), '[]', 'nothing is taken twice');
select report_promotion_message((m ->> 'id')::uuid, null, false) from taken;
select pg_temp.act_as(1);
select is((select (x -> 'sends' -> 0) - 'created_at' from jsonb_array_elements(get_promotions() -> 'promotions') x
  where x ->> 'code' = 'FIRST'), '{"channel":"email","people":2,"sent":1,"failed":1}', 'the owner sees how it went');
reset role;
select results_eq($$ select channel, address, agreed, place from private.offer_choice_log
  where user_id = pg_temp.id(5) order by id $$, $$ values
  ('email', 'person5@example.com', true, 'offers_page'), ('sms', '+14165550125', true, 'offers_page'),
  ('email', 'person5@example.com', false, 'link'), ('sms', '+14165550125', false, 'link') $$,
  'every choice is on record');

-- Texts
select is(private.may_text('2027-01-15 13:59+00'), false, 'no texts at 8:59 in the morning');
select is(private.may_text('2027-01-15 14:00+00'), true, 'from 9');
select is(private.may_text('2027-01-16 01:00+00'), false, 'until 8 in the evening');
update private.offer_settings set sms_ready = true;
update private.offer_choices set sms_ok = true, phone = '+14165550127' where user_id = pg_temp.id(7);
select pg_temp.act_as(1);
select is(pg_temp.send('HELLO20', 'sms'), 1, 'texts go to those who agreed to texts');
reset role;
select report_promotion_message(m.id, 'Opted out', true) from private.promotion_messages m
  join private.promotion_sends s on s.id = m.send_id where s.channel = 'sms';
select is((select sms_ok || '/' || email_ok from private.offer_choices where user_id = pg_temp.id(7)),
  'false/true', 'answering STOP ends the texts');

-- Ending one
select pg_temp.act_as(1);
select stop_promotion((select id from p where code = 'HELLO20'));
select throws_ok($$ select check_promotion('HELLO20', 'toronto', 19500) $$, 'P0001', 'promo_ended', 'it ends at once');
select is((select count(*)::int from change_history where item = 'promotion'), 7, 'all of it is in the history');

-- Deleting the account
select pg_temp.act_as(7);
select lives_ok($$ select delete_my_account() $$, 'someone on the list can leave');
reset role;
select is((select place || agreed from private.offer_choice_log where user_id = pg_temp.id(7) order by id desc limit 1),
  'account_deletedfalse', 'the proof stays');
select private.forget_old_offer_choices();
select isnt((select count(*)::int from private.offer_choice_log where user_id = pg_temp.id(7)), 0, 'for now');
update private.offer_choice_log set at = now() - interval '3 years 1 day' where user_id = pg_temp.id(7);
select private.forget_old_offer_choices();
select is((select count(*)::int from private.offer_choice_log where user_id = pg_temp.id(7)), 0, 'and goes after 3 years');

select * from finish();
rollback;
