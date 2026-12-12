-- Event analytics for business accounts.
-- event_votes keeps one cumulative row per (user, event), so it has no history.
-- This log records every hype action (points added) with a timestamp,
-- which is what the weekly / monthly charts are built from.

create table if not exists public.event_vote_log (
  id bigint generated always as identity primary key,
  event_id uuid not null references public.events (id) on delete cascade,
  user_id uuid not null,
  points integer not null check (points > 0),
  created_at timestamptz not null default now()
);

create index if not exists event_vote_log_event_created_idx
  on public.event_vote_log (event_id, created_at);

-- No direct access: data is only exposed through get_event_vote_stats.
alter table public.event_vote_log enable row level security;

create or replace function public.log_event_vote()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_delta integer;
begin
  v_delta := coalesce(new.points_spent, 0)
    - case when tg_op = 'UPDATE' then coalesce(old.points_spent, 0) else 0 end;

  if v_delta > 0 then
    insert into public.event_vote_log (event_id, user_id, points)
    values (new.event_id, new.user_id, v_delta);
  end if;

  return new;
end;
$$;

drop trigger if exists event_votes_log_trigger on public.event_votes;
create trigger event_votes_log_trigger
  after insert or update of points_spent on public.event_votes
  for each row execute function public.log_event_vote();

-- Backfill existing votes once, so current events are not empty.
-- Uses event_votes.created_at when the column exists, otherwise now().
do $$
declare
  v_has_created_at boolean;
begin
  if exists (select 1 from public.event_vote_log) then
    return;
  end if;

  select exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'event_votes' and column_name = 'created_at'
  ) into v_has_created_at;

  if v_has_created_at then
    execute $sql$
      insert into public.event_vote_log (event_id, user_id, points, created_at)
      select event_id, user_id, points_spent, created_at
      from public.event_votes where points_spent > 0
    $sql$;
  else
    insert into public.event_vote_log (event_id, user_id, points)
    select event_id, user_id, points_spent
    from public.event_votes where points_spent > 0;
  end if;
end;
$$;

-- Daily votes / points for the last 7 or 30 days (Bucharest time),
-- plus the previous period's totals for comparison and all-time totals.
-- Business accounts only.
create or replace function public.get_event_vote_stats(p_event_id uuid, p_period text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_days integer;
  v_today date := (now() at time zone 'Europe/Bucharest')::date;
  v_start date;
  v_prev_start date;
  v_result jsonb;
begin
  if not exists (
    select 1 from public.profiles
    where id = auth.uid() and account_type = 'business'
  ) then
    raise exception 'Only business accounts can view event analytics.';
  end if;

  v_days := case p_period when 'month' then 30 else 7 end;
  v_start := v_today - (v_days - 1);
  v_prev_start := v_start - v_days;

  with log as (
    select (created_at at time zone 'Europe/Bucharest')::date as day, user_id, points
    from public.event_vote_log
    where event_id = p_event_id
  ),
  days as (
    select generate_series(v_start, v_today, interval '1 day')::date as day
  )
  select jsonb_build_object(
    'days', coalesce((
      select jsonb_agg(jsonb_build_object(
        'day', d.day,
        'votes', (select count(*) from log l where l.day = d.day),
        'points', (select coalesce(sum(points), 0) from log l where l.day = d.day)
      ) order by d.day)
      from days d
    ), '[]'::jsonb),
    'unique_voters', (select count(distinct user_id) from log where day >= v_start),
    'previous_votes', (select count(*) from log where day >= v_prev_start and day < v_start),
    'previous_points', (select coalesce(sum(points), 0) from log where day >= v_prev_start and day < v_start),
    'all_time_votes', (select count(*) from log),
    'all_time_points', (select coalesce(sum(points), 0) from log)
  ) into v_result;

  return v_result;
end;
$$;

revoke all on function public.get_event_vote_stats(uuid, text) from public, anon;
grant execute on function public.get_event_vote_stats(uuid, text) to authenticated;
