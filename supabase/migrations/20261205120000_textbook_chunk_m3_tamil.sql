-- STAGED (not applied). Owner approved building it 2026-12-05; apply only after the gte backfill finishes.
-- Tamil-capable vectors (Cloudflare Workers AI @cf/baai/bge-m3, 1024-d, normalised) for Tamil-medium passages.
-- Kept in a SEPARATE small table so textbook_chunks rows (and their TOAST) are never rewritten - that rewrite
-- is what drained the Disk IO budget during the gte backfill. Rollback: drop the function and the table.
create table if not exists public.textbook_chunk_m3 (
  id text primary key references public.textbook_chunks(id) on delete cascade,
  embedding vector(1024) not null,
  created_at timestamptz not null default now()
);
alter table public.textbook_chunk_m3 enable row level security;  -- no policies: service role / definer only

create or replace function public.match_textbook_chunks_m3(
  query_embedding vector(1024),
  match_count integer,
  filter_board text default null
)
returns table (
  id text, source_id text, board text, class_level integer, subject text, chapter text,
  language text, chunk_type text, content text, similarity double precision
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform set_config('hnsw.ef_search', '100', true);
  perform set_config('hnsw.iterative_scan', 'relaxed_order', true);
  return query
    select c.id, c.source_id, c.board, c.class_level, c.subject, c.chapter, c.language, c.chunk_type, c.content,
           1 - (m.embedding <=> query_embedding) as similarity
    from public.textbook_chunk_m3 as m
    join public.textbook_chunks as c on c.id = m.id
    where (filter_board is null or c.board = filter_board)
    order by m.embedding <=> query_embedding
    limit greatest(coalesce(match_count, 6), 1);
end;
$$;
grant execute on function public.match_textbook_chunks_m3(vector, integer, text) to anon, authenticated, service_role;
-- The HNSW index is created AFTER the vectors are loaded (single-threaded, 64 MB), in a separate step:
--   set max_parallel_maintenance_workers = 0; set maintenance_work_mem = '64MB';
--   create index textbook_chunk_m3_hnsw on public.textbook_chunk_m3 using hnsw (embedding vector_cosine_ops) with (m = 16, ef_construction = 64);
