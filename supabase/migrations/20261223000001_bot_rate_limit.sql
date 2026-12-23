-- Rate limits for the @Gemini chat bot. Counted here because serverless instances
-- share no memory. The table has RLS on and no policies, so the anon key can't read
-- it or clear it; only claim_bot_call() writes to it.
create table if not exists public.bot_calls (
  id bigint generated always as identity primary key,
  room_id uuid not null, -- no FK: deleting a room must not reset anyone's limit
  user_id text not null,
  ip_hash text not null,
  created_at timestamptz not null default now()
);
create index if not exists bot_calls_created_at on public.bot_calls (created_at);
alter table public.bot_calls enable row level security;

-- Returns 'ok' and records the call, or the reason it was refused.
-- user_id is chosen by the client, so the per-IP and global limits are the real caps.
-- ponytail: anon can call this directly and use up the global cap (the bot goes quiet,
-- no Gemini cost). Move it behind the service role key if that ever happens.
create or replace function public.claim_bot_call(p_room_id uuid, p_user_id text, p_ip_hash text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text;
  v_minute timestamptz := now() - interval '1 minute';
  c record;
begin
  select coalesce(r.user_roles ->> p_user_id, r.default_role) into v_role
  from public.rooms r where r.id = p_room_id;
  if not found then return 'unavailable'; end if;
  if v_role = 'muted' then return 'muted'; end if;

  -- One claim at a time, so parallel requests can't all pass the same count.
  perform pg_advisory_xact_lock(hashtext('claim_bot_call'));
  delete from public.bot_calls where created_at < now() - interval '1 day';

  select
    count(*) filter (where user_id = p_user_id and created_at > v_minute) as user_minute,
    count(*) filter (where user_id = p_user_id) as user_day,
    count(*) filter (where ip_hash = p_ip_hash and created_at > v_minute) as ip_minute,
    count(*) filter (where ip_hash = p_ip_hash) as ip_day,
    count(*) filter (where room_id = p_room_id and created_at > v_minute) as room_minute,
    count(*) as total_day
  into c from public.bot_calls;

  if c.total_day >= 200 or c.user_day >= 30 or c.ip_day >= 80 then return 'daily_limit'; end if;
  if c.user_minute >= 3 or c.ip_minute >= 8 or c.room_minute >= 8 then return 'slow_down'; end if;

  insert into public.bot_calls (room_id, user_id, ip_hash)
  values (p_room_id, left(p_user_id, 100), left(p_ip_hash, 64));
  return 'ok';
end;
$$;

revoke all on function public.claim_bot_call(uuid, text, text) from public;
grant execute on function public.claim_bot_call(uuid, text, text) to anon, authenticated;
