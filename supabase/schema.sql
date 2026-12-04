-- Blueprint Study Companion — Supabase Free Tier Schema (Section 8)
-- Run this SQL in your Supabase SQL Editor when deploying or upgrading.

create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  username text unique,
  password_hash text,
  nickname text not null,
  bio text not null default '',
  created_at timestamptz not null default now()
);

-- Safe migration for existing Blueprint databases:
alter table users add column if not exists username text unique;
alter table users add column if not exists password_hash text;
alter table users add column if not exists bio text not null default '';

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

-- Ensure the backend service_role key has full read/write access to all tables
grant usage on schema public to service_role;
grant all privileges on all tables in schema public to service_role;
