-- Studio redesign: visible research steps, a creative brief per campaign, layered ads.

-- Research steps the marketer watches complete, and the creative director's first observation.
alter table public.brands add column progress text[] not null default '{}', add column insight text;
update public.brands set progress = array['store', 'identity', 'products', 'positioning', 'strategy'] where status = 'ready';

-- The product's best photo for an ad: { src, kind: 'cutout' | 'card', path }. Found once, reused by every ad.
alter table public.products add column hero jsonb;

-- A campaign starts as a brief (hero product + three angles) that the marketer approves before any image is made.
alter table public.campaigns drop constraint campaigns_phase_check;
alter table public.campaigns rename column phase to status;
alter table public.campaigns rename column brief to direction;
alter table public.campaigns drop column mode;
-- Earlier test campaigns use the old ad format: kept, but out of the way.
update public.campaigns set status = 'archived';
alter table public.campaigns
  add constraint campaigns_status_check check (status in ('brief', 'generating', 'ready', 'archived')),
  alter column status set default 'brief',
  add column product_id uuid references public.products on delete set null,
  add column brief jsonb not null default '{}',
  add column updated_at timestamptz not null default now();
create trigger campaigns_updated_at before update on public.campaigns
  for each row execute procedure extensions.moddatetime (updated_at);

-- Each ad sells one angle; each version is a document of layers.
alter table public.ads rename column concept to angle;
alter table public.variants rename column layout to layers;
alter table public.variants rename column scene_path to background_path;
alter table public.variants drop constraint variants_style_check;
update public.variants set style = 'plain' where style = 'studio';
alter table public.variants add constraint variants_style_check check (style in ('scene', 'plain'));
