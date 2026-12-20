-- Pin the search_path of set_updated_at (Supabase security advisor: function_search_path_mutable).
alter function public.set_updated_at() set search_path = '';
