alter table public.event_rsvps
  add column if not exists arrival_time time,
  add column if not exists vitp_tickets boolean,
  add column if not exists unforgettable text;

create or replace function public.rsvp_to_event_details(
  p_event_id uuid,
  p_budget text,
  p_answers jsonb,
  p_arrival_time time,
  p_vitp_tickets boolean,
  p_unforgettable text
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  current_user_id uuid := (select auth.uid());
begin
  if current_user_id is null then
    raise exception 'Authentication required.' using errcode = '28000';
  end if;

  perform public.rsvp_to_event(p_event_id, p_budget, p_answers);

  update public.event_rsvps
  set
    arrival_time = p_arrival_time,
    vitp_tickets = p_vitp_tickets,
    unforgettable = p_unforgettable
  where event_id = p_event_id
    and user_id = current_user_id;

  if not found then
    raise exception 'Could not save attendee details.' using errcode = 'P0002';
  end if;
end;
$function$;

revoke execute on function public.rsvp_to_event_details(
  uuid,
  text,
  jsonb,
  time,
  boolean,
  text
) from public, anon;

grant execute on function public.rsvp_to_event_details(
  uuid,
  text,
  jsonb,
  time,
  boolean,
  text
) to authenticated;
