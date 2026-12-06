-- Agent + studio. Campaign brief from the marketer; chat stored as json (keeps key order, so prompt caching hits);
-- a private bucket for scenes and final PNGs (server writes with the secret key, pages read through signed URLs).
alter table public.campaigns add column brief text;
alter table public.messages alter column message type json using message::json;
insert into storage.buckets (id, name, public) values ('ads', 'ads', false) on conflict do nothing;
