# MindGains Phase 3 — Learner Intelligence + Mastery Engine

Date: 2026-09-08  
Workspace: `C:\mindwhite`  
Implementation status: Phase 1, Phase 2, Phase 3, and the conservative Quiz Hub route-evidence migration are deployed to the configured Supabase project. Route taxonomy is seeded; exact editorial question-to-concept mapping, recovery catalog supply, historical backfill, and physical-device QA remain rollout work.

## Executive summary

Phase 3 adds a persistent, server-authoritative learner model on top of the stable question, exposure, Test Series, scoring, and analytics foundations from Phases 1 and 2.

The implemented loop is:

`assessment answer → idempotent evidence event → trusted concept mapping → recomputable mastery state → recovery task → verified-question recovery session → immediate retest → delayed retention check → updated mastery`

The system does not ask an LLM to decide mastery. Mastery, confidence, recovery eligibility, review timing, and recommendation priority are transparent deterministic rules. Miga receives only a bounded, record-backed context.

The production database now exposes the Phase 1/2/3 relations and RPCs. A code-reviewed Quiz Hub route taxonomy has been seeded (499 nodes, 439 route mappings, 437 deduplicated aliases), so new signed-in Quiz Hub answers can create conservative topic-level learner evidence. These route mappings are not exact verified question-to-concept mappings, cannot unlock automatic recovery, and do not claim concept-level provenance. Exact editorial mappings and validated recovery question supply remain required for the full recovery loop.

## 1. Architecture

Phase 3 is an additive intelligence layer. It does not replace Phase 1 identities/exposures/bookmarks, Phase 2 test scoring/responses/ranking, the verified PYQ service, textbook evidence, or the existing Miga endpoint.

The architecture has five layers:

1. Canonical knowledge graph: stable learning nodes, aliases, source mappings, question-to-concept mappings, and learning-object references.
2. Immutable evidence ledger: every meaningful assessment response has one external idempotency key and zero or more trusted concept links.
3. Recomputable projection: `learner_concept_states` is derived from evidence and can be safely rebuilt.
4. Recovery and recommendation: evidence-backed recovery tasks, private server-scored quizzes, immediate/delayed retests, and a bounded daily action queue.
5. Product adapters: Quiz Hub, Test Series, PYQ paper, result diagnosis, recovery UI, mastery UI, and bounded Miga context.

Practical effects:

- A repeated Article 32 error in different tests becomes one auditable concept history rather than two unrelated wrong answers.
- A nullified PYQ is reviewable but never changes mastery.
- A learner can pass an immediate recovery quiz without being falsely declared mastered.
- A delayed recall contributes more evidence than an immediate retry.
- A frequently tested PYQ concept moves up the work queue but does not gain mastery points.
- Verified NCERT/Samacheer references can be attached to recovery; absent provenance produces no textbook claim.
- The model survives app restarts and device changes because the authoritative state is in Supabase.

Compared structurally with conventional assessment products, the differentiation is not another score dashboard. MindGains now has the foundation to connect a paid-grade frozen test response to concept evidence, textbook provenance, targeted recovery, delayed recall, and Miga using the same learner state. That closed loop is the product advantage; production content mapping quality will determine whether the advantage is real in use.

## 2. Concept taxonomy

Implemented a canonical hierarchy that supports both exam and school learning:

- Exam → Subject → Topic → Concept
- Curriculum → Class → Subject → Chapter → Concept

`learning_nodes` supports `exam`, `curriculum`, `class`, `subject`, `chapter`, `topic`, and `concept`. Exam is optional, so the primary design is not locked to UPSC/TNPSC/SSC and can represent CBSE, NCERT, Samacheer, NEET, JEE, and Classes 1–12.

Stable identity uses normalized keys plus hierarchy. Aliases and source-system mappings prevent labels such as `fundamental-rights`, `fundamental_rights`, and `Fundamental Rights` from silently creating separate states. Merged nodes retain a canonical target.

## 3. Question-concept mapping

`question_concept_mappings` maps a stable question ID to one or more concepts with:

- status: `verified`, `inferred`, or `unresolved`
- confidence
- mapping source: editorial, existing metadata, textbook, PYQ, or assisted
- primary/secondary relationship
- evidence and verifier metadata

