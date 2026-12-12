create or replace function public.get_event_participant_counts(p_event_ids uuid[])
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_uid uuid := auth.uid();
  v_account_type text;
begin
  if v_uid is null then
    raise exception 'Authentication required.';
  end if;

  select account_type
  into v_account_type
  from public.profiles
  where id = v_uid;

  if v_account_type is distinct from 'business' then
    raise exception 'Only business accounts can view participant counts.';
  end if;

  if p_event_ids is null or cardinality(p_event_ids) = 0 then
    return '{}'::jsonb;
  end if;

  return (
    select coalesce(jsonb_object_agg(event_id::text, participant_count), '{}'::jsonb)
    from (
      select event_id, count(*)::integer as participant_count
      from public.event_rsvps
      where event_id = any(p_event_ids)
      group by event_id
    ) as grouped
  );
end;
$function$;

revoke execute on function public.get_event_participant_counts(uuid[]) from public, anon;
grant execute on function public.get_event_participant_counts(uuid[]) to authenticated;
