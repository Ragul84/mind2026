# MindGains Assessment V2 — Phase 1 Implementation Plan

## Scope
Foundation only (1A–1O). No mastery engine / test series catalog / IRT.

## Files to change (surgical)
- utils/redisService.ts — getQuestions capped random LINDEX sampling (preserve LIST keys)
- utils/quizQuestionTypes.ts — stable question_id helpers + rich explanation fields
- utils/questionIdentity.ts — NEW deterministic ID
- utils/questionSampling.ts — NEW sampleIndices / oversample helpers
- utils/contentQaGate.ts — NEW schema/dupe/status gate for ingest + serve trust
- scripts/lib/safe-quiz-rpush.cjs — call QA gate before RPUSH
- app/quiz-hub/index.tsx + NEW app/quiz-hub/configure.tsx — practice config sheet
- app/quiz/reader.tsx — honor config modes, bookmarks, exposure writes, textbook cite, server XP path
- utils/quizBookmarksService.ts — NEW Supabase bookmarks
- utils/questionExposureService.ts — NEW exposure tracking
- supabase/migrations/*_assessment_v2_phase1.sql — NEW tables/RPCs
- supabase/functions/secure-rewards — server-authoritative quiz XP
- app/mock/[examId].tsx — sectional timing when config.sectionalTiming
- utils/mockService.ts — only if needed for section boundaries (prefer UI)
- components/quiz/QuestionRenderer.tsx / reader explanation — rich explanation + verified textbook hook
- utils/mathAndCitationFormatter.ts — wire only when verified provenance
- tests under __tests__ or similar

## DB / schema (additive)
- question_bookmarks (user_id, question_id, exam, subject, topic, created_at) unique(user,question)
- question_exposures (user_id, question_id, ... counters, last_result, times) unique(user,question)
- quiz_attempt_events (append-only analytics foundation) optional if exposures cover enough
- content_status on ingest metadata; quarantine Redis key quiz:quarantine:{key} already exists — use it
- RPC: award_quiz_xp(server validates claim) OR harden secure-rewards

## Redis
- KEEP quiz:subject:* LIST banks
- NEW optional quiz:meta:{key} hash later; Phase1 sampling = LLEN + random LINDEX pipeline (no full download)
- quarantine lists for rejected/untrusted
- NO mass rewrite of 155k without dry-run approval

## Backward compatibility
- getQuestions(redisKey, count, difficulty?, sourceType?) signature preserved; add optional opts object overload
- Questions without id get deterministic id at normalize time (non-mutating Redis until backfill)
- Legacy explanations still render

## Migration
- Identity: compute-on-read first; optional resumable backfill script dry-run only unless approved
- Exposures/bookmarks: empty tables, fill going forward
- QA: new writes gated; legacy served but marked trust=legacy_unverified

## Test strategy
- Unit: sampling count/dupes/filters; identity stability; QA rejects; bookmarks CRUD; exposure unseen/incorrect
- Mock sectional timer unit/integration
- Rewards forged/replay
- Manual: Hub configure → start; Quick Sprint; one mock; bank mock if sectionalTiming true
