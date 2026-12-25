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
insert into cleaners (user_id, email, status, display_name)
values (pg_temp.id(5), 'person5@example.com', 'approved', 'Cleaner');
update category_cities set status = 'pilot' where category_id = 'home_cleaning';

-- Its price, and what the cleaner gets, whatever the prices and the share are today.
create function pg_temp.pay(
  p_id integer, p_city text, p_postal text, p_kind text, p_subtotal integer, p_taxes jsonb,
  p_cleaner integer, p_captured integer, p_day date, p_live boolean default true
) returns void language plpgsql as $$
declare
  b uuid := gen_random_uuid();
  tax integer := (select sum((x ->> 'cents')::integer) from jsonb_array_elements(p_taxes) x);
begin
  insert into bookings (id, customer_id, request_id, city_id, language, contact_name, contact_phone,
    street, postal_code, home_type, bedrooms, bathrooms, clean_type, has_pets, customer_has_supplies,
    photo_consent, access_method, visit_date, window_start, starts_at, frequency, quote, total_cents,
    late_cancel_fee_cents, late_cancel_cleaner_share_cents, free_cancel_hours, commission_bps)
  values (b, pg_temp.id(3), b, p_city, 'en', 'Test', '+14165550123', '1 Example', p_postal, 'condo',
    1, 1, 'standard', false, false, false, 'home', p_day, 9, p_day + interval '9 hours', 'once',
    jsonb_build_object('lines', '[]'::jsonb, 'subtotal', p_subtotal, 'taxes', p_taxes,
      'total', p_subtotal + tax, 'minutes', 120), p_subtotal + tax, 4500, 3500, 24, 2500);
  insert into payments (id, booking_id, cleaner_id, kind, status, amount_cents, captured_cents,
    platform_cents, captured_at, live)
  values (pg_temp.id(p_id), b, pg_temp.id(5), p_kind, 'captured', p_captured, p_captured,
    p_captured - p_cleaner, p_day + interval '12 hours', p_live);
end;
$$;
create function pg_temp.owed() returns text language sql as $$
  select concat_ws(' ', x ->> 'gst_hst', x ->> 'qst')
  from (select get_books('2026-01-01', '2026-12-20') -> 'owed' as x) y;
$$;
-- Entries of a kind, as "total gst_hst qst cleaner net".
create function pg_temp.lines(p_kind text, p_test boolean default false) returns text language sql as $$
  select string_agg(concat_ws(' ', x ->> 'province', x ->> 'total', x ->> 'gst_hst', x ->> 'qst',
    x ->> 'cleaner', x ->> 'net'), ', ' order by x ->> 'day', (x ->> 'total')::integer)
  from jsonb_array_elements(get_books('2026-01-01', '2026-12-20', p_test) -> 'entries') x
  where x ->> 'kind' = p_kind;
$$;

select pg_temp.pay(1, 'toronto', 'M6K 3P6', 'visit', 20000, '[{"code": "hst", "cents": 2600}]', 15000, 22600, '2026-03-02');
select pg_temp.pay(2, 'montreal', 'H2X 1Y4', 'visit', 20000,
  '[{"code": "gst", "cents": 1000}, {"code": "qst", "cents": 1995}]', 15000, 22995, '2026-03-03');
select pg_temp.pay(3, 'toronto', 'M6K 3P6', 'late_fee', 20000, '[{"code": "hst", "cents": 2600}]', 3500, 4500, '2026-03-04');
select pg_temp.pay(4, 'toronto', 'M6K 3P6', 'tip', 20000, '[{"code": "hst", "cents": 2600}]', 1000, 1000, '2026-03-05');
select pg_temp.pay(5, 'toronto', 'M6K 3P6', 'visit', 10000, '[{"code": "hst", "cents": 1300}]', 7500, 11300, '2026-03-06', false);

-- Who may look
select pg_temp.act_as(3);
select throws_ok($$ select get_books('2026-01-01', '2026-12-20') $$, '42501', 'not_allowed', 'customers cannot read the books');
select throws_ok($$ select save_expense('{}') $$, '42501', 'not_allowed', 'or add an expense');
select is((select count(*)::int from tax_settings), 0, 'or read the tax numbers');
reset role;
insert into admin_users (user_id, email, job_role_id)
select pg_temp.id(n), 'person' || n || '@example.com',
  (select id from job_roles where name_en = case n when 7 then 'Operator' else 'Accountant' end)
from generate_series(7, 8) n;
select pg_temp.act_as(7);
select throws_ok($$ select get_books('2026-01-01', '2026-12-20') $$, '42501', 'not_allowed', 'nor can an operator');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('receipts', 'x') $$, '42501', null, 'or add a receipt');
select pg_temp.act_as(8);

-- Income
select is(pg_temp.lines('visit'), 'ON 22600 2600 0 15000 5000, QC 22995 1000 1995 15000 5000',
  'the tax follows the home, and the share is what is left');
