create or replace function public.claim_event_for_organization(p_event_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_uid uuid := auth.uid();
  v_account_type text;
  v_threshold integer := 50;
  v_participant_count integer;
begin
  if v_uid is null then
    raise exception 'Authentication required.';
  end if;

  select account_type
  into v_account_type
  from public.profiles
  where id = v_uid;

  if v_account_type is distinct from 'business' then
    raise exception 'Only business accounts can organize events.';
  end if;

  begin
    v_threshold := coalesce(
      (auth.jwt() -> 'user_metadata' ->> 'business_vote_threshold')::integer,
      50
    );
  exception
    when invalid_text_representation then
      v_threshold := 50;
  end;

  if v_threshold not between 50 and 500
     or mod(v_threshold - 50, 10) <> 0 then
    v_threshold := 50;
  end if;

  select count(*)::integer
  into v_participant_count
  from public.event_rsvps
  where event_id = p_event_id;

  if v_participant_count < v_threshold then
    raise exception 'Event must reach at least % participants before being organized.', v_threshold;
  end if;

  insert into public.event_organization_claims (event_id, business_id)
  values (p_event_id, v_uid);
exception
  when unique_violation then
    raise exception 'This event has already been claimed by an organization.';
end;
$function$;

revoke execute on function public.claim_event_for_organization(uuid) from public, anon;
grant execute on function public.claim_event_for_organization(uuid) to authenticated;
