begin;
create extension if not exists pgtap with schema extensions;
select plan(24);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'owner@example.com'),
  ('00000000-0000-0000-0000-000000000002', 'operator@example.com'),
  ('00000000-0000-0000-0000-000000000003', 'customer@example.com');
select private.make_owner('owner@example.com');
insert into public.admin_users (user_id, email, job_role_id)
values ('00000000-0000-0000-0000-000000000002', 'operator@example.com',
  (select id from job_roles where name_en = 'Operator'));

create function pg_temp.act_as(n integer) returns void language sql as $$
  select set_config('role', 'authenticated', true),
    set_config('request.jwt.claims',
      json_build_object('sub', '00000000-0000-0000-0000-00000000000' || n)::text, true);
$$;

-- Visitors
set local role anon;
select is((select value from settings where key = 'base_2' and city_id = 'toronto'), 19500,
  'a visitor reads prices');
select is((select count(*)::int from settings where key = 'commission'), 0,
  'a visitor cannot read the commission');
select throws_ok($$ select * from change_history $$, '42501', null, 'a visitor cannot read history');
select throws_ok($$ update settings set value = 1 $$, '42501', null, 'a visitor cannot change prices');
select throws_ok($$ select save_settings('home_cleaning', '[]') $$, '42501', null,
  'a visitor cannot call save');
reset role;

-- Customers and operators
select pg_temp.act_as(3);
select throws_ok($$ select save_settings('home_cleaning',
  '[{"key":"base_2","city_id":"toronto","old":19500,"value":100}]') $$, '42501', 'not_allowed',
  'a customer cannot change prices');
select is((select count(*)::int from admin_users), 0, 'a customer cannot list admins');
select pg_temp.act_as(2);
select throws_ok($$ select save_settings('home_cleaning',
  '[{"key":"base_2","city_id":"toronto","old":19500,"value":100}]') $$, '42501', 'not_allowed',
  'an operator cannot change prices by default');
select throws_ok($$ select set_service_status('home_cleaning', 'ottawa', 'active') $$, '42501',
  'not_allowed', 'an operator cannot open a service');
reset role;
update public.job_roles set rights = rights || '{"prices": "change"}' where name_en = 'Operator';
select pg_temp.act_as(2);
select lives_ok($$ select save_settings('home_cleaning',
  '[{"key":"base_2","city_id":"ottawa","old":18500,"value":18600}]') $$,
  'an operator with permission can');

-- The owner
select pg_temp.act_as(1);
select is((select count(*)::int from settings where key = 'commission'), 4, 'the owner reads the commission');
select is(save_settings('home_cleaning', '[
  {"key":"base_2","city_id":"toronto","old":19500,"value":19900},
  {"key":"extra_oven","city_id":null,"old":3000,"value":3500}]'), 2, 'the owner saves two prices');
select is((select value from settings where key = 'extra_oven'), 3500, 'the new price is stored');
select is((select old_value || '>' || new_value from change_history
  where item = 'base_2' and city_id = 'toronto'), '19500>19900', 'the change is in the history');
select is((select changed_by from change_history where item = 'extra_oven'),
  '00000000-0000-0000-0000-000000000001'::uuid, 'with who made it');
select throws_ok($$ select save_settings('home_cleaning',
  '[{"key":"base_2","city_id":"toronto","old":19500,"value":20000}]') $$, 'P0001',
  'changed_by_someone_else', 'an out-of-date edit is refused');
select throws_ok($$ select save_settings('home_cleaning',
  '[{"key":"base_1","city_id":"toronto","old":16500,"value":17000},
    {"key":"base_2","city_id":"toronto","old":19900,"value":0}]') $$, 'P0001',
  'value_out_of_range', 'a zero price is refused');
select is((select value from settings where key = 'base_1' and city_id = 'toronto'), 16500,
  'and nothing else in that save went through');
select throws_ok($$ select save_settings('home_cleaning',
  '[{"key":"base_2","city_id":"toronto","old":19900,"value":null}]') $$, 'P0001',
  'value_out_of_range', 'an empty price is refused');
select throws_ok($$ select save_settings('home_cleaning',
  '[{"key":"late_cancel_fee","city_id":"toronto","old":4500,"value":3000}]') $$, 'P0001',
  'cleaner_share_above_fee', 'the fee cannot drop below the cleaner''s part');
select lives_ok($$ select save_settings('home_cleaning',
  '[{"key":"late_cancel_fee","city_id":"toronto","old":4500,"value":3000},
    {"key":"late_cancel_cleaner_share","city_id":"toronto","old":3500,"value":2500}]') $$,
  'unless both change together');
select throws_ok($$ select set_service_status('handyman', 'toronto', 'active') $$, 'P0001',
  'service_not_ready', 'an unfinished service cannot be opened');
select lives_ok($$ select set_service_status('home_cleaning', 'ottawa', 'pilot') $$,
  'a finished one can');
select throws_ok($$ update settings set value = 5 $$, '42501', null,
  'even the owner cannot bypass the history');

select * from finish();
rollback;
