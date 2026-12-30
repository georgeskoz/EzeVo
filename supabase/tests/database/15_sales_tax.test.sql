begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'owner@example.com'),
  ('00000000-0000-0000-0000-000000000003', 'customer@example.com'),
  ('00000000-0000-0000-0000-000000000004', 'ana@example.com'),
  ('00000000-0000-0000-0000-000000000005', 'ben@example.com');
select private.make_owner('owner@example.com');
insert into cleaners (user_id, email, legal_name) values
  ('00000000-0000-0000-0000-000000000004', 'ana@example.com', 'Ana Example'),
  ('00000000-0000-0000-0000-000000000005', 'ben@example.com', 'Ben Example');

create function pg_temp.act_as(n integer) returns void language sql as $$
  select set_config('role', 'authenticated', true),
    set_config('request.jwt.claims',
      json_build_object('sub', '00000000-0000-0000-0000-00000000000' || n)::text, true);
$$;
create function pg_temp.day(n integer) returns date language sql as $$
  select (now() at time zone 'America/Toronto')::date + n;
$$;
create function pg_temp.book(p_day integer, p_total integer, changes jsonb default '{}') returns uuid
language sql as $$
  select (create_booking(jsonb_build_object(
    'request_id', gen_random_uuid(), 'language', 'en', 'contact_name', 'Test Person',
    'contact_phone', '+14165550123', 'street', '1 Example Street', 'unit', '',
    'postal_code', 'M6K 3P6', 'city_id', 'toronto', 'home_type', 'condo', 'bedrooms', 2,
    'bathrooms', 1, 'clean_type', 'standard', 'extras', '[]'::jsonb, 'has_pets', false,
    'customer_has_supplies', false, 'access_method', 'home', 'notes', '', 'photo_consent', true,
    'visit_date', pg_temp.day(p_day), 'window_start', 9,
    'frequency', 'once', 'photo_paths', '[]'::jsonb) || changes, p_total) ->> 'id')::uuid;
$$;
create function pg_temp.register(p jsonb) returns void language sql as $$ select save_tax_settings(p) $$;
create temp table v (name text primary key, id uuid);
grant all on v to authenticated;

-- ------------------------------------------------------------- before registering
select is((quote_clean('toronto', 2, 1, 'standard', '{}', 'weekly') - 'lines' - 'minutes' - 'discount_bps'),
  '{"subtotal": 19500, "taxes": [], "total": 19500, "repeat_total": 16575}', 'the price is the whole price');
set local role anon;
select is((select count(*)::int from province_taxes), 0, 'an older app sees no tax to add');
select is((quote_clean('toronto', 2, 1, 'standard', '{}', 'once') ->> 'total')::int, 19500, 'a visitor sees it too');
reset role;
select pg_temp.act_as(3);
insert into v values ('before', pg_temp.book(10, 19500));
select throws_ok($$ select pg_temp.book(10, 22035) $$, 'P0001', 'price_changed', 'nobody is charged tax');
insert into v values ('weekly', pg_temp.book(3, 19500, '{"frequency": "weekly"}'));
reset role;
select is((select total_cents - pay_cents from bookings where id = (select id from v where name = 'before')),
  4875, 'EzeVo keeps its 25%, and no tax');

-- ---------------------------------------------- who may start it, and what it takes
select pg_temp.act_as(3);
select throws_ok($$ select save_tax_settings('{}') $$, '42501', 'not_allowed', 'a customer may not');
select throws_ok($$ select get_sales() $$, '42501', 'not_allowed', 'or see the sales');
reset role;
select pg_temp.act_as(1);
select is((select count(*)::int from province_taxes), 3, 'the admin site knows the rates');
select save_tax_settings(jsonb_build_object('gst_hst_since', pg_temp.day(8)));
select is((select count(*)::int from province_taxes where since is not null), 0, 'a date without a number starts nothing');
select save_tax_settings(jsonb_build_object('gst_hst_since', pg_temp.day(8), 'gst_hst_number', '123 RT0001'));
select results_eq('select code, since from province_taxes order by code',
  $$ values ('gst', pg_temp.day(8)), ('hst', pg_temp.day(8)), ('qst', null::date) $$, 'each tax has its own day');
select is((get_sales() ->> 'untaxed')::int, 1, 'and the visit booked without it is counted');
reset role;

-- ------------------------------------------------------------- the day decides
select pg_temp.act_as(3);
insert into v values ('day 7', pg_temp.book(7, 19500));
insert into v values ('day 8', pg_temp.book(8, 22035));
select is(quote_clean('montreal', 2, 1, 'standard', '{}', 'once', 9, false, pg_temp.day(8)) -> 'taxes',
  '[{"code": "gst", "cents": 825}]', 'no QST before that registration');
