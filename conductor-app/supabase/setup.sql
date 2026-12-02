-- Conductor: allt databasen behöver. Säkert att köra flera gånger.
-- Behövs bara om projektet får en NY databas (t.ex. om zippen laddas upp i ett nytt Lovable-projekt).
insert into storage.buckets (id, name, public) values ('songs', 'songs', false)
on conflict (id) do nothing;

drop policy if exists "Anyone can upload songs" on storage.objects;
drop policy if exists "Anyone can read songs" on storage.objects;
create policy "Anyone can upload songs" on storage.objects for insert to anon, authenticated with check (bucket_id = 'songs');
create policy "Anyone can read songs" on storage.objects for select to anon, authenticated using (bucket_id = 'songs');
-- Realtime (kanalen party:<KOD>) är Broadcast och Presence och behöver inga tabeller.