Rules:

- unresolved mappings are retained for audit but never drive mastery;
- inferred mappings require confidence of at least 0.75 to contribute weighted evidence;
- automatic recovery requires a verified mapping with confidence of at least 0.90;
- assisted classification is never silently promoted to verified;
- topic strings are never automatically treated as verified concepts by the backfill tool.

## 4. Learner event model

`learner_evidence_events` is the immutable event ledger. It records event ID, user, source, source session/attempt, stable question, result, timing, difficulty, optional explicit confidence, retention kind, metadata, and algorithm version.

Exact-once behavior is enforced by `unique(user_id, external_event_id)`.

Connected event sources:

- Quiz Hub normal/timed/unseen/incorrect/bookmarked modes through the shared reader;
- Test Series through the normalized server-scored response table and submission trigger;
- verified PYQ paper answers;
- recovery immediate retests and delayed retention checks.

Important exclusions:

- nullified/grace PYQs do not create mastery evidence;
- merely revealing a PYQ answer does not count as retrieval;
- AI-generated Sprint items without stable trusted question/concept mappings do not alter mastery;
- lessons and Study Lab objects are modeled for future evidence, but Phase 3 does not fake completion evidence from them.

The previous Quiz Hub double-count path was removed: answers are recorded once during interaction and are no longer re-recorded as a completion batch.

## 5. Learner concept state

`learner_concept_states` maintains a bounded projection per user and concept:

- exposure, attempts, correct, incorrect, skipped;
- weighted and recent accuracy;
- repeat errors;
- last seen/correct/wrong;
- average and recent response time;
- delayed retention passes/failures;
- mastery score and state;
- confidence score and band;
- next review time;
- explainable diagnostic JSON;
- algorithm version and update time.

The state is server-authoritative. Client storage is used only for legacy notebook UX, not critical mastery state.

## 6. Mastery algorithm

Mastery V1 is transparent and evidence-weighted.

Evidence weights account for:

- difficulty: easy 0.8, medium/default 1.0, hard 1.2;
- source trust: Test Series/recovery 1.0, verified PYQ 0.95, Quiz Hub/Quick Sprint 0.8, other supported evidence 0.65;
- mapping trust: verified 1.0, accepted inferred mappings capped at 0.8;
- retention: immediate 1.1, delayed 1.35.

The score combines weighted accuracy (62%), recent 30-day accuracy (23%), and retention accuracy (15%), with a bounded repeated-error penalty.

States:

- `UNSEEN`
- `INTRODUCED`
- `LEARNING`
- `WEAK`
- `DEVELOPING`
- `PROFICIENT`
- `MASTERED`
- `DUE_FOR_REVIEW`
- `AT_RISK`

Guardrails:

- one correct easy answer remains `INTRODUCED`;
- sparse high accuracy cannot create mastery;
- `MASTERED` requires established confidence, at least two delayed-retention passes, evidence across at least four days, and at least four verified-mapping events;
- one wrong answer does not harshly erase established knowledge;
- repeat errors can create `WEAK` without relying on an LLM diagnosis.

## 7. Confidence model

Confidence is separate from mastery score. It uses:

- bounded evidence volume;
- independent session breadth;
- independent day breadth;
- verified-mapping share.

Bands are `insufficient`, `emerging`, and `established`. The UI says “limited evidence,” “growing evidence,” or “well established evidence” rather than exposing misleading decimal precision.

## 8. Recency and decay

Phase 3 does not subtract arbitrary mastery points every day. Demonstrated knowledge remains demonstrated knowledge.

Instead, the system schedules another retrieval opportunity based on state and repeated errors. Default intervals are approximately:

- weak: 1 day;
- learning: 2 days;
- developing: 5 days;
- proficient: 14 days;
- mastered: 35 days.

Repeated errors shorten the interval. An overdue proficient/mastered concept becomes `DUE_FOR_REVIEW`. `AT_RISK` requires negative retention evidence, not inactivity alone.

## 9. Mistake Intelligence V2

Supported categories:

- knowledge gap;
- concept confusion;
- careless error;
- calculation error;
- misread question;
- time pressure;
- guess;
- unknown.