select is(pg_temp.lines('late_fee'), 'ON 4500 518 0 3500 482', 'a late fee includes its tax');
select is(pg_temp.lines('tip'), null, 'tips are not ours');
select is(pg_temp.lines('visit', true), 'ON 22600 2600 0 15000 5000, QC 22995 1000 1995 15000 5000, ON 11300 1300 0 7500 2500',
  'test payments only when asked for');
select is(pg_temp.owed(), '4118 1995', 'all of the tax is owed');

-- Refunds add up to the whole
reset role;
insert into refunds (payment_id, amount_cents, reason, status, done_at) values
  (pg_temp.id(2), 7665, 'x', 'done', '2026-04-01 12:00'),
  (pg_temp.id(2), 7665, 'x', 'done', '2026-04-02 12:00'),
  (pg_temp.id(2), 7665, 'x', 'done', '2026-04-03 12:00'),
  (pg_temp.id(1), 100, 'x', 'pending', null);
select pg_temp.act_as(8);
select is((select concat_ws(' ', sum((x ->> 'total')::int), sum((x ->> 'gst_hst')::int), sum((x ->> 'qst')::int),
    sum((x ->> 'cleaner')::int), sum((x ->> 'net')::int))
  from jsonb_array_elements(get_books('2026-01-01', '2026-12-20') -> 'entries') x where x ->> 'kind' = 'refund'),
  '-22995 -1000 -1995 -15000 -5000', 'three thirds give everything back, to the cent');
select is(pg_temp.owed(), '3118 0', 'and the tax with it');

-- Expenses
create function pg_temp.spend(n integer, p jsonb, p_replaces uuid default null) returns void language sql as $$
  select save_expense(jsonb_build_object('id', ('10000000-0000-0000-0000-00000000000' || n)::uuid,
    'paid_on', '2026-05-01', 'vendor', 'Shop', 'category', 'office') || p, p_replaces);
$$;
select pg_temp.spend(1, '{"total_cents": 11300, "gst_hst_cents": 1300, "province": "ON"}');
select pg_temp.spend(1, '{"total_cents": 11300, "gst_hst_cents": 1300, "province": "ON"}');
select is(pg_temp.lines('expense'), 'ON 11300 0 0 0 11300', 'sent twice is added once, and before registering the tax is a cost');
select save_tax_settings('{"gst_hst_number": "123456789 RT0001", "gst_hst_since": "2026-04-15", "qst_since": "2026-04-15", "income_tax_bps": 1120}');
select is(pg_temp.lines('expense'), 'ON 11300 1300 0 0 10000', 'after it, the tax comes back');
select pg_temp.spend(2, '{"total_cents": 11498, "gst_hst_cents": 500, "qst_cents": 998, "category": "meals"}');
select is(pg_temp.lines('expense'), 'ON 11300 1300 0 0 10000, 11498 250 499 0 10749', 'half of it for meals');
select pg_temp.spend(3, '{"total_cents": 1000, "category": "tax_gst_hst"}');
select is(pg_temp.owed(), '568 -499', 'less what is claimed back and what was sent');
select pg_temp.spend(4, '{"total_cents": 5650, "gst_hst_cents": 650}', '10000000-0000-0000-0000-000000000001');
select is(pg_temp.lines('expense'), '5650 650 0 0 5000, 11498 250 499 0 10749', 'a correction takes the place of the first');
select throws_ok($$ select pg_temp.spend(5, '{"total_cents": 5650}', '10000000-0000-0000-0000-000000000001') $$,
  'P0001', 'job_changed', 'once');
select void_expense('10000000-0000-0000-0000-000000000004');
select is(pg_temp.lines('expense'), '11498 250 499 0 10749', 'one can be taken out');
select is((select count(*)::int from expenses), 4, 'but the record stays');
select throws_ok($$ delete from expenses $$, '42501', null, 'for good');
select throws_ok(format($$ select pg_temp.spend(6, '%s') $$, p), 'P0001', e, d) from (values
  ('{"total_cents": 0}', 'value_out_of_range', 'no empty amount'),
  ('{"total_cents": 100, "gst_hst_cents": 100}', 'value_out_of_range', 'the tax is less than the total'),
  ('{"total_cents": -100, "gst_hst_cents": 5}', 'value_out_of_range', 'and on the same side of zero'),
  ('{"total_cents": 100, "paid_on": "2999-01-01"}', 'value_out_of_range', 'nothing from the future'),
  ('{"total_cents": 100, "vendor": " "}', 'value_out_of_range', 'a name is needed'),
  ('{"total_cents": 100, "receipt_path": "none"}', 'photo_missing', 'a receipt must be there')) x (p, e, d);

-- Dates are set when the money moves
reset role;
insert into payments (id, booking_id, cleaner_id, kind, amount_cents)
select pg_temp.id(9), booking_id, cleaner_id, 'visit', 100 from payments where id = pg_temp.id(1);
select is((select captured_at from payments where id = pg_temp.id(9)), null, 'not before');
update payments set status = 'captured', captured_cents = 100 where id = pg_temp.id(9);
update refunds set status = 'done' where status = 'pending';
select ok((select captured_at is not null from payments where id = pg_temp.id(9))
  and (select done_at is not null from refunds where amount_cents = 100), 'dates are kept');

select * from finish();
rollback;
