-- Samacheer Class 6-7 Term-book subject re-tagging.
--
-- Confirmed 2026-09-03: 6 sources (samacheer-class-{6,7}-science-english-
-- term-{1,2,3}-pdf, 1,730 chunks) are genuinely combined volumes — the
-- book's own header reads "SCIENCE SOCIAL SCIENCE" — real Science content
-- (motion, mixtures, plants) sits alongside real History/Geography/Civics
-- content (Harappan civilization, the Indian Ocean, Indian dance/music) and
-- Tamil-vocabulary glossary sections, all tagged subject='science' because
-- that's the filename's label. The existing citation-code mitigation
-- (isCombinedBook()) already drops the unreliable subject from these
-- sources' citations rather than show a wrong one ("Samacheer Class 6"
-- instead of a wrong "Samacheer Class 6 science" on a history passage) —
-- correct, but less specific than it could be. English and Mathematics
-- term-books were checked and are genuinely single-subject; not affected.
--
-- This column holds the real, content-classified subject once a
-- classification pass fills it in (a separate offline data script, not
-- this migration). Nullable and additive: nothing reads it until the
-- classification pass runs and the citation code is updated to prefer it.

alter table public.textbook_chunks
  add column if not exists subject_reclassified text;

comment on column public.textbook_chunks.subject_reclassified is
  'Content-classified subject (science / social-science / tamil-language / other) for chunks whose filename-derived subject is unreliable, e.g. combined Samacheer Term-books. Null until the classification pass has run for that chunk.';
