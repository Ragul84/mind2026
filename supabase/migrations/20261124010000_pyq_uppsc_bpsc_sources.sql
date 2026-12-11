-- Lets UPPSC / BPSC papers (imported from the PreTest bundle) pass the verified-PYQ gate.
-- Same function as 20260901000000_pyq_upsc_source_gate_fix.sql with three exams added.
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
      when 'UPPSC' then p_source_id ~ '^uppsc-pre-\d{4}$'
      when 'UPPSC MAINS' then p_source_id ~ '^uppsc-mains-\d{4}$'
      when 'BPSC'  then p_source_id ~ '^bpsc-pre-\d{4}$'
      else false
    end;
$$;
grant execute on function public.is_verified_pyq_source to service_role, authenticated, anon;
