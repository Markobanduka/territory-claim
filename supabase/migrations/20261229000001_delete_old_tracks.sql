-- Raw GPS readings are kept for 30 days. The painted map stays.
create extension if not exists pg_cron with schema pg_catalog;

select cron.schedule(
  'delete-old-tracks',
  '17 3 * * *',
  $$ delete from public.walk_tracks where uploaded_at < now() - interval '30 days' $$
);
