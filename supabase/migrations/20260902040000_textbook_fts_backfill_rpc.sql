create or replace function public.backfill_textbook_search_vector(batch_size integer default 500)
returns table (updated integer, remaining bigint)
language plpgsql security definer set search_path = public as $$
declare updated_count integer;
begin
  with batch as (
    select id from public.textbook_chunks
    where search_vector is null
    order by id limit greatest(least(coalesce(batch_size, 500), 1000), 1)
    for update skip locked
  ), changed as (
    update public.textbook_chunks c
    set search_vector = setweight(to_tsvector('english', coalesce(c.source_id, '')), 'A') || setweight(to_tsvector('english', coalesce(c.subject, '')), 'A') || setweight(to_tsvector('english', coalesce(c.chapter, '')), 'B') || setweight(to_tsvector('english', coalesce(c.content, '')), 'D')
    from batch where c.id = batch.id returning 1
  ) select count(*) into updated_count from changed;
  return query select updated_count, (select count(*) from public.textbook_chunks where search_vector is null);
end;
$$;
grant execute on function public.backfill_textbook_search_vector(integer) to service_role;
