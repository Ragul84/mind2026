-- Fix is_verified_pyq_source() to recognize the UPSC source_id naming actually
-- used by every UPSC ingest (GS1 + CSAT), and its own "-fixed" (re-verified)
-- variant. This gate has been wrong since UPSC PYQ ingestion began: it only
-- matched 'web-upsc-cse-prelims-gs1%', but every real UPSC row (2011-2025
-- GS1, 2021-2025 CSAT) is actually source_id 'upsc-cse-prelims-<year>-gs1'
-- (or '...-gs1-fixed') / 'upsc-csat-paper2-<year>' — none of which matched.
-- Net effect: 0 UPSC questions were ever visible in pyq_verified_clean (and
-- therefore the app's PYQ browser), even though the underlying data has been
-- fully official-key verified. Keep the old pattern too in case any legacy
-- row still uses it.

create or replace function public.is_verified_pyq_source(p_source_id text, p_exam text)
returns boolean
language sql
immutable
as $$
  select
    case upper(p_exam)
      when 'TNPSC' then p_source_id ~ '^(tnpsc-group[124]|tnpsc-group2a|tnpsc-acf)'
      when 'UPSC'  then p_source_id ~ '^(web-upsc-cse-prelims-gs1|upsc-cse-prelims-\d{4}-gs1|upsc-csat-paper2-\d{4})'
      when 'SSC'   then p_source_id like 'examside-ssc-cgl-tier-i%'
      when 'JEE'   then p_source_id ~ '^(examside-jee|official-jee-advanced-2026)'
      when 'NEET'  then p_source_id ~ '^(testbook-neet-correct-option|official-neet)'
      else false
    end;
$$;

grant execute on function public.is_verified_pyq_source to service_role, authenticated, anon;
