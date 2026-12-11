-- Backfill book-level provenance for corpus documents that predate the source
-- catalog.  This is deliberately document-scoped: it never guesses a chapter
-- title from extracted PDF text.  The board/class/subject/language values are
-- accepted only when every chunk for the source agrees, so a displayed source
-- card is an honest label for the book that supplied the retrieved passage.

insert into public.textbook_source_documents (
  source_id,
  board,
  class_level,
  subject,
  language,
  book_title,
  document_scope,
  verification_status,
  field_provenance,
  metadata_source
)
select
  c.source_id,
  min(c.board) as board,
  min(c.class_level) as class_level,
  min(c.subject) as subject,
  min(c.language) as language,
  initcap(min(c.board)) || ' Class ' || min(c.class_level)::text || ' ' || replace(min(c.subject), '-', ' ') as book_title,
  case when min(c.board) = 'samacheer' then 'full_book' else 'unknown' end as document_scope,
  'verified_ingestion_manifest' as verification_status,
  jsonb_build_object(
    'board', 'verified_ingestion_manifest',
    'class_level', 'verified_ingestion_manifest',
    'subject', 'verified_ingestion_manifest',
    'language', 'verified_ingestion_manifest',
    'book_title', 'verified_ingestion_manifest'
  ) as field_provenance,
  jsonb_build_object(
    'origin', 'textbook_chunks_consensus_backfill',
    'note', 'Document-level metadata only; no chapter title inferred.'
  ) as metadata_source
from public.textbook_chunks c
where c.source_id is not null
  and c.source_id <> ''
group by c.source_id
having count(distinct c.board) = 1
   and count(distinct c.class_level) = 1
   and count(distinct c.subject) = 1
   and count(distinct c.language) = 1
on conflict (source_id) do nothing;
