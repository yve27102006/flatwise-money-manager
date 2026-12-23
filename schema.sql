create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  plan text not null default 'free' check (plan in ('free','pro'))
);
create table public.saves (
  user_id uuid primary key references auth.users on delete cascade,
  state jsonb not null,
  updated_at timestamptz not null default now()
);
create table public.scores (
  user_id uuid primary key references auth.users on delete cascade,
  player text not null check (char_length(player) between 1 and 20),
  net_worth integer not null
);
alter table public.profiles enable row level security;
alter table public.saves enable row level security;
alter table public.scores enable row level security;

-- players can read their plan but never change it
create policy "own profile" on public.profiles for select using (auth.uid() = id);

-- cloud saves are a Pro feature, enforced by the database
create policy "pro saves" on public.saves for all
  using (auth.uid() = user_id and exists (select 1 from public.profiles p where p.id = auth.uid() and p.plan = 'pro'))
  with check (auth.uid() = user_id and exists (select 1 from public.profiles p where p.id = auth.uid() and p.plan = 'pro'));

create policy "read scores" on public.scores for select using (true);
create policy "add own score" on public.scores for insert with check (auth.uid() = user_id);
create policy "update own score" on public.scores for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

create function public.new_profile() returns trigger language plpgsql security definer set search_path = '' as $$
begin insert into public.profiles (id) values (new.id); return new; end $$;
create trigger on_signup after insert on auth.users for each row execute function public.new_profile();
