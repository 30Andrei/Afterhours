alter table public.event_votes
  add column if not exists sex text,
  add column if not exists date_of_birth date;

update public.event_votes as vote
set
  sex = profile.sex,
  date_of_birth = profile.date_of_birth
from public.profiles as profile
where vote.user_id = profile.id
  and (vote.sex is null or vote.date_of_birth is null);

create or replace function private.spend_event_points(
  p_event_id uuid,
  p_points integer
)
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  current_user_id uuid := (select auth.uid());
  selected_event public.events%rowtype;
  current_points integer;
  current_sex text;
  current_date_of_birth date;
begin
  if current_user_id is null then
    raise exception 'Authentication required.' using errcode = '28000';
  end if;
  if p_points is null or p_points < 1 then
    raise exception 'Spend at least one point.' using errcode = '22023';
  end if;

  select *
  into selected_event
  from public.events
  where id = p_event_id
  for update;
  if not found or selected_event.event_at <= clock_timestamp() then
    raise exception 'This event is no longer accepting votes.' using errcode = '22023';
  end if;
  if not exists (
    select 1
    from public.event_rsvps
    where event_id = p_event_id and user_id = current_user_id
  ) then
    raise exception 'Join the event before spending points.' using errcode = '22023';
  end if;

  select points, sex, date_of_birth
  into current_points, current_sex, current_date_of_birth
  from public.profiles
  where id = current_user_id
  for update;
  if not found then
    raise exception 'Profile not found.' using errcode = 'P0002';
  end if;
  if current_points < p_points then
    raise exception 'Not enough points.' using errcode = '22023';
  end if;

  update public.profiles
  set points = points - p_points
  where id = current_user_id;

  insert into public.event_votes as existing_vote (
    event_id,
    user_id,
    points_spent,
    sex,
    date_of_birth
  )
  values (
    p_event_id,
    current_user_id,
    p_points,
    current_sex,
    current_date_of_birth
  )
  on conflict (event_id, user_id) do update
  set
    points_spent = existing_vote.points_spent + excluded.points_spent,
    sex = excluded.sex,
    date_of_birth = excluded.date_of_birth;

  update public.events
  set total_points = total_points + p_points
  where id = p_event_id;

  return current_points - p_points;
end;
$function$;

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
  v_sex_counts jsonb := '{}'::jsonb;
  v_age_category_counts jsonb := '{}'::jsonb;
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

  select coalesce(jsonb_object_agg(sex, cnt), '{}'::jsonb)
  into v_sex_counts
  from (
    select sex, count(*)::integer as cnt
    from public.event_votes
    where event_id = p_event_id
      and sex is not null
    group by sex
  ) as grouped;

  select coalesce(jsonb_object_agg(age_category, cnt), '{}'::jsonb)
  into v_age_category_counts
  from (
    select
      case
        when date_of_birth is null then null
        when date_of_birth > current_date - interval '18 years' then 'Under 18'
        when date_of_birth > current_date - interval '25 years' then '18–24'
        when date_of_birth > current_date - interval '35 years' then '25–34'
        when date_of_birth > current_date - interval '45 years' then '35–44'
        when date_of_birth > current_date - interval '55 years' then '45–54'
        else '55+'
      end as age_category,
      count(*)::integer as cnt
    from public.event_votes
    where event_id = p_event_id
      and date_of_birth is not null
    group by age_category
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
    'sex_counts', v_sex_counts,
    'age_category_counts', v_age_category_counts,
    'claimed_by_me', (v_claimed_by = v_uid),
    'claimed_org_name', v_claimed_org_name
  );
end;
$function$;
