-- New Supabase projects don't grant API roles table access; RLS still limits which rows each user sees.
grant select, insert, update, delete on
  public.brands, public.products, public.campaigns, public.ads, public.variants, public.feedback, public.messages, public.events
  to authenticated;
grant select on public.workspaces to authenticated;
grant select, insert, update on public.store_cache to service_role;
