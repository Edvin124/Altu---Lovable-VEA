insert into storage.buckets (id, name, public) values ('songs', 'songs', false) on conflict (id) do nothing;
create policy "Anyone can upload songs" on storage.objects for insert to anon, authenticated with check (bucket_id = 'songs');
create policy "Anyone can read songs" on storage.objects for select to anon, authenticated using (bucket_id = 'songs');