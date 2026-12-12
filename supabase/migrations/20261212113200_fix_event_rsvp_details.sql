drop function if exists public.rsvp_to_event_details(
  uuid,
  text,
  jsonb,
  time,
  boolean,
  text
);

create or replace function public.rsvp_to_event_details(
  p_event_id uuid,
  p_budget text,
  p_answers jsonb,
  p_people text,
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
  if p_people is null
     or p_people not in ('Just me', '2 people', '3–4 people', '5 or more') then
    raise exception 'Choose how many people are coming with you.' using errcode = '22023';
  end if;
  if p_arrival_time is null
     or p_arrival_time not in ('17:30:00'::time, '19:00:00'::time, '21:00:00'::time, '23:30:00'::time) then
    raise exception 'Choose a valid arrival time.' using errcode = '22023';
  end if;
  if p_vitp_tickets is null then
    raise exception 'Choose whether you are interested in VIP tickets.' using errcode = '22023';
  end if;
  if p_unforgettable is null or length(btrim(p_unforgettable)) not between 1 and 1000 then
    raise exception 'Tell us what would make the event unforgettable.' using errcode = '22023';
  end if;

  perform public.rsvp_to_event(p_event_id, p_budget, p_answers);

  update public.event_rsvps
  set
    answers = answers || jsonb_build_object('people', p_people),
    arrival_time = p_arrival_time,
    vitp_tickets = p_vitp_tickets,
    unforgettable = btrim(p_unforgettable)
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
  text,
  time,
  boolean,
  text
) from public, anon;

grant execute on function public.rsvp_to_event_details(
  uuid,
  text,
  jsonb,
  text,
  time,
  boolean,
  text
) to authenticated;
