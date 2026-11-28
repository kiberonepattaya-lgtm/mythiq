-- Run once in Supabase: SQL Editor → New query → paste → Run.
-- One row per user. Progress JSON includes favorites, collections, XP, history, achievements.
create table if not exists public.user_data (
  user_id uuid primary key references auth.users (id) on delete cascade,
  progress jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.user_data enable row level security;

-- Each user can only see and change their own row.
create policy "own row: read"   on public.user_data for select using (auth.uid() = user_id);
create policy "own row: insert" on public.user_data for insert with check (auth.uid() = user_id);
create policy "own row: update" on public.user_data for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Community chat (optional): real players only. Run this too to turn the chat "Online".
-- Everyone signed in can read the messages; you can only post as yourself.
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  room text not null check (room in ('general', 'trivia', 'halloween', 'christmas')),
  user_id uuid not null references auth.users (id) on delete cascade,
  username text not null check (char_length(username) between 1 and 40),
  text text not null check (char_length(text) between 1 and 200),
  created_at timestamptz not null default now()
);
create index if not exists messages_created_idx on public.messages (created_at desc);

alter table public.messages enable row level security;

create policy "chat: read"   on public.messages for select to authenticated using (true);
create policy "chat: post"   on public.messages for insert to authenticated with check (auth.uid() = user_id);
create policy "chat: delete own" on public.messages for delete to authenticated using (auth.uid() = user_id);

-- Invite rewards (optional): when someone opens the site with a friend's invite link, the friend (inviter) is
-- owed 50 play-money bucks. unique(invited) means each invited account pays out once, ever.
-- The invited user writes the row; the inviter reads it and flips `claimed` when the wallet is credited.
create table if not exists public.referrals (
  id uuid primary key default gen_random_uuid(),
  inviter uuid not null references auth.users (id) on delete cascade,
  invited uuid not null unique references auth.users (id) on delete cascade,
  invited_name text not null check (char_length(invited_name) between 1 and 40),
  claimed boolean not null default false,
  created_at timestamptz not null default now(),
  check (inviter <> invited)
);
create index if not exists referrals_inviter_idx on public.referrals (inviter, claimed);

alter table public.referrals enable row level security;

create policy "referrals: read own" on public.referrals for select to authenticated using (auth.uid() = inviter or auth.uid() = invited);
create policy "referrals: join"     on public.referrals for insert to authenticated with check (auth.uid() = invited and claimed = false);
create policy "referrals: collect"  on public.referrals for update to authenticated using (auth.uid() = inviter and claimed = false) with check (auth.uid() = inviter and claimed = true);
-- The inviter may only change `claimed`, nothing else.
revoke update on public.referrals from authenticated;
grant update (claimed) on public.referrals to authenticated;

-- Abuse limit: one inviter can earn at most 20 rewards per 24 hours.
create or replace function public.referrals_daily_limit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.referrals where inviter = new.inviter and created_at > now() - interval '24 hours') >= 20 then
    raise exception 'referral limit reached for today';
  end if;
  return new;
end $$;
drop trigger if exists referrals_daily_limit on public.referrals;
create trigger referrals_daily_limit before insert on public.referrals for each row execute function public.referrals_daily_limit();

-- Leaderboards (optional): one row per real player, with their own best numbers. Run this to turn the
-- leaderboards "Online" (top 20 per board). Without it the site shows a local board of the accounts on this device.
-- Players upload only their own row (RLS). Scores are reported by the player's browser, so treat them as a friendly
-- game, not a tournament: the checks below only reject impossible values.
create table if not exists public.scores (
  user_id uuid primary key references auth.users (id) on delete cascade,
  username text not null check (char_length(username) between 1 and 40),
  total_xp integer not null default 0 check (total_xp between 0 and 10000000),
  weekly_xp integer not null default 0 check (weekly_xp between 0 and 1000000),
  week text not null default '' check (char_length(week) <= 10), -- the Monday (YYYY-MM-DD) that weekly_xp belongs to
  best_streak integer not null default 0 check (best_streak between 0 and 3660),
  best_race_ms integer check (best_race_ms is null or best_race_ms between 1000 and 3600000), -- best 1-lap, 1-player race
  updated_at timestamptz not null default now(),
  check (weekly_xp <= total_xp)
);
create index if not exists scores_total_idx  on public.scores (total_xp desc);
create index if not exists scores_week_idx   on public.scores (week, weekly_xp desc);
create index if not exists scores_streak_idx on public.scores (best_streak desc);
create index if not exists scores_race_idx   on public.scores (best_race_ms asc) where best_race_ms is not null;

alter table public.scores enable row level security;

create policy "scores: read"        on public.scores for select to authenticated using (true);
create policy "scores: insert own"  on public.scores for insert to authenticated with check (auth.uid() = user_id);
create policy "scores: update own"  on public.scores for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "scores: delete own"  on public.scores for delete to authenticated using (auth.uid() = user_id);
