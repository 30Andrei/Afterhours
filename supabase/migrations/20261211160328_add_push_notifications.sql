create extension if not exists pg_net;

create table public.push_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  token text not null unique,
  platform text not null check (platform in ('ios', 'android')),
  latitude double precision check (latitude is null or latitude between -90 and 90),
  longitude double precision check (longitude is null or longitude between -180 and 180),
  radius_km integer not null default 100 check (radius_km between 1 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index push_tokens_user_id_idx on public.push_tokens (user_id);

alter table public.push_tokens enable row level security;

revoke all on table public.push_tokens from anon, authenticated;
grant select, insert, update, delete on table public.push_tokens to authenticated;

create policy "Users can view their own push tokens"
on public.push_tokens
for select
to authenticated
using ((select auth.uid()) = user_id);

create policy "Users can register their own push tokens"
on public.push_tokens
for insert
to authenticated
with check ((select auth.uid()) = user_id);

create policy "Users can update their own push tokens"
on public.push_tokens
for update
to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

create policy "Users can delete their own push tokens"
on public.push_tokens
for delete
to authenticated
using ((select auth.uid()) = user_id);

create function private.call_send_push()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  project_url text;
  secret_key text;
begin
  select decrypted_secret
  into project_url
  from vault.decrypted_secrets
  where name = 'project_url'
  limit 1;

  select decrypted_secret
  into secret_key
  from vault.decrypted_secrets
  where name = 'secret_key'
  limit 1;

  if project_url is null or secret_key is null then
    raise warning 'Push notifications are not configured: add project_url and secret_key to Vault.';
    return new;
  end if;

  perform net.http_post(
    url := rtrim(project_url, '/') || '/functions/v1/send-push',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'apikey', secret_key
    ),
    body := jsonb_build_object(
      'type', 'INSERT',
      'table', 'notifications',
      'schema', 'public',
      'record', to_jsonb(new),
      'old_record', null
    )
  );

  return new;
end;
$function$;

revoke execute on function private.call_send_push() from public, anon, authenticated;

create trigger notifications_send_push
after insert on public.notifications
for each row
execute function private.call_send_push();