select is(preview_time((select id from v where name = 'day 7'), 9), 19500, 'an older app asks without the day');
select is(preview_time((select id from v where name = 'day 7'), 9, pg_temp.day(12)), 22035, 'moved past the day, it is taxed');
select throws_ok($$ select move_booking((select id from v where name = 'day 7'), pg_temp.day(12), 9, 19500) $$,
  'P0001', 'price_changed', 'and never without the customer seeing it');
select lives_ok($$ select move_booking((select id from v where name = 'day 7'), pg_temp.day(12), 9, 22035) $$, 'they accept');
select lives_ok($$ select move_booking((select id from v where name = 'day 8'), pg_temp.day(5), 9, 19500) $$, 'moved before it, it is not');
reset role;
select is((select total_cents || ' ' || pay_cents from bookings where id = (select id from v where name = 'day 7')),
  '22035 14625', 'the cleaner gets the same');
select is((select total_cents from bookings where id = (select id from v where name = 'before')), 19500,
  'a visit booked earlier keeps its price');

-- The next visit of a plan, and an added price
update bookings set status = 'no_match' where id = (select id from v where name = 'weekly');
select private.book_next_visit(b) from bookings b where id = (select id from v where name = 'weekly');
select is((select total_cents from bookings where frequency = 'weekly' and visit_date = pg_temp.day(10)), 18730,
  'the next visit of a plan is taxed: $165.75 + HST');
update bookings set status = 'arrived', cleaner_id = '00000000-0000-0000-0000-000000000004'
where id = (select id from v where name = 'before');
insert into price_requests (id, booking_id, extra_cents, reason)
values ('90000000-0000-0000-0000-000000000001', (select id from v where name = 'before'), 4000, 'Larger');
select pg_temp.act_as(3);
select answer_price('90000000-0000-0000-0000-000000000001', true);
reset role;
select is((select total_cents from bookings where id = (select id from v where name = 'before')), 26555,
  'a new price on a taxed day has the tax: $235 + HST');

-- A promotion
select is(private.quote_with_promotion(quote_clean('toronto', 2, 1, 'standard', '{}', 'once'), 'toronto', 3900,
  pg_temp.day(8)) ->> 'total', '17628', 'the tax is on the price after a promotion');

-- ------------------------------------------------------------------ the $30,000
create function pg_temp.pay(p_booking uuid, p_kind text, p_total integer, p_platform integer, p_live boolean,
  p_at timestamptz, p_cleaner integer default 4) returns uuid language sql as $$
  insert into payments (booking_id, cleaner_id, kind, status, amount_cents, captured_cents, platform_cents, live, captured_at)
  values (p_booking, ('00000000-0000-0000-0000-00000000000' || p_cleaner)::uuid, p_kind, 'captured', p_total, p_total,
    p_platform, p_live, p_at) returning id;
$$;
create function pg_temp.warnings() returns text language sql as $$
  select coalesce(string_agg((data ->> 'sales_cents') || ' ' || (data ->> 'passed'), ', ' order by data ->> 'sales_cents'), '')
  from private.outbox where kind = 'sales_limit' and app = 'admin'
    and user_id = '00000000-0000-0000-0000-000000000001';
$$;
delete from private.outbox;
insert into bookings (id, customer_id, request_id, city_id, language, contact_name, contact_phone, street, postal_code,
  home_type, bedrooms, bathrooms, clean_type, has_pets, customer_has_supplies, photo_consent, access_method, visit_date,
  window_start, starts_at, frequency, quote, total_cents, late_cancel_fee_cents, late_cancel_cleaner_share_cents,
  free_cancel_hours, commission_bps, status, cleaner_id)
select '80000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000003', gen_random_uuid(), 'toronto', 'en',
  'Test', '+14165550123', '1 Example', 'M6K 3P6', 'condo', 1, 1, 'standard', false, false, false, 'home', pg_temp.day(0), 9, now(),
  'once', '{"lines": [], "subtotal": 2400000, "taxes": [{"code": "hst", "cents": 312000}], "total": 2712000, "minutes": 60}',
  2712000, 4500, 3500, 24, 2500, 'finished', '00000000-0000-0000-0000-000000000004';
select pg_temp.pay('80000000-0000-0000-0000-000000000001', 'visit', 2712000, 912000, false, now());
select private.check_sales_limit();
select is(pg_temp.warnings(), '', 'test payments never count');
select pg_temp.act_as(1);
select is((get_sales(true) -> 'quarters' -> 0 ->> 'cents')::int, 2400000, 'unless asked for, before tax');
select is(jsonb_array_length(get_sales() -> 'quarters'), 5, 'five quarters');
reset role;
update payments set live = true;
select private.check_sales_limit();
select private.check_sales_limit();
select is(pg_temp.warnings(), '2400000 false', 'at 80% the owner is told, once');
select pg_temp.act_as(1);
select throws_ok($$ select save_tax_settings('{"other_sales_quarter": 5, "other_sales_year": 4}') $$, 'P0001',
  'value_out_of_range', 'a quarter is part of its year');
