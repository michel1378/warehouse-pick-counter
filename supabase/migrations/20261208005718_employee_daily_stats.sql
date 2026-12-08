-- Aggregate before returning data so PostgREST's row limit cannot truncate a
-- busy employee's report. Return one JSON value, including for long periods.
create or replace function public.employee_daily_stats(
  p_employee_id uuid,
  p_from timestamptz,
  p_to timestamptz,
  p_timezone text default 'Europe/Moscow'
)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with counts as (
    select
      (s.scanned_at at time zone p_timezone)::date as day,
      count(*) as successful,
      0::bigint as duplicates
    from public.scans s
    where s.employee_id = p_employee_id
      and s.scanned_at >= p_from
      and s.scanned_at < p_to
    group by 1

    union all

    select
      (a.attempted_at at time zone p_timezone)::date as day,
      0::bigint as successful,
      count(*) as duplicates
    from public.scan_attempts a
    where a.employee_id = p_employee_id
      and a.attempted_at >= p_from
      and a.attempted_at < p_to
      and not a.success
      and (a.reason = 'duplicate' or a.duplicate_of is not null)
    group by 1
  ), daily as (
    select day, sum(successful)::bigint as successful, sum(duplicates)::bigint as duplicates
    from counts
    group by day
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object('day', day::text, 'successful', successful, 'duplicates', duplicates)
      order by day desc
    ),
    '[]'::jsonb
  )
  from daily;
$$;

-- The admin page calls this on the server after checking the admin session.
revoke all on function public.employee_daily_stats(uuid, timestamptz, timestamptz, text)
  from public, anon, authenticated;
grant execute on function public.employee_daily_stats(uuid, timestamptz, timestamptz, text)
  to service_role;
