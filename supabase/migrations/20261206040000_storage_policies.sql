-- Ad images live under <workspace_id>/... in the private "ads" bucket. The app reads and writes them with the
-- user's own session, so each user reaches only their workspace's folder (no admin key involved).
create policy "ads: read own workspace" on storage.objects for select to authenticated
  using (bucket_id = 'ads' and (storage.foldername(name))[1] = (select public.my_workspace())::text);
create policy "ads: add to own workspace" on storage.objects for insert to authenticated
  with check (bucket_id = 'ads' and (storage.foldername(name))[1] = (select public.my_workspace())::text);
create policy "ads: replace in own workspace" on storage.objects for update to authenticated
  using (bucket_id = 'ads' and (storage.foldername(name))[1] = (select public.my_workspace())::text);
