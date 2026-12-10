-- Styles the marketer saved from an ad, reused across the brand's campaigns: [{ "name": text, "style": AdStyle }].
alter table public.brands add column presets jsonb not null default '[]'::jsonb;
