create index if not exists textbook_chunks_search_vector_gin
  on public.textbook_chunks using gin (search_vector);
