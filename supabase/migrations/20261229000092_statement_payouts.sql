-- A cleaner's statement also shows the weekly payouts of the month, by the day they were sent. They
-- are apart from what was earned, because a week's work is paid out the Monday after.

create function private.statement_payouts(p_cleaner uuid default null)
returns table (cleaner_id uuid, id uuid, day date, cents integer, test boolean)
language sql stable security definer set search_path = '' as $$
  select o.cleaner_id, o.id, (o.sent_at at time zone 'America/Toronto')::date, o.amount_cents, not o.live
  from private.payouts o
  where o.sent_at is not null and (p_cleaner is null or o.cleaner_id = p_cleaner);
$$;

-- The signed-in cleaner's own, for this year and last year.
create function public.get_statement_payouts() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(o) - 'cleaner_id' order by o.day, o.id), '[]')
  from private.statement_payouts((select auth.uid())) o
  where (select auth.uid()) is not null
    and o.day >= date_trunc('year', private.today()) - interval '1 year';
$$;

-- As before, with the payouts, and also for a month that has only a payout.
create or replace function private.queue_statements(p_month date) returns void
language sql security definer set search_path = '' as $$
  with l as materialized (select * from private.statement_lines()
    where day >= date_trunc('year', p_month) and day < p_month + interval '1 month'),
  earned as (
    select cleaner_id, test, sum(price) as year_price, sum(pay) as year_pay,
      jsonb_agg(to_jsonb(l) - 'cleaner_id' - 'id' - 'test' order by day, id)
        filter (where day >= p_month) as lines
    from l group by cleaner_id, test),
  sent as (
    select cleaner_id, test, jsonb_agg(jsonb_build_object('day', day, 'cents', cents) order by day, id) as payouts
    from private.statement_payouts()
    where day >= p_month and day < p_month + interval '1 month' group by cleaner_id, test)
  select private.queue_message(c.user_id, 'cleaner', 'statement', null, jsonb_build_object(
    'month', p_month, 'test', x.test, 'legal_name', c.legal_name, 'hst_number', c.hst_number,
    'lines', coalesce(x.lines, '[]'), 'payouts', coalesce(x.payouts, '[]'),
    'year_price', coalesce(x.year_price, 0), 'year_pay', coalesce(x.year_pay, 0)))
  from (select * from earned full join sent using (cleaner_id, test)) x
  join public.cleaners c on c.user_id = x.cleaner_id
  where x.lines is not null or x.payouts is not null;
$$;

revoke execute on function private.statement_payouts(uuid) from public, anon, authenticated;
revoke execute on function public.get_statement_payouts() from public, anon;
grant execute on function public.get_statement_payouts() to authenticated;
