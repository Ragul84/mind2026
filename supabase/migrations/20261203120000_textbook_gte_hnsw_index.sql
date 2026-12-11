-- APPLIED 2026-12-03 (owner-approved) via pyq-embed apply_hnsw: single-threaded build, 64MB, 61 s; index valid. Rollback: pyq-embed rollback_hnsw.
--
-- Diagnosis (2026-12-03, EXPLAIN ANALYZE via pyq-embed diag on production):
--   * textbook_chunks has an HNSW index only on the legacy 1536-d `embedding` column; there is NO index on
--     `embedding_gte` (vector(384), gte-small), which is what match_textbook_chunks_gte and MIGA search.
--   * every call is a sequential scan + sort: 41.6 s with the `c.id` tie-break, 13.0 s without it,
--     against the 8 s API statement timeout, so the RPC always fails and MIGA silently falls back to lexical.
--   * only 16,058 of 64,526 chunks have embedding_gte; see scripts/exam-intelligence/backfill-gte.cjs.
--
-- Run outside a transaction (CONCURRENTLY): psql -f, or the SQL editor statement by statement.

create index concurrently if not exists textbook_chunks_embedding_gte_hnsw
  on public.textbook_chunks using hnsw (embedding_gte vector_cosine_ops)
  with (m = 16, ef_construction = 64);

-- Same signature and result shape as today; ordering by distance only so the HNSW index is usable.
-- pgvector 0.8 iterative scan keeps returning rows when the language/board filters discard index candidates.
create or replace function public.match_textbook_chunks_gte(
  query_embedding vector(384),
  match_count integer,
  filter_language text,
  filter_board text default null
)
returns table (
  id text, source_id text, board text, class_level integer, subject text, chapter text,
  language text, chunk_type text, content text, similarity double precision
)
language plpgsql
stable
as $$
begin
  perform set_config('hnsw.ef_search', '100', true);
  perform set_config('hnsw.iterative_scan', 'relaxed_order', true);
  return query
    select c.id, c.source_id, c.board, c.class_level, c.subject, c.chapter, c.language, c.chunk_type, c.content,
           1 - (c.embedding_gte <=> query_embedding) as similarity
    from public.textbook_chunks as c
    where c.embedding_gte is not null
      and (filter_language is null or c.language = filter_language)
      and (filter_board is null or c.board = filter_board)
    order by c.embedding_gte <=> query_embedding
    limit greatest(coalesce(match_count, 6), 1);
end;
$$;
