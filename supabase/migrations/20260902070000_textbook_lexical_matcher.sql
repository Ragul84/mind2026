create or replace function public.match_textbook_chunks_lexical(query_text text, match_count integer default 24, filter_language text default 'english', filter_board text default null, filter_class_level integer default null)
returns table (id text, source_id text, board text, class_level integer, subject text, chapter text, language text, chunk_type text, content text, lexical_rank double precision)
language sql stable as $$
  with q as (select websearch_to_tsquery('english', coalesce(query_text,'')) tsq)
  select c.id,c.source_id,c.board,c.class_level,c.subject,c.chapter,c.language,c.chunk_type,c.content,ts_rank_cd(c.search_vector,q.tsq)::double precision
  from public.textbook_chunks c cross join q
  where q.tsq <> ''::tsquery and c.search_vector @@ q.tsq
    and (filter_language is null or c.language=filter_language)
    and (filter_board is null or c.board=filter_board)
    and (filter_class_level is null or c.class_level=filter_class_level)
  order by ts_rank_cd(c.search_vector,q.tsq) desc,c.id
  limit greatest(coalesce(match_count,24),1);
$$;
grant execute on function public.match_textbook_chunks_lexical(text, integer, text, text, integer) to service_role;
