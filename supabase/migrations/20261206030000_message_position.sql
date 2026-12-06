-- A chat is saved as one batch, so created_at ties; position keeps the order.
alter table public.messages add column position int not null default 0;
drop index if exists public.messages_campaign_id_created_at_idx;
create index on public.messages (campaign_id, position);
