-- MindGains Phase 3: conservative fallback evidence for the learner-selected
-- Quiz Hub route. This never creates or verifies global question mappings.
-- Exact question->concept mappings remain the higher-trust path.

create or replace function public.private_attach_quiz_route_evidence()
returns trigger language plpgsql security definer set search_path=public as $$
declare v_route_key text; v_node uuid;
begin
  if new.source not in ('quiz_hub','quick_sprint') then return new; end if;
  v_route_key:=left(nullif(trim(new.metadata->>'quiz_route_key'),''),240);
  if v_route_key is null then return new; end if;

  select m.node_id into v_node
  from public.learning_node_mappings m
  join public.learning_nodes n on n.id=m.node_id
  where m.source_system='quiz_route'
    and m.source_key=v_route_key
    and m.mapping_status='verified'
    and m.confidence=1
    and n.kind='topic'
    and n.status='active'
  limit 1;

  if v_node is null then return new; end if;
  insert into public.learner_event_concepts(event_id,user_id,concept_id,mapping_status,mapping_confidence,evidence_weight)
  values(new.id,new.user_id,v_node,'inferred',0.75,0.6)
  on conflict(event_id,concept_id) do nothing;
  perform public.private_recompute_learner_concept_state(new.user_id,v_node,now());
  return new;
end;
$$;

drop trigger if exists phase3_attach_quiz_route_evidence on public.learner_evidence_events;
create trigger phase3_attach_quiz_route_evidence
after insert on public.learner_evidence_events
for each row execute function public.private_attach_quiz_route_evidence();

revoke all on function public.private_attach_quiz_route_evidence() from public,anon,authenticated;

comment on function public.private_attach_quiz_route_evidence() is
'Adds conservative topic-level learner evidence only when an event names a server-registered Quiz Hub route. It never creates a question-concept mapping and cannot unlock automatic recovery.';

