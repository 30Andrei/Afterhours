create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references auth.users(id) on delete cascade,
  type text not null check (type in ('event_created', 'event_points')),
  event_id uuid not null references public.events(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  points integer check (points is null or points > 0),
  created_at timestamptz not null default now(),
  read_at timestamptz
);

create index notifications_recipient_created_idx
  on public.notifications (recipient_id, created_at desc);

alter table public.notifications enable row level security;

revoke all on table public.notifications from anon, authenticated;
grant select on table public.notifications to authenticated;
grant update(read_at) on table public.notifications to authenticated;

create policy "Users can view their own notifications"
on public.notifications
for select
to authenticated
using ((select auth.uid()) = recipient_id);

create policy "Users can mark their own notifications read"
on public.notifications
for update
to authenticated
using ((select auth.uid()) = recipient_id)
with check ((select auth.uid()) = recipient_id);

create function private.notify_event_created()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  insert into public.notifications (recipient_id, type, event_id)
  select id, 'event_created', new.id
  from public.profiles
  where id <> new.creator_id;

  return new;
end;
$function$;

create function private.notify_event_points()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  actor_id uuid := (select auth.uid());
  point_delta integer;
begin
  if actor_id is null or actor_id = new.creator_id then
    return new;
  end if;

  point_delta := new.total_points - old.total_points;
  if point_delta <= 0 then
    return new;
  end if;

  insert into public.notifications (
    recipient_id,
    type,
    event_id,
    actor_id,
    points
  )
  values (
    new.creator_id,
    'event_points',
    new.id,
    actor_id,
    point_delta
  );

  return new;
end;
$function$;

revoke execute on function private.notify_event_created() from public, anon, authenticated;
revoke execute on function private.notify_event_points() from public, anon, authenticated;

create trigger notifications_event_created
after insert on public.events
for each row
execute function private.notify_event_created();

create trigger notifications_event_points
after update of total_points on public.events
for each row
execute function private.notify_event_points();

alter table public.notifications replica identity full;
alter publication supabase_realtime add table public.notifications;