Every signal stores classification source, confidence, optional learner confirmation, and qualifying explanation.

Safety rules:

- an explicitly “Sure” wrong answer creates a deterministic `HIGH_CONFIDENCE_ERROR` signal;
- speed alone never implies confidence or carelessness;
- repeated misses may be presented as “Likely concept confusion,” never established fact;
- the learner can explicitly confirm/correct a mistake category through a server RPC.

## 10. Recovery queue

`recovery_tasks` is the single server-side queue for weak, at-risk, and due concepts that have sufficient verified question supply.

Priority combines:

- mastery state/severity;
- repeat errors;
- overdue review time;
- verified historical PYQ importance;
- unfinished recovery where applicable.

PYQ importance is explicitly isolated in `private_concept_pyq_importance` and does not appear inside mastery recomputation.

Legacy `weak_topics` remains available for old/manual flows, but Quiz Mistake Notebook no longer creates fake concept states from session titles such as “Polity mistakes.” Phase 3 mastery/recovery is the authoritative due queue for mapped assessment evidence.

## 11. Recovery quiz logic

Recovery question selection requires:

- exact verified concept mapping;
- mapping confidence of at least 0.90;
- question trust status `validated` or `verified`;
- distinct question families;
- unseen questions before previously seen questions;
- a different family from the failed question where supply permits;
- 3–5 questions in the initial experiment, with architecture supporting 3–7.

The answer key and explanation are held in `assessment_question_catalog`, which has RLS enabled and no client select policy. The start RPC strips answer/explanation fields. The server scores submissions and returns review data only after submission.

## 12. Retest and retention

The recovery plan is:

1. Understand.
2. Practise with a targeted verified set.
3. Take an immediate retrieval check.
4. Return for delayed retention.

A 70% threshold currently passes a recovery session. Passing the immediate phase schedules a delayed check seven days later and does not create instant mastery. Passing delayed retention contributes stronger evidence; failure returns the task to the queue without resetting all previous learning.

## 13. Spaced revision integration

Phase 3 provides one canonical `next_review_at` per learner/concept and one recovery queue. It preserves the useful legacy weak-area data but stops creating new coarse weak-topic records from assessment session labels.

Full retirement/migration of every legacy `weak_topics` caller is intentionally not forced in this migration. Quick Sprint or revision content without stable IDs remains outside mastery until it uses the verified catalog. This avoids converting weak metadata into false learner knowledge.

## 14. Recommendation engine

`get_daily_intelligence_queue` returns a bounded ranked set of actions such as:

- due recovery quiz;
- concept review;
- available scheduled Test Series paper.

The pure ranking module also supports continuing a lesson, PYQ practice, Quick Sprint, and Study Lab for Phase 4 adapters.

Ranking uses weakness, review urgency, repeat errors, PYQ importance, schedule, unfinished work, time budget, and recency penalty. It limits same-subject repetition to two actions to reduce fatigue.

Recommendation acceptance and recovery completion now use an idempotent `record_learner_action` path. Metrics can therefore measure acceptance, completion, retest pass/fail, and experiment outcomes rather than clicks alone.

## 15. PYQ prioritization

Verified PYQ answers are real learner evidence. Officially nullified questions are excluded.

Historical topic frequency is stored as separate importance metadata. It can increase recovery/practice priority by a bounded amount but cannot increase mastery. Product language remains “Frequently tested historically,” never a prediction.

## 16. Textbook grounding

`learning_object_refs` supports verified references to textbook chunks, lessons, Study Lab artifacts, questions, PYQs, flashcards, Miga explanations, and recovery quizzes.

Recovery/mastery surfaces display textbook references only when a verified object exists. `ExplainWithMiga` no longer displays a textbook-grounded footer unconditionally. When provenance is absent, no NCERT/Samacheer claim is made.

The model supports the intended routing policy—Samacheer for applicable TNPSC concepts and NCERT/approved sources for applicable UPSC concepts—but production accuracy depends on seeding verified references from the existing retrieval corpus.

## 17. Miga context API

`get_miga_learner_context` returns a bounded payload containing:

- top weak concepts;
- due reviews;
- most recent assessment summary;
- current recovery task;
- up to five verified relevant sources.

