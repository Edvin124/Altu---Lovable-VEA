-- Conductor: everything the database needs. Safe to run more than once.
-- Only needed if the project gets a NEW database (for example if the zip is uploaded to a new Lovable project).
insert into storage.buckets (id, name, public) values ('songs', 'songs', false)
on conflict (id) do nothing;

drop policy if exists "Anyone can upload songs" on storage.objects;
drop policy if exists "Anyone can read songs" on storage.objects;
create policy "Anyone can upload songs" on storage.objects for insert to anon, authenticated with check (bucket_id = 'songs');
create policy "Anyone can read songs" on storage.objects for select to anon, authenticated using (bucket_id = 'songs');
-- Realtime (the channel party:<CODE>) is Broadcast and Presence and needs no tables.