select save_tax_settings('{"other_sales_quarter": 0, "other_sales_year": 600000}');
reset role;
select private.check_sales_limit();
select is(pg_temp.warnings(), '2400000 false', 'exactly $30,000 is not over it');
update tax_settings set other_sales_year = 600001;
select private.check_sales_limit();
select private.check_sales_limit();
select is(pg_temp.warnings(), '2400000 false, 3000001 true', 'one cent more is, once, with the company''s other sales');
delete from private.outbox;
update tax_settings set limit_warned = 0, gst_hst_number = '1', gst_hst_since = '2020-01-01', qst_number = '1', qst_since = '2020-01-01';
select private.check_sales_limit();
select is(pg_temp.warnings(), '', 'a registered company needs no warning');

-- ---------------------------------------------------------------- statements
update tax_settings set gst_hst_number = null;
delete from payments;
-- $200 for a clean with $20 off from a promotion, and 13% tax on $180
update bookings set quote = '{"lines": [], "subtotal": 18000, "taxes": [{"code": "hst", "cents": 2340}], "total": 20340, "minutes": 60}',
  total_cents = 20340, promo_cents = 2000, pay_cents = 15000 where id = '80000000-0000-0000-0000-000000000001';
create temp table m as select (date_trunc('month', pg_temp.day(0)) - interval '1 month')::date as start;
grant select on m to authenticated;
insert into v select 'visit', pg_temp.pay('80000000-0000-0000-0000-000000000001', 'visit', 20340, 5340, true, start + interval '5 days 12 hours') from m;
insert into v select 'tip', pg_temp.pay('80000000-0000-0000-0000-000000000001', 'tip', 1000, 0, true, start + interval '6 days') from m;
insert into refunds (payment_id, amount_cents, reason, status, done_at)
select v.id, 10170, 'Half', 'done', start + interval '7 days' from v, m where name = 'visit';
select results_eq($$ select kind, price, fee, pay, tax from private.statement_lines('00000000-0000-0000-0000-000000000004') order by day $$,
  $$ values ('visit', 20000, 5000, 15000, 2340), ('tip', 0, 0, 1000, 0), ('refund', -10000, -2500, -7500, -1170) $$,
  'the full price, EzeVo''s 25%, the pay, and the tax apart');
select pg_temp.act_as(4);
select is(jsonb_array_length(get_statement_lines()), 3, 'the cleaner reads their own');
reset role;
select pg_temp.act_as(5);
select is(get_statement_lines(), '[]', 'and nobody else''s');
reset role;
set local role anon;
select throws_ok($$ select get_statement_lines() $$, '42501', null, 'a visitor reads none');
reset role;
delete from private.outbox;
select private.queue_statements(start) from m;
select results_eq($$ select user_id, app, data ->> 'legal_name', jsonb_array_length(data -> 'lines'),
    (data ->> 'year_pay')::int, (data ->> 'test')::boolean from private.outbox $$,
  $$ values ('00000000-0000-0000-0000-000000000004'::uuid, 'cleaner', 'Ana Example', 3, 8500, false) $$,
  'one email, to the one who earned');
select private.queue_statements((start + interval '1 month')::date) from m;
select is((select count(*)::int from private.outbox), 1, 'and none for a month without money');

-- Weekly payouts, by the day they were sent
insert into private.payouts (cleaner_id, week, amount_cents, live, sent_at)
select '00000000-0000-0000-0000-000000000004'::uuid, start + 7, 8500, true, start + interval '1 month 2 days 12 hours' from m
union all select '00000000-0000-0000-0000-000000000004'::uuid, start + 14, 100, true, null from m;
select pg_temp.act_as(4);
select is(get_statement_payouts() #- '{0,id}', (select jsonb_build_array(jsonb_build_object(
  'day', (start + interval '1 month 2 days')::date, 'cents', 8500, 'test', false)) from m), 'the cleaner sees what was sent, and not what is still on its way');
reset role;
select pg_temp.act_as(5);
select is(get_statement_payouts(), '[]', 'and nobody else''s');
reset role;
set local role anon;
select throws_ok($$ select get_statement_payouts() $$, '42501', null, 'a visitor sees none');
reset role;
select private.queue_statements((start + interval '1 month')::date) from m;
select results_eq($$ select jsonb_array_length(data -> 'lines'), data #>> '{payouts,0,cents}' from private.outbox
  where data -> 'payouts' <> '[]' $$, $$ values (0, '8500') $$, 'a month with only a payout gets a statement');
select is(take_messages() -> 0 ->> 'email', 'ana@example.com', 'it is ready to send');
select is((select count(*)::int from cron.job where jobname in ('check-sales-limit', 'queue-statements')), 2, 'both run by themselves');

select * from finish();
rollback;
