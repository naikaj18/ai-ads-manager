-- Tier 1 schema. Every row belongs to a workspace (one per user for now); RLS limits rows to its owner.
create extension if not exists moddatetime schema extensions;

create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create function public.my_workspace() returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.workspaces where owner_id = (select auth.uid())
$$;

create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.workspaces (owner_id) values (new.id);
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

insert into public.workspaces (owner_id) select id from auth.users on conflict do nothing;

create table public.brands (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null default public.my_workspace() references public.workspaces on delete cascade,
  domain text not null,
  url text not null,
  status text not null default 'researching' check (status in ('researching', 'ready', 'failed', 'stale')),
  kit jsonb not null default '{}',
  report jsonb not null default '{}',
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, domain)
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null default public.my_workspace() references public.workspaces on delete cascade,
  brand_id uuid not null references public.brands on delete cascade,
  external_id text not null,
  title text not null,
  description text,
  url text,
  product_type text,
  tags text[] not null default '{}',
  price numeric,
  compare_at_price numeric,
  currency text,
  available boolean not null default true,
  images jsonb not null default '[]',
  created_at timestamptz not null default now(),
  unique (brand_id, external_id)
);

create table public.campaigns (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null default public.my_workspace() references public.workspaces on delete cascade,
  brand_id uuid not null references public.brands on delete cascade,
  name text not null,
  phase text not null default 'setup' check (phase in ('setup', 'concepts', 'generating', 'reviewing', 'done')),
  mode text not null default 'guided' check (mode in ('guided', 'auto')),
  created_at timestamptz not null default now()
);

create table public.ads (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null default public.my_workspace() references public.workspaces on delete cascade,
  campaign_id uuid not null references public.campaigns on delete cascade,
  product_id uuid references public.products on delete set null,
  concept jsonb not null,
  created_at timestamptz not null default now()
);

-- One row per version. New versions are new rows (parent_id); only status/output fields change in place.
create table public.variants (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null default public.my_workspace() references public.workspaces on delete cascade,
  ad_id uuid not null references public.ads on delete cascade,
  parent_id uuid references public.variants on delete set null,
  ratio text not null default '9:16',
  style text not null default 'scene' check (style in ('scene', 'studio')),
  status text not null default 'queued' check (status in ('queued', 'generating', 'ready', 'failed')),
  layout jsonb not null,
  scene_path text,
  png_path text,
  critic jsonb,
  change_summary text,
  error text,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.feedback (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null default public.my_workspace() references public.workspaces on delete cascade,
  variant_id uuid not null references public.variants on delete cascade,
  text text not null,
  created_at timestamptz not null default now()
);

create table public.messages (
  id text primary key,
  workspace_id uuid not null default public.my_workspace() references public.workspaces on delete cascade,
  campaign_id uuid not null references public.campaigns on delete cascade,
  message jsonb not null,
  created_at timestamptz not null default now()
);

create table public.events (
  id bigint generated always as identity primary key,
  workspace_id uuid not null default public.my_workspace() references public.workspaces on delete cascade,
  type text not null,
  payload jsonb not null default '{}',
  created_at timestamptz not null default now()
);

-- Raw research shared across workspaces, keyed by store domain. Server-only (no policies).
create table public.store_cache (
  domain text primary key,
  data jsonb not null,
  fetched_at timestamptz not null default now()
);

create index on public.products (brand_id);
create index on public.campaigns (brand_id);
create index on public.ads (campaign_id);
create index on public.variants (ad_id);
create index on public.feedback (variant_id);
create index on public.messages (campaign_id, created_at);
create index on public.events (workspace_id, created_at);

create trigger brands_updated_at before update on public.brands
  for each row execute procedure extensions.moddatetime (updated_at);
create trigger variants_updated_at before update on public.variants
  for each row execute procedure extensions.moddatetime (updated_at);

alter table public.workspaces enable row level security;
alter table public.store_cache enable row level security;
create policy "own workspace" on public.workspaces for select using (owner_id = (select auth.uid()));

do $$
declare t text;
begin
  foreach t in array array['brands', 'products', 'campaigns', 'ads', 'variants', 'feedback', 'messages', 'events'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy "workspace rows" on public.%I for all using (workspace_id = (select public.my_workspace())) with check (workspace_id = (select public.my_workspace()))',
      t
    );
  end loop;
end $$;

alter publication supabase_realtime add table public.brands, public.variants;