The client limits serialized context to 3,500 characters. It does not dump full history. Miga receives the original question, learner selection, correct answer, verified explanation, concept, relevant record-backed history, and verified source only when available. The prompt explicitly forbids invented history, weaknesses, or citations.

## 18. Post-mock diagnosis

The serious Test Series result now includes “What cost you marks?” and “Your biggest opportunities.”

It supports:

- concepts responsible for marks lost;
- marks lost on concepts with previous error history;
- ranked `Fix this` actions;
- verified-source recovery availability;
- easier questions missed only when at least 80% of the paper has usable difficulty metadata;
- time leakage only with at least five current correct answers in a subject and a historical subject baseline;
- conservative language: “marks were lost on concepts with previous error history,” not “recoverable marks.”

## 19. UI changes

Added three focused consumer surfaces:

1. Test result diagnosis through `PostMockDiagnosis`.
2. “Your learning map” with weak/due/all concepts, plain-language state, confidence wording, reason, verified source, and `Fix this` action.
3. Recovery session with Understand → Practise → Check, server-scored review, and delayed-retention messaging.

Quiz Hub now links to “Weak & due concepts.” The UI does not expose raw diagnostic dashboards or fake precise readiness percentages.

Expo web export succeeds. Physical Android/iOS device interaction, small-screen layout, haptics, back navigation, and offline/reconnect behavior still require the planned Expo device pass.

## 20. Database changes

Migrations:

- `supabase/migrations/20260908020000_phase3_learner_intelligence.sql`
- `supabase/migrations/20260908030000_phase3_quiz_route_evidence.sql`

The route-evidence migration resolves only pre-registered Quiz Hub routes, attaches inferred topic evidence at confidence 0.75 with weight 0.60, and never writes to `question_concept_mappings`.

New tables:

- `learning_nodes`
- `learning_node_aliases`
- `learning_node_mappings`
- `assessment_question_catalog`
- `question_concept_mappings`
- `learning_object_refs`
- `learner_evidence_events`
- `learner_event_concepts`
- `learner_concept_states`
- `learner_mistake_signals`
- `recovery_tasks`
- `recovery_sessions`
- `learner_action_events`
- `learner_recompute_jobs`
- `learner_intelligence_metrics`

New view:

- `learner_recovery_metrics_daily` (service-only)

Key RPCs/functions:

- `record_learner_question_event`
- `private_ingest_test_attempt_evidence`
- `private_recompute_learner_concept_state`
- `ensure_learner_recovery_queue`
- `start_recovery_session`
- `submit_recovery_session`
- `confirm_mistake_category`
- `record_learner_action`
- `get_learner_mastery_summary`
- `get_recovery_queue`
- `get_miga_learner_context`
- `get_daily_intelligence_queue`
- `get_post_mock_diagnosis`

All mutations are constrained by security-definer RPCs. Own-user RLS protects learner records. The private answer catalog and operational metrics are not client-readable.

## 21. Files changed

Added:

- `supabase/migrations/20260908020000_phase3_learner_intelligence.sql`
- `supabase/migrations/20260908030000_phase3_quiz_route_evidence.sql`
- `utils/learnerIntelligenceTypes.ts`
- `utils/masteryEngine.ts`
- `utils/learnerTaxonomy.ts`
- `utils/mistakeIntelligence.ts`
- `utils/recoveryPlanner.ts`
- `utils/recommendationEngine.ts`
- `utils/learnerIntelligenceService.ts`
- `components/assessment/PostMockDiagnosis.tsx`
- `app/mastery/index.tsx`
- `app/recovery/[taskId].tsx`
- `scripts/admin/learner-intelligence-cli.cjs`
- `scripts/admin/sync-quiz-route-taxonomy.cjs`
- `scripts/admin/learner-intelligence-workspace/concepts.json`
- `scripts/admin/learner-intelligence-workspace/question-concept-mappings.json`
- `scripts/tests/learner-intelligence-phase3.test.cjs`
- `scripts/tests/learner-intelligence-phase3-sql.test.sql`
- `scripts/tests/mock-assembly-live.cjs`
- `mindgains-phase3-learner-intelligence-report.md`

Modified:

