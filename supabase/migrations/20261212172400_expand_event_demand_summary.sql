create or replace function public.get_event_demand_summary(p_event_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_uid uuid := auth.uid();
  v_account_type text;
  v_total_rsvps integer := 0;
  v_budget_counts jsonb := '{}'::jsonb;
  v_arrival_time_counts jsonb := '{}'::jsonb;
  v_vitp_tickets_counts jsonb := '{}'::jsonb;
  v_people_counts jsonb := '{}'::jsonb;
  v_answer_counts jsonb := '{}'::jsonb;
  v_unforgettable_answers jsonb := '[]'::jsonb;
  v_claimed_by uuid;
  v_claimed_org_name text;
  v_questions jsonb := '[]'::jsonb;
  v_question jsonb;
  v_question_id text;
  v_question_type text;
  v_answer_data jsonb;
begin
  if v_uid is null then
    raise exception 'Authentication required.';
  end if;

  select account_type
  into v_account_type
  from public.profiles
  where id = v_uid;

  if v_account_type is distinct from 'business' then
    raise exception 'Only business accounts can view demand summaries.';
  end if;

  select count(*)::integer
  into v_total_rsvps
  from public.event_rsvps
  where event_id = p_event_id;

  select coalesce(jsonb_object_agg(budget, cnt), '{}'::jsonb)
  into v_budget_counts
  from (
    select budget, count(*)::integer as cnt
    from public.event_rsvps
    where event_id = p_event_id
    group by budget
  ) as grouped;

  select coalesce(jsonb_object_agg(arrival_time::text, cnt), '{}'::jsonb)
  into v_arrival_time_counts
  from (
    select arrival_time, count(*)::integer as cnt
    from public.event_rsvps
    where event_id = p_event_id
      and arrival_time is not null
    group by arrival_time
  ) as grouped;

  select coalesce(jsonb_object_agg(vitp_tickets::text, cnt), '{}'::jsonb)
  into v_vitp_tickets_counts
  from (
    select vitp_tickets, count(*)::integer as cnt
    from public.event_rsvps
    where event_id = p_event_id
      and vitp_tickets is not null
    group by vitp_tickets
  ) as grouped;

  select coalesce(jsonb_object_agg(people, cnt), '{}'::jsonb)
  into v_people_counts
  from (
    select answers ->> 'people' as people, count(*)::integer as cnt
    from public.event_rsvps
    where event_id = p_event_id
      and answers ->> 'people' is not null
    group by answers ->> 'people'
  ) as grouped;

  select organizer_questions
  into v_questions
  from public.events
  where id = p_event_id;

  for v_question in
    select item.value
    from jsonb_array_elements(coalesce(v_questions, '[]'::jsonb)) as item(value)
  loop
    v_question_id := v_question ->> 'id';
    v_question_type := v_question ->> 'type';

    if v_question_type = 'choice' then
      select coalesce(jsonb_object_agg(answer, cnt), '{}'::jsonb)
      into v_answer_data
      from (
        select answers ->> v_question_id as answer, count(*)::integer as cnt
        from public.event_rsvps
        where event_id = p_event_id
          and answers ->> v_question_id is not null
        group by answers ->> v_question_id
      ) as grouped;
    else
      select coalesce(jsonb_agg(answer order by answer), '[]'::jsonb)
      into v_answer_data
      from (
        select answers ->> v_question_id as answer
        from public.event_rsvps
        where event_id = p_event_id
          and answers ->> v_question_id is not null
          and btrim(answers ->> v_question_id) <> ''
        order by answers ->> v_question_id
      ) as answers;
    end if;

    v_answer_counts :=
      v_answer_counts || jsonb_build_object(v_question_id, v_answer_data);
  end loop;

  select coalesce(jsonb_agg(unforgettable order by unforgettable), '[]'::jsonb)
  into v_unforgettable_answers
  from (
    select unforgettable
    from public.event_rsvps
    where event_id = p_event_id
      and unforgettable is not null
      and btrim(unforgettable) <> ''
    order by unforgettable
  ) as answers;

  select c.business_id, coalesce(p.organization_name, '@' || p.username)
  into v_claimed_by, v_claimed_org_name
  from public.event_organization_claims c
  join public.profiles p on p.id = c.business_id
  where c.event_id = p_event_id;

  return jsonb_build_object(
    'total_rsvps', v_total_rsvps,
    'budget_counts', v_budget_counts,
    'arrival_time_counts', v_arrival_time_counts,
    'vitp_tickets_counts', v_vitp_tickets_counts,
    'people_counts', v_people_counts,
    'answer_counts', v_answer_counts,
    'unforgettable_answers', v_unforgettable_answers,
    'claimed_by_me', (v_claimed_by = v_uid),
    'claimed_org_name', v_claimed_org_name
  );
end;
$function$;
