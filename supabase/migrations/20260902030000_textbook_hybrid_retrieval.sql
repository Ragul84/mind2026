-- Citation-grade textbook retrieval: lexical exactness + existing GTE semantic
-- retrieval, fused in Postgres. This is additive and preserves the existing
-- match_textbook_chunks_gte RPC for all current clients.

alter table public.textbook_chunks
  add column if not exists search_vector tsvector
  ;

create or replace function public.match_textbook_chunks_hybrid(
  query_text text,
  query_embedding vector(384),
  match_count integer default 24,
  filter_language text default 'english',
  filter_board text default null,
  filter_class_level integer default null,
  rrf_k integer default 50
)
returns table (
  id text,
  source_id text,
  board text,
  class_level integer,
  subject text,
  chapter text,
  language text,
  chunk_type text,
  content text,
  similarity double precision,
  lexical_rank double precision,
  hybrid_score double precision
)
language sql
stable
as $$
  with q as (
    select websearch_to_tsquery('english', coalesce(query_text, '')) as tsq
  ), lexical as (
    select c.id, row_number() over (order by ts_rank_cd(c.search_vector, q.tsq) desc, c.id) as rank_ix,
      ts_rank_cd(c.search_vector, q.tsq)::double precision as lexical_rank
    from public.textbook_chunks c cross join q
    where q.tsq <> ''::tsquery
      and c.search_vector @@ q.tsq
      and (filter_language is null or c.language = filter_language)
      and (filter_board is null or c.board = filter_board)
      and (filter_class_level is null or c.class_level = filter_class_level)
    order by ts_rank_cd(c.search_vector, q.tsq) desc, c.id
    limit greatest(coalesce(match_count, 24) * 3, 24)
  ), semantic as (
    select c.id, row_number() over (order by c.embedding_gte <=> query_embedding, c.id) as rank_ix,
      (1 - (c.embedding_gte <=> query_embedding))::double precision as similarity
    from public.textbook_chunks c
    where query_embedding is not null and c.embedding_gte is not null
      and (filter_language is null or c.language = filter_language)
      and (filter_board is null or c.board = filter_board)
      and (filter_class_level is null or c.class_level = filter_class_level)
    order by c.embedding_gte <=> query_embedding, c.id
    limit greatest(coalesce(match_count, 24) * 3, 24)
  ), fused as (
    select coalesce(l.id, s.id) as id,
      coalesce(1.0 / (greatest(coalesce(rrf_k, 50), 1) + l.rank_ix), 0) * 1.35 +
      coalesce(1.0 / (greatest(coalesce(rrf_k, 50), 1) + s.rank_ix), 0) as hybrid_score,
      coalesce(l.lexical_rank, 0)::double precision as lexical_rank,
      coalesce(s.similarity, 0)::double precision as similarity
    from lexical l full outer join semantic s on s.id = l.id
  )
  select c.id, c.source_id, c.board, c.class_level, c.subject, c.chapter,
    c.language, c.chunk_type, c.content, f.similarity, f.lexical_rank, f.hybrid_score
  from fused f join public.textbook_chunks c on c.id = f.id
  order by f.hybrid_score desc, f.lexical_rank desc, f.similarity desc, c.id
  limit greatest(coalesce(match_count, 24), 1);
$$;

grant execute on function public.match_textbook_chunks_hybrid(text, vector, integer, text, text, integer, integer) to service_role;