- `app/quiz/reader.tsx`
- `app/pyq/paper.tsx`
- `app/quiz-hub/index.tsx`
- `app/test-series/result/[attemptId].tsx`
- `app/test-series/review/[attemptId].tsx`
- `components/ExplainWithMiga.tsx`
- `utils/quizQuestionTypes.ts`
- `utils/testSeriesTypes.ts`
- `utils/quizMistakeNotebook.ts`
- `utils/redisService.ts`
- `utils/mockService.ts`
- `app/mock/[examId].tsx`
- `package.json`

## 22. Performance and indexes

The migration adds bounded indexes for:

- user/time and user/question evidence queries;
- source attempt idempotency;
- user/concept event joins;
- due and weak concept lookup;
- recovery queues;
- question mapping/recovery supply;
- mistake history;
- metrics and action events.

Summary RPCs cap result sizes. Recovery selection operates against the verified private catalog rather than downloading pools. Test Series ingestion consumes normalized response rows. Recompute tooling batches user/concept pairs and stores resumable progress/failures.

## 23. Tests

Commands executed and results (latest rerun supersedes older counts below):

- `npm run test:learner-intelligence:phase3`: 31/31 passed, including the bounded Quiz Hub route fallback.
- Fresh PostgreSQL chain through Phase 1, Phase 2, Phase 3, and the Quiz Hub route-evidence migration: `PHASE3_SQL_TESTS_PASSED`.
- `npm run test:assessment-v2:phase1`: 19/19 passed.
- `npm run test:assessment-v2:phase2`: 23/23 passed.
- `npm run test:mock-assembly:live`: UPSC 100/100 in 1.736s, SSC 100/100 in 0.483s, and TNPSC 200/200 in 0.533s against live Redis.
- Targeted ESLint for the changed Quiz Hub, mock, Redis, admin, and test files: 0 errors; 8 existing warnings.

- `npm run build:web` → passed; Expo exported `dist` successfully.
- Full `npx tsc --noEmit --pretty false` → not green: 592 repository-wide error lines. A filtered check found 0 error lines in the Phase 3 scoped paths. The repository-wide TypeScript debt predates this layer and is not reported as passing.
- `node scripts/admin/learner-intelligence-cli.cjs validate` → passed, correctly reporting 0 concepts and 0 mappings in the editorial workspace.

Behavior covered includes taxonomy aliases, stable identity, mapping trust, idempotency, no double-counting, mastery thresholds, sparse evidence, repeat errors, delayed retention, due/at-risk behavior, explicit confidence, speed-only safety, recovery eligibility, family diversity, server-only answer keys, server scoring, delayed scheduling, post-mock gates, PYQ separation, valid/nullified PYQ behavior, bounded Miga context, cross-device RLS, recommendation acceptance/completion, and Phase 1/2 regressions.

Not executed:

- physical Android/iOS device QA;
- historical production learner-event backfill;
- production load testing;
- real production learner history recomputation.

## 24. Migration and backfill status

The migration is additive and applies cleanly after Phase 1 and Phase 2 in a fresh PostgreSQL database.

The admin CLI supports:

- workspace validation;
- dry-run/apply taxonomy sync;
- frozen-paper catalog extraction in batches;
- historical submitted-attempt event backfill with deterministic IDs and offsets;
- queued/resumable/dry-run concept-state recomputation;
- batch counters and failure logs.

All mutation commands default to dry-run and require explicit `--apply`.

Production deployment was executed on 2026-09-08 using an isolated Supabase workdir so unrelated pending repository migrations were not pushed. The exact deployed sequence was Phase 1 (`20260908000000`), Phase 2 (`20260908010000`), Phase 3 (`20260908020000`), then the Quiz Hub route-evidence migration (`20260908030000`). Live REST checks returned the expected relations. The route taxonomy seed completed idempotently with 499 nodes, 439 verified route mappings, and 437 aliases.

No historical event backfill or exact question-concept seed was executed. Attempts made before the production schema existed were not accepted by the Phase 3 RPC and cannot be reconstructed from the server ledger. New signed-in Quiz Hub attempts made after an app reload are ingested. Exact editorial concept mappings remain intentionally empty rather than being invented from weak Redis metadata.

Recommended rollout order:

1. Reload the Expo bundle and validate one new signed-in Quiz Hub topic attempt appears in Your Learning Map.
2. Seed a small editorially verified question-to-concept set for one subject.
3. Run frozen catalog dry-run and inspect counts/quality.
4. Apply validated catalog batches.
5. Backfill eligible historical server attempts in small dry-run/apply batches.
6. Queue and process recomputation with observed counters.
7. Validate Article 32 recovery end to end on a test user before expanding corpus coverage.

## 25. Remaining risks

1. Exact editorial question-to-concept mappings and validated recovery supply are not yet populated; route-level evidence is intentionally less specific.
2. Quiz answers recorded before the schema deployment are absent from the server evidence ledger unless an eligible historical server record can be backfilled.
3. Recovery requires at least three verified, distinct-family questions per concept; low-supply concepts correctly remain unavailable.
4. Legacy Quick Sprint/revision items without stable catalog identities remain outside mastery to avoid fake evidence.
5. Mastery V1 thresholds need calibration from real delayed-retention outcomes, not only unit fixtures.
6. The project still has 592 repository-wide TypeScript error lines; changed Phase 3 paths have no filtered TypeScript error lines and the Expo web build passes, but global debt remains.
7. Physical device QA is still required for the new screens.
8. Production monitoring dashboards/alerts must be configured around the new metrics view and event names.
9. Real-data scale/load tests are required before a large historical backfill.

## 26. Phase 4 readiness

The contracts required by Phase 4 now exist:

- bounded Miga learner context;
- canonical concept identity;
- weak/due/mastery summaries;
- current recovery task;
- daily next-action queue;
- verified source references;
- recommendation acceptance/completion signals;
- learning-object references that do not couple the engine to content ownership.

Phase 4 adapters can connect Miga chat, Live2D, Daily Dose, Study Lab, Home, notifications, and lessons without rebuilding learner intelligence. Broad concept-specific recovery should wait for verified question mappings, recovery catalog supply, controlled backfill, and device QA.

### End-to-end target scenario

With verified Article 32 mappings/catalog supply installed, the required scenario is supported:

1. A server-scored Test Series answer creates exactly one attempt event.
2. The event maps to Article 32 / Constitutional Remedies.
3. Previous errors contribute auditable repeat-error evidence.
4. Post-test diagnosis reports that the concept cost marks.
5. `Fix this` records recommendation acceptance and opens recovery.
6. A verified explanation/source is shown only when present.
7. The server selects different verified question families without leaking answers.
8. Immediate recovery is server-scored and schedules a delayed check.
9. Immediate success improves evidence but does not create instant mastery.
10. Delayed success raises retention evidence and mastery confidence.

## Ratings

These ratings describe the deployed engine with route-level taxonomy, before exact question-concept and recovery-catalog rollout:

- learner understanding: **7/10** — real topic-level evidence is live; exact concept coverage remains editorial work;
- mastery accuracy: **7/10** — transparent and conservative V1, awaiting real-outcome calibration;
- mistake intelligence: **7/10** — evidence/source/confidence aware, no overclaiming, limited confirmed-cause UX;
- recovery intelligence: **8/10** — verified supply, family diversity, server scoring, immediate and delayed retest;
- revision intelligence: **7/10** — coherent due/recovery queue, legacy unmapped Sprint remains outside mastery;
- assessment personalization: **8/10** — Quiz Hub, Test Series, PYQ, post-mock recovery connected;
- explainability: **9/10** — recomputable evidence and explicit diagnostic reasons;
- Miga integration readiness: **8/10** — bounded context and safe wrong-answer adapter are ready.

# Does MindGains now maintain a credible persistent learning model of each learner?

**ALMOST.** The model is deployed and new Quiz Hub attempts can now create persistent, auditable topic-level state. Full concept-level learner understanding and automatic recovery still require verified question mappings, validated recovery supply, controlled historical backfill where possible, and device QA.

# Is the system now ready for Phase 4 — Miga Intelligence Everywhere?

**ALMOST.** Phase 4 interface work can begin against the deployed contracts. Production-wide concept-specific personalization should wait for verified question mappings and recovery catalog supply, then pass Expo device QA with real learners.
