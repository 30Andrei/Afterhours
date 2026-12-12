-- Removes every fake participant created by supabase/seed_fake_participants.sql.

delete from public.event_votes
where event_id in (
  '6b14c6c7-5803-44a4-9fe2-d42e15a0c19b'::uuid,
  'a38e4466-43cf-4ff4-a5f7-327083ede81c'::uuid,
  '3ae613d9-7746-4c7f-9d6b-a4606130daa9'::uuid
)
and user_id::text like 'f0000000-%';

delete from public.event_rsvps
where event_id in (
  '6b14c6c7-5803-44a4-9fe2-d42e15a0c19b'::uuid,
  'a38e4466-43cf-4ff4-a5f7-327083ede81c'::uuid,
  '3ae613d9-7746-4c7f-9d6b-a4606130daa9'::uuid
)
and user_id::text like 'f0000000-%';

delete from auth.users
where id::text like 'f0000000-%';
