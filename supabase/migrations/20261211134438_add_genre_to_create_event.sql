drop function if exists public.create_event(
  text,
  text,
  text,
  timestamp with time zone,
  double precision,
  double precision,
  text,
  jsonb
);

drop function if exists public.create_event(
  text,
  text,
  text,
  timestamp with time zone,
  double precision,
  double precision,
  text,
  jsonb,
  bigint
);

drop function if exists private.create_event(
  text,
  text,
  text,
  timestamp with time zone,
  double precision,
  double precision,
  text,
  jsonb
);

drop function if exists private.create_event(
  text,
  text,
  text,
  timestamp with time zone,
  double precision,
  double precision,
  text,
  jsonb,
  bigint
);

create function private.create_event(
  p_artist_name text,
  p_venue_name text,
  p_details text,
  p_event_at timestamp with time zone,
  p_latitude double precision,
  p_longitude double precision,
  p_artist_image_path text,
  p_organizer_questions jsonb,
  p_genre_id bigint
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  current_user_id uuid := (select auth.uid());
  question jsonb;
  question_index integer := 0;
  option_count integer;
  created_event_id uuid;
begin
  if current_user_id is null then
    raise exception 'Authentication required.' using errcode = '28000';
  end if;
  if p_artist_name is null or length(btrim(p_artist_name)) not between 2 and 100 then
    raise exception 'Artist name must be 2–100 characters.' using errcode = '22023';
  end if;
  if p_venue_name is null or length(btrim(p_venue_name)) not between 2 and 120 then
    raise exception 'Venue name must be 2–120 characters.' using errcode = '22023';
  end if;
  if p_details is null or length(btrim(p_details)) not between 10 and 5000 then
    raise exception 'Event details must be 10–5,000 characters.' using errcode = '22023';
  end if;
  if p_event_at is null or p_event_at <= clock_timestamp() then
    raise exception 'Choose a future date and time.' using errcode = '22023';
  end if;
  if p_latitude is null or p_latitude not between -90 and 90
     or p_longitude is null or p_longitude not between -180 and 180 then
    raise exception 'Choose a valid map location.' using errcode = '22023';
  end if;
  if p_artist_image_path is null
     or (storage.foldername(p_artist_image_path))[1] is distinct from current_user_id::text then
    raise exception 'Invalid artist image path.' using errcode = '22023';
  end if;
  if not exists (
    select 1
    from storage.objects
    where bucket_id = 'event-artists'
      and name = p_artist_image_path
  ) then
    raise exception 'Upload the artist image before creating the event.' using errcode = '22023';
  end if;
  if p_genre_id is null or not exists (
    select 1
    from public.genres
    where id = p_genre_id
  ) then
    raise exception 'Choose a valid music genre.' using errcode = '22023';
  end if;
  if jsonb_typeof(p_organizer_questions) is distinct from 'array' then
    raise exception 'Organizer questions must be an array.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_organizer_questions) > 3 then
    raise exception 'Add no more than three organizer questions.' using errcode = '22023';
  end if;

  for question in
    select item.value from jsonb_array_elements(p_organizer_questions) as item(value)
  loop
    question_index := question_index + 1;
    if jsonb_typeof(question) is distinct from 'object'
       or (question ->> 'id') is distinct from ('q' || question_index::text) then
      raise exception 'Invalid organizer question.' using errcode = '22023';
    end if;
    if jsonb_typeof(question -> 'prompt') is distinct from 'string'
       or length(btrim(question ->> 'prompt')) not between 5 and 200 then
      raise exception 'Organizer questions must be 5–200 characters.' using errcode = '22023';
    end if;
    if question ->> 'type' = 'text' then
      if question ? 'options' then
        raise exception 'Short-answer questions cannot include options.' using errcode = '22023';
      end if;
    elsif question ->> 'type' = 'choice' then
      if jsonb_typeof(question -> 'options') is distinct from 'array' then
        raise exception 'Choice questions need an options array.' using errcode = '22023';
      end if;
      if jsonb_array_length(question -> 'options') not between 2 and 5 then
        raise exception 'Choice questions need 2–5 options.' using errcode = '22023';
      end if;
      if exists (
        select 1
        from jsonb_array_elements(question -> 'options') as option_item(value)
        where jsonb_typeof(option_item.value) is distinct from 'string'
          or length(btrim(option_item.value #>> '{}')) not between 1 and 100
      ) then
        raise exception 'Question options must be 1–100 characters.' using errcode = '22023';
      end if;
      select count(distinct lower(btrim(option_item.value #>> '{}')))
      into option_count
      from jsonb_array_elements(question -> 'options') as option_item(value);
      if option_count <> jsonb_array_length(question -> 'options') then
        raise exception 'Question options must be unique.' using errcode = '22023';
      end if;
    else
      raise exception 'Question type must be short answer or single choice.' using errcode = '22023';
    end if;
  end loop;

  insert into public.events (
    creator_id,
    artist_name,
    venue_name,
    details,
    event_at,
    latitude,
    longitude,
    artist_image_path,
    organizer_questions,
    genre_id
  )
  values (
    current_user_id,
    btrim(p_artist_name),
    btrim(p_venue_name),
    btrim(p_details),
    p_event_at,
    p_latitude,
    p_longitude,
    p_artist_image_path,
    p_organizer_questions,
    p_genre_id
  )
  returning id into created_event_id;

  return created_event_id;
end;
$function$;

create function public.create_event(
  p_artist_name text,
  p_venue_name text,
  p_details text,
  p_event_at timestamp with time zone,
  p_latitude double precision,
  p_longitude double precision,
  p_artist_image_path text,
  p_organizer_questions jsonb,
  p_genre_id bigint
)
returns uuid
language sql
set search_path = ''
as $function$
  select private.create_event(
    p_artist_name,
    p_venue_name,
    p_details,
    p_event_at,
    p_latitude,
    p_longitude,
    p_artist_image_path,
    p_organizer_questions,
    p_genre_id
  );
$function$;

revoke execute on function private.create_event(
  text,
  text,
  text,
  timestamp with time zone,
  double precision,
  double precision,
  text,
  jsonb,
  bigint
) from public;

revoke execute on function public.create_event(
  text,
  text,
  text,
  timestamp with time zone,
  double precision,
  double precision,
  text,
  jsonb,
  bigint
) from public, anon;

grant execute on function private.create_event(
  text,
  text,
  text,
  timestamp with time zone,
  double precision,
  double precision,
  text,
  jsonb,
  bigint
) to authenticated;

grant execute on function public.create_event(
  text,
  text,
  text,
  timestamp with time zone,
  double precision,
  double precision,
  text,
  jsonb,
  bigint
) to authenticated, service_role;