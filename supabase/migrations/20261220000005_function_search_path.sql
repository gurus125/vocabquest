-- Pin the search_path of the updated_at trigger helper (Supabase security
-- advisor 0011). It only calls now(), which lives in pg_catalog.
alter function public.touch_updated_at() set search_path = '';
