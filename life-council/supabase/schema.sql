-- Life Council database. Run once in Supabase: SQL Editor -> New query -> paste -> Run.
-- Every row belongs to one user, and row-level security makes sure people only ever see their own data.

create table if not exists public.bots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null check (char_length(name) between 1 and 30),
  tagline text not null default '' check (char_length(tagline) <= 60),
  persona text not null check (char_length(persona) between 1 and 2000),
  color text not null default '#2f7fd8' check (color ~ '^#[0-9a-fA-F]{6}$'),
  style text not null default 'balanced' check (style in ('brief','balanced','detailed')),
  tier text not null default 'default' check (tier in ('quick','default','complex')),
  avatar text not null default '' check (char_length(avatar) <= 8),
  model text not null default '' check (char_length(model) <= 120), -- OpenRouter model id; empty = app default (Gemini)
  created_at timestamptz not null default now()
);

create table if not exists public.councils (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  purpose text not null default '' check (char_length(purpose) <= 200),
  member_ids uuid[] not null default '{}',
  mode text not null default 'auto',
  direct boolean not null default false,
  host boolean not null default true,
  created_at timestamptz not null default now(),
  last_message_at timestamptz not null default now()
);

create table if not exists public.messages (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  council_id uuid not null references public.councils on delete cascade,
  role text not null check (role in ('user','bot','summary','note','host')),
  bot_id uuid,
  bot_name text,
  content text not null default '' check (char_length(content) <= 8000),
  data jsonb,
  created_at timestamptz not null default now()
);
create index if not exists messages_council_idx on public.messages (council_id, id);
create index if not exists messages_user_idx on public.messages (user_id);
create index if not exists bots_user_idx on public.bots (user_id);
create index if not exists councils_user_idx on public.councils (user_id);

-- Usage log for the daily limit. People can read and add their own rows but never change or delete them.
create table if not exists public.usage (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  kind text not null,
  created_at timestamptz not null default now()
);
create index if not exists usage_user_idx on public.usage (user_id, created_at);

-- Optional private profile ("About me") that every bot takes into account.
create table if not exists public.profiles (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  about text not null default '' check (char_length(about) <= 1500),
  region text not null default 'Singapore' check (char_length(region) between 1 and 60),
  updated_at timestamptz not null default now()
);

-- Documents attached to a council (text extracted on upload), shared with its bots as reference material.
create table if not exists public.council_docs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  council_id uuid not null references public.councils on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  content text not null check (char_length(content) <= 60000),
  created_at timestamptz not null default now()
);
create index if not exists council_docs_council_idx on public.council_docs (council_id);
create index if not exists council_docs_user_idx on public.council_docs (user_id);

-- Decision journal: what the user decided, and later how it turned out.
create table if not exists public.decisions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  council_id uuid references public.councils on delete set null,
  question text not null default '' check (char_length(question) <= 500),
  decision text not null check (char_length(decision) between 1 and 1000),
  reason text not null default '' check (char_length(reason) <= 1500),
  review_at date not null default (now() + interval '30 days')::date,
  outcome text not null default '' check (char_length(outcome) <= 1500),
  rating smallint check (rating between 1 and 5),
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists decisions_user_idx on public.decisions (user_id, review_at);
create index if not exists decisions_council_idx on public.decisions (council_id);

alter table public.bots enable row level security;
alter table public.council_docs enable row level security;
alter table public.decisions enable row level security;
alter table public.profiles enable row level security;
alter table public.councils enable row level security;
alter table public.messages enable row level security;
alter table public.usage enable row level security;

drop policy if exists "own bots" on public.bots;
create policy "own bots" on public.bots for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "own councils" on public.councils;
create policy "own councils" on public.councils for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "own messages" on public.messages;
create policy "own messages" on public.messages for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "read own usage" on public.usage;
create policy "read own usage" on public.usage for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "add own usage" on public.usage;
create policy "add own usage" on public.usage for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "own profile" on public.profiles;
create policy "own profile" on public.profiles for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "own docs" on public.council_docs;
create policy "own docs" on public.council_docs for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "own decisions" on public.decisions;
create policy "own decisions" on public.decisions for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Discussion style per council (migration memory_and_styles).
alter table public.councils add column if not exists style text not null default 'open'
  check (style in ('open','challenge','support','brainstorm','socratic','quick','plan'));

-- Memory: facts about the user every bot knows (typed in, or imported from another AI's memory).
-- council_id null = all councils; set = only that council.
create table if not exists public.memories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  council_id uuid references public.councils on delete cascade,
  content text not null check (char_length(content) between 1 and 500),
  created_at timestamptz not null default now()
);
create index if not exists memories_user_idx on public.memories (user_id);
create index if not exists memories_council_idx on public.memories (council_id);
alter table public.memories enable row level security;
drop policy if exists "own memories" on public.memories;
create policy "own memories" on public.memories for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
