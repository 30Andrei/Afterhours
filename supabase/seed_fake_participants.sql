-- Creates randomized fake participants for the selected upcoming parties.
-- Re-running this file replaces the fake rows for those parties.

with selected_events as (
  select
    event_id,
    50 + floor(random() * 151)::integer as participant_count
  from unnest(array[
    '6b14c6c7-5803-44a4-9fe2-d42e15a0c19b'::uuid,
    'a38e4466-43cf-4ff4-a5f7-327083ede81c'::uuid,
    '3ae613d9-7746-4c7f-9d6b-a4606130daa9'::uuid
  ]) as event_id
),
deleted_votes as (
  delete from public.event_votes
  where event_id in (
    '6b14c6c7-5803-44a4-9fe2-d42e15a0c19b'::uuid,
    'a38e4466-43cf-4ff4-a5f7-327083ede81c'::uuid,
    '3ae613d9-7746-4c7f-9d6b-a4606130daa9'::uuid
  )
  and user_id::text like 'f0000000-%'
  returning event_id
),
deleted_rsvps as (
  delete from public.event_rsvps
  where event_id in (
    '6b14c6c7-5803-44a4-9fe2-d42e15a0c19b'::uuid,
    'a38e4466-43cf-4ff4-a5f7-327083ede81c'::uuid,
    '3ae613d9-7746-4c7f-9d6b-a4606130daa9'::uuid
  )
  and user_id::text like 'f0000000-%'
  returning event_id
),
fake_participants as (
  select
    selected_events.event_id,
    participant_index,
    (
      'f0000000-0000-4000-8000-' ||
      substr(md5(selected_events.event_id::text || participant_index::text), 1, 12)
    )::uuid as fake_user_id
  from selected_events
  cross join lateral generate_series(1, selected_events.participant_count) as participant_index
),
inserted_auth_users as (
  insert into auth.users (
    id,
    aud,
    role,
    email,
    encrypted_password,
    email_confirmed_at,
    raw_app_meta_data,
    raw_user_meta_data,
    created_at,
    updated_at,
    is_sso_user,
    is_anonymous
  )
  select
    fake_participants.fake_user_id,
    'authenticated',
    'authenticated',
    'fake-' || fake_participants.fake_user_id::text || '@example.invalid',
    'fake-participant',
    clock_timestamp(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object(
      'username',
      'fake' || substr(md5(fake_participants.fake_user_id::text), 1, 18),
      'phone_number',
      '+4070' || lpad(
        (abs(hashtextextended(fake_participants.fake_user_id::text, 0)) % 100000000)::text,
        8,
        '0'
      ),
      'date_of_birth',
      '1990-01-01',
      'sex',
      'Other / Prefer not to say',
      'account_type',
      'user'
    ),
    clock_timestamp(),
    clock_timestamp(),
    false,
    false
  from fake_participants
  on conflict (id) do update
  set
    email = excluded.email,
    raw_user_meta_data = excluded.raw_user_meta_data,
    updated_at = clock_timestamp()
  returning id
),
inserted_rsvps as (
  insert into public.event_rsvps (
    event_id,
    user_id,
    budget,
    answers,
    arrival_time,
    vitp_tickets,
    unforgettable
  )
  select
    fake_participants.event_id,
    fake_participants.fake_user_id,
    (array['under_50', '50_100', '100_200', 'over_200'])[
      1 + floor(random() * 4)::integer
    ],
    jsonb_build_object(
      'people',
      (array['Just me', '2 people', '3–4 people', '5 or more'])[
        1 + floor(random() * 4)::integer
      ]
    ),
    (array['17:30:00', '19:00:00', '21:00:00', '23:30:00']::time[])[
      1 + floor(random() * 4)::integer
    ],
    random() < 0.35,
    (array[
      'A surprise live moment',
      'More space to dance',
      'A special guest',
      'Great lighting and visuals',
      'Meeting new people',
      'A unique themed performance'
    ])[
      1 + floor(random() * 6)::integer
    ]
  from fake_participants
  where exists (
    select 1
    from inserted_auth_users
    where inserted_auth_users.id = fake_participants.fake_user_id
  )
  on conflict (event_id, user_id) do update
  set
    budget = excluded.budget,
    answers = excluded.answers,
    arrival_time = excluded.arrival_time,
    vitp_tickets = excluded.vitp_tickets,
    unforgettable = excluded.unforgettable,
    updated_at = clock_timestamp()
  returning event_id, user_id
)
insert into public.event_votes (
  event_id,
  user_id,
  points_spent,
  sex,
  date_of_birth
)
select
  fake_participants.event_id,
  fake_participants.fake_user_id,
  1 + floor(random() * 5)::integer,
  (array[
    'Male',
    'Female',
    'Other / Prefer not to say'
  ])[
    1 + floor(random() * 3)::integer
  ],
  (
    current_date -
    ((18 + floor(random() * 52)::integer) * interval '1 year') -
    (floor(random() * 365)::integer * interval '1 day')
  )::date
from fake_participants
where exists (
  select 1
  from inserted_rsvps
  where inserted_rsvps.event_id = fake_participants.event_id
    and inserted_rsvps.user_id = fake_participants.fake_user_id
)
on conflict (event_id, user_id) do update
set
  points_spent = excluded.points_spent,
  sex = excluded.sex,
  date_of_birth = excluded.date_of_birth;
