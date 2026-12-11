-- Cache column for MIGA-generated PYQ explanations.
--
-- ExplainWithMiga (components/ExplainWithMiga.tsx, used in the PYQ reader)
-- was calling the live MIGA chat stream on every single tap, for every
-- student, for every question — the same static question always produces
-- the same explanation, so this was pure unmetered, uncapped repeat cost.
-- The existing `explanation` column is unrelated leftover ingestion text
-- ("Selected <option text>"), not a real explanation, so this is a new
-- column rather than a reuse.

alter table public.pyq_questions
  add column if not exists ai_explanation text;

comment on column public.pyq_questions.ai_explanation is
  'MIGA-generated micro-lesson explanation, cached on first generation so every subsequent student reads it for free instead of triggering a new LLM call.';
