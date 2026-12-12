-- Notify businesses in the event's city/zone when an event reaches or exceeds
-- the unique interested users threshold (default 50, or the business's configured threshold).

do $$
begin
  if exists (
    select 1
    from pg_constraint
    where conname = 'notifications_type_check'
      and conrelid = 'public.notifications'::regclass
  ) then
    alter table public.notifications drop constraint notifications_type_check;
  end if;

  alter table public.notifications
    add constraint notifications_type_check check (
      type in (
        'event_created',
        'event_points',
        'new_follower',
        'following_created_event',
        'following_going',
        'drop_approved',
        'drop_rejected',
        'event_updated',
        'business_threshold_reached'
      )
    );
end $$;

create or replace function public.notify_businesses_on_event_threshold(p_event_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_event record;
  v_unique_users integer := 0;
  v_inserted_count integer := 0;
  v_business record;
  v_threshold integer;
  v_city text;
  v_city_matches boolean;
begin
  if p_event_id is null then
    return 0;
  end if;

  select id, artist_name, venue_name, event_at
  into v_event
  from public.events
  where id = p_event_id;

  if not found or v_event.event_at < now() then
    return 0;
  end if;

  select count(distinct user_id)::integer
  into v_unique_users
  from (
    select user_id from public.event_rsvps where event_id = p_event_id
    union
    select user_id from public.event_votes where event_id = p_event_id
  ) participants;

  if v_unique_users <= 0 then
    return 0;
  end if;

  for v_business in
    select
      p.id,
      coalesce(p.activity_cities, '{}'::text[]) as activity_cities,
      coalesce(
        nullif(u.raw_user_meta_data->>'business_vote_threshold', '')::integer,
        50
      ) as vote_threshold
    from public.profiles p
    join auth.users u on u.id = p.id
    where p.account_type = 'business'
      and coalesce(array_length(p.activity_cities, 1), 0) > 0
  loop
    v_threshold := greatest(1, coalesce(v_business.vote_threshold, 50));

    if v_unique_users < v_threshold then
      continue;
    end if;

    v_city_matches := false;
    foreach v_city in array v_business.activity_cities loop
      if v_event.venue_name ilike ('%' || trim(v_city) || '%') then
        v_city_matches := true;
        exit;
      end if;
    end loop;

    if not v_city_matches then
      continue;
    end if;

    if not exists (
      select 1
      from public.notifications n
      where n.recipient_id = v_business.id
        and n.event_id = p_event_id
        and n.type = 'business_threshold_reached'
    ) then
      insert into public.notifications (recipient_id, type, event_id, points, message)
      values (
        v_business.id,
        'business_threshold_reached',
        p_event_id,
        v_unique_users,
        v_event.artist_name || ' reached ' || v_unique_users || ' interested people'
      );
      v_inserted_count := v_inserted_count + 1;
    end if;
  end loop;

  return v_inserted_count;
end;
$$;

revoke all on function public.notify_businesses_on_event_threshold(uuid) from public;
grant execute on function public.notify_businesses_on_event_threshold(uuid) to authenticated;

create or replace function public.handle_event_interest_business_notify()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.notify_businesses_on_event_threshold(new.event_id);
  return new;
end;
$$;

drop trigger if exists trg_event_rsvps_business_threshold on public.event_rsvps;
create trigger trg_event_rsvps_business_threshold
after insert or update on public.event_rsvps
for each row
execute function public.handle_event_interest_business_notify();

drop trigger if exists trg_event_votes_business_threshold on public.event_votes;
create trigger trg_event_votes_business_threshold
after insert or update on public.event_votes
for each row
execute function public.handle_event_interest_business_notify();
