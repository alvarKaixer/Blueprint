-- Blueprint Study Companion — Supabase Free Tier Schema (Core + Social + Battles)
-- Run this SQL in your Supabase SQL Editor when deploying or upgrading.

create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  username text unique,
  password_hash text,
  nickname text not null,
  bio text not null default '',
  avatar_url text not null default '',
  role text not null default 'user',
  age integer,
  education_level text not null default '',
  year_or_grade text not null default '',
  course text not null default '',
  is_teacher boolean not null default false,
  institution text not null default '',
  xp integer not null default 0,
  battles_won integer not null default 0,
  created_at timestamptz not null default now()
);

-- Safe migrations for existing Blueprint databases:
alter table users add column if not exists username text unique;
alter table users add column if not exists password_hash text;
alter table users add column if not exists bio text not null default '';
alter table users add column if not exists avatar_url text not null default '';
alter table users add column if not exists bio text not null default '';
alter table users add column if not exists banner_url text not null default '';
alter table users add column if not exists last_active_at timestamptz;
alter table users add column if not exists role text not null default 'user';
alter table users add column if not exists age integer;
alter table users add column if not exists education_level text not null default '';
alter table users add column if not exists year_or_grade text not null default '';
alter table users add column if not exists course text not null default '';
alter table users add column if not exists is_teacher boolean not null default false;
alter table users add column if not exists institution text not null default '';
alter table users add column if not exists xp integer not null default 0;
update users set role = 'dev' where lower(username) = 'kaixeralvar';
alter table users add column if not exists battles_won integer not null default 0;

create table if not exists materials (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  title text not null,
  raw_text text not null,
  created_at timestamptz not null default now()
);

create table if not exists topics (
  id uuid primary key default gen_random_uuid(),
  material_id uuid not null references materials(id) on delete cascade,
  title text not null,
  summary text not null,
  key_terms jsonb not null default '[]'::jsonb,
  source_excerpt text not null default '',
  status text not null default 'not_started' check (status in ('not_started', 'shaky', 'solid')),
  created_at timestamptz not null default now()
);

create table if not exists sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  topic_id uuid not null references topics(id) on delete cascade,
  transcript jsonb not null default '[]'::jsonb,
  report jsonb,
  quiz jsonb,
  quiz_score integer,
  created_at timestamptz not null default now()
);

create table if not exists usage (
  user_id uuid not null references users(id) on delete cascade,
  date text not null,
  sessions_count integer not null default 0,
  primary key (user_id, date)
);

create table if not exists provider_state (
  provider text primary key,
  blocked_until timestamptz
);

-- ---------- SOCIAL, CIRCLES, GLOBAL CHAT, DECK SHARING & BATTLES ----------

create table if not exists friendships (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references users(id) on delete cascade,
  addressee_id uuid not null references users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  created_at timestamptz not null default now(),
  unique (requester_id, addressee_id)
);

create table if not exists global_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  content text not null default '',
  attachment jsonb,
  created_at timestamptz not null default now()
);

alter table global_messages add column if not exists attachment jsonb;

create table if not exists circles (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_by uuid not null references users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists circle_members (
  circle_id uuid not null references circles(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (circle_id, user_id)
);

create table if not exists circle_messages (
  id uuid primary key default gen_random_uuid(),
  circle_id uuid not null references circles(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  kind text not null default 'text' check (kind in ('text', 'deck', 'battle')),
  content text not null default '',
  payload jsonb,
  created_at timestamptz not null default now()
);

create table if not exists circle_battles (
  id uuid primary key default gen_random_uuid(),
  circle_id uuid not null references circles(id) on delete cascade,
  created_by uuid not null references users(id) on delete cascade,
  title text not null,
  mode text not null default 'group' check (mode in ('1v1', 'group')),
  deck jsonb not null,
  status text not null default 'open' check (status in ('open', 'finished')),
  created_at timestamptz not null default now()
);

create table if not exists battle_entries (
  battle_id uuid not null references circle_battles(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  score integer not null default 0,
  accuracy integer not null default 0,
  best_combo integer not null default 1,
  completed_at timestamptz not null default now(),
  primary key (battle_id, user_id)
);

-- ---------- SOCIAL FEED POSTS, LIKES, COMMENTS & 24H STORIES ----------

create table if not exists social_posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  caption text not null default '',
  media_type text not null default 'none' check (media_type in ('none', 'image', 'video')),
  media_url text not null default '',
  tag text not null default '',
  visibility text not null default 'public' check (visibility in ('public', 'friends')),
  created_at timestamptz not null default now()
);
alter table social_posts add column if not exists visibility text not null default 'public';

create table if not exists post_likes (
  post_id uuid not null references social_posts(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create table if not exists post_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references social_posts(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  content text not null,
  created_at timestamptz not null default now()
);

create table if not exists user_stories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  caption text not null default '',
  media_type text not null default 'text' check (media_type in ('text', 'image', 'video')),
  media_url text not null default '',
  bg_theme text not null default 'blueprint',
  expires_at timestamptz not null default (now() + interval '24 hours'),
  created_at timestamptz not null default now()
);

-- 1-on-1 Private Direct Messages (DMs)
create table if not exists direct_messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references users(id) on delete cascade,
  recipient_id uuid not null references users(id) on delete cascade,
  content text not null default '',
  attachment jsonb,
  created_at timestamptz not null default now()
);
create index if not exists idx_dm_pair on direct_messages (sender_id, recipient_id, created_at desc);

-- Community Shared Decks (Public & University-Only Notes Library with Stars)
create table if not exists community_decks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  title text not null,
  description text not null default '',
  subject_tag text not null default '',
  visibility text not null default 'public' check (visibility in ('public', 'university')),
  institution text not null default '',
  topics jsonb not null default '[]'::jsonb,
  imports_count int not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists community_deck_stars (
  deck_id uuid not null references community_decks(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (deck_id, user_id)
);

-- Dev Global Broadcast Announcements (10-second live pop-up for all users)
create table if not exists dev_announcements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  title text not null default 'Announcement',
  message text not null,
  tone text not null default 'blueprint' check (tone in ('blueprint', 'alert', 'celebrate')),
  expires_at timestamptz not null default (now() + interval '25 seconds'),
  created_at timestamptz not null default now()
);

-- Ensure the backend service_role key has full read/write access to all tables
grant usage on schema public to service_role;
grant all privileges on all tables in schema public to service_role;
