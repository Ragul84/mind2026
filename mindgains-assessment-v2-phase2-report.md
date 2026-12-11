# MindGains Assessment V2 — Phase 2 Implementation Report

Date: 8 September 2026  
Workspace: `C:\mindwhite`  
Scope: Serious Test Series + Analytics, extending the Phase 1 Assessment Foundation

## Executive summary

Phase 2 now has a complete technical spine for a legitimate test-series product:

- a real Test Series catalog rather than labels attached to random mocks;
- explicit frozen/curated and blueprint-generated paper modes;
- immutable, versioned papers and version-scoped attempts;
- private answer keys and server-authoritative scoring;
- truthful AIR and percentile only for comparable first attempts on the same frozen version;
- overall and sectional timers with server deadlines and locked-section enforcement;
- resumable attempts and answer autosave;
- subject, topic, section, timing, speed×accuracy, weak-topic, and strong-topic analytics;
- post-test review with explanations, verified textbook citation hooks, bookmarking, and Miga help;
- historical PYQ-frequency surfaces that avoid prediction claims;
- daily, weekly, and monthly Current Affairs test taxonomy;
- an editorial command-line workflow with publish validation;
- additive integration with Phase 1 question IDs, QA, exposure history, provenance, and bookmarks.

The architecture is intentionally honest. Dynamically generated practice papers do not receive a fake AIR. A frozen paper does not become mutable after learners attempt it. A client cannot submit its own score or fetch the answer key before submission. A topic is not called “strong” after one correct answer, and Phase 2 does not display a synthetic readiness percentage.

Current status:

- Core application and database implementation: complete.
- Phase 1 regression tests: passing.
- Phase 2 domain/editorial tests: passing.
- Phase 2 migration and RPC runtime tests on a fresh isolated PostgreSQL database: passing.
- Targeted lint for the new/changed assessment files: passing.
- Production Supabase migration: not applied in this work session.
- Production editorial catalog/frozen papers: not published in this work session.
- Physical Android device QA: not completed; no device/emulator was connected.
- Android native build: started because the specification required Android QA, then paused before completion at the user's request so Expo verification can happen first.

## 1. Architecture

The implemented flow is:

```text
Quiz Hub / Assessment
  ├─ Quick Practice (Phase 1 services)
  ├─ Test Series catalog
  │    └─ Ordered tests
  │         ├─ Frozen published version → ranked/comparable
  │         └─ Pre-generated blueprint variant → repeatable/unranked
  └─ PYQ intelligence

Start attempt RPC
  → select exact published version/variant
  → store version-bound attempt
  → return sanitized paper without answers/explanations
  → establish server deadline and optional section deadline

Runner
  → local interaction state
  → rapid autosave + periodic/background server checkpoint
  → server-controlled section advancement
  → submit choices and timing telemetry only

Submit RPC
  → read private immutable answer snapshot
  → validate choices
  → calculate correctness, gross marks, negative marks, and net score
  → write one normalized response row per question
  → aggregate subject/topic/section/speed analytics
  → update Phase 1 question exposure history
  → compute version-scoped AIR/percentile only when eligible

Result
  → score + truthful rank state
  → dimension analytics and actionable observations
  → drill down into matching review questions
  → explanation/provenance/bookmark/Miga follow-up
```

The normalized per-question response table is the main bridge into Phase 3. It records enough evidence to diagnose later without duplicating full question payloads per attempt.

## 2. Database migration

Migration added:

- `supabase/migrations/20260908010000_assessment_v2_phase2.sql`

It is additive to:

- `supabase/migrations/20260908000000_assessment_v2_phase1.sql`

### Tables

1. `test_series`
   - exam, target year, language, title, description, series type;
   - draft/published/archived status;
   - always/scheduled availability and date window;
   - syllabus coverage, ordering, test count, duration, free/paid-ready flag, metadata/version.

2. `test_blueprints`
   - question count, duration, marking, section layout;
   - optional subject/topic/difficulty/format quotas;
   - PYQ and current-affairs shares;
   - static/current mix;
   - source/provenance requirements, exclusions, minimum QA, duplicate-family limit;
   - optional historical PYQ weighting.

3. `tests`
   - the individually addressable ordered test inside a series;
   - all nine Phase 2 test types;
   - frozen or blueprint creation mode;
   - rules, sections, duration, marks, negative marking;
   - daily/weekly/monthly cadence for Current Affairs tests;
   - rank eligibility and first-attempt policy.

4. `test_versions`
   - immutable exact question set, marking rules, duration, blueprint snapshot, validation report, and content hash;
   - attempts always reference this exact version;
   - private question snapshot contains the answer key and is not client-readable.

5. `test_blueprint_paper_variants`
   - pre-generated, validated, content-hashed variants for blueprint practice;
   - prevents loading/shuffling a giant pool on the learner's device;
   - explicitly unranked because papers differ.

6. `test_attempts`
   - user, series, test, exact version, attempt number;
   - start/submit times, authoritative deadlines, resume state, active/locked sections;
   - aggregate scoring and analytics;
   - first-attempt rank eligibility.

7. `test_attempt_question_responses`
   - stable question ID and position;
   - selected/correct option, correctness, skipped state;
   - subject/topic/section/difficulty;
   - response time, changed-answer count, marked-for-review state;
   - marks awarded and speed×accuracy band.

8. `test_attempt_papers`
   - exact generated variant used for a blueprint attempt;
   - avoids duplicating frozen papers while preserving generated-paper reproducibility.

9. `learner_readiness_signals`
   - Phase 3 input storage only;
   - specifically documented not to power a fake Phase 2 readiness percentage.

### Indexes and integrity

- catalog indexes for exam/language/status/order;
- unique series slug per test;
- unique version and content hash per test;
- exactly one published version per test;
- one live in-progress attempt per user/test/version;
- indexed rank order on test/version/score/duration/submission/id;
- indexed user test history and series progress;
- indexed topic/subject response analysis;
- unique attempt/question and attempt/position;
- rank-eligible tests are constrained to frozen mode and first-attempt policy;
- Current Affairs tests require a cadence;
- published or attempted versions/variants cannot be mutated or deleted.

### RLS and privilege model

- only currently available published series/tests are catalog-readable;
- learners can read only their own attempts;
- normalized question responses are readable only by the owner after submission;
- private answer-key tables, blueprint variants, and attempt paper snapshots have client access revoked;
- all state-changing learner operations occur through authenticated security-definer RPCs;
- service-role access remains available for controlled editorial sync.

### RPCs/functions

- `private_sanitized_test_paper`
- `private_attempt_rank`
- `get_test_series_attempt_result`
- `start_test_series_attempt`
- `save_test_series_progress`
- `get_test_series_attempt`
- `submit_test_series_attempt`
- `advance_test_series_section`
- `get_test_series_attempt_review`
- `get_test_series_progress`
- `protect_published_test_content`

## 3. Files changed

### Database

- `supabase/migrations/20260908010000_assessment_v2_phase2.sql`

### Domain and application services

- `utils/testSeriesTypes.ts`
- `utils/testBlueprintEngine.ts`
- `utils/testPublishValidation.ts`
- `utils/testAnalyticsService.ts`
- `utils/testSeriesService.ts`
- `utils/testAttemptService.ts`
- `utils/topicStrengthService.ts`
- `utils/pyqInsightsService.ts`
- `utils/mockResumeStore.ts`

### Product UI

- `app/quiz-hub/index.tsx`
- `app/test-series/index.tsx`
- `app/test-series/[seriesId].tsx`
- `app/test-series/test/[testId].tsx`
- `app/test-series/runner/[testId].tsx`
- `app/test-series/result/[attemptId].tsx`
- `app/test-series/review/[attemptId].tsx`
- `app/pyq/index.tsx`
- `app/mock/[examId].tsx`

### Editorial tooling

- `scripts/admin/test-series-cli.cjs`
- `scripts/lib/test-blueprint-engine.cjs`
- `scripts/lib/test-analytics.cjs`

### Tests and project scripts

- `scripts/tests/assessment-v2-phase2.test.cjs`
- `scripts/tests/assessment-v2-sql-bootstrap.sql`
- `scripts/tests/assessment-v2-phase2-sql.test.sql`
- `package.json`

## 4. Test Series model

A series is a first-class catalog object with its own exam, year, language, availability, syllabus coverage, publication state, order, aggregate duration, and access flag. Tests are ordered child records with stable IDs and slugs. This supports products such as:

- UPSC Prelims 2027 Complete Series;
- TNPSC Group I Polity Sectionals;
- SSC CGL Tier I Full Mocks;
- NEET Biology Chapter Tests;
- monthly Current Affairs assessments;
- a Revision Test sequence.

No ranked series is represented as a name placed on top of a random Redis sample.

## 5. Test Blueprint model

The same reusable engine exists in TypeScript for app/domain use and CommonJS for the editorial CLI. A blueprint can enforce only the distributions editors actually configure. The engine does not invent a “UPSC standard” distribution.

Supported constraints include:

- exact paper size;
- subject, topic, difficulty, and question-format quotas;
- PYQ-inspired share;
- current-affairs and static/current share;
- section counts and durations;
- minimum QA status;
- required explanations/provenance and source allowlists;
- question, family, and source exclusions;
- duplicate-family ceilings;
- optional historical PYQ soft weighting.

If the eligible pool cannot satisfy a constraint, the engine returns a shortfall/violation. It does not silently pad the paper with invalid material.

## 6. Frozen versus generated papers

### Frozen/curated

- exact stable question IDs and payload snapshot;
- content hash and immutable version;
- same paper for every learner;
- eligible for AIR/percentile when published as ranked;
- correct basis for paid test-series comparability.

### Blueprint-generated

- editorially pre-generated and validated variants;
- exact chosen variant is recorded for resume/review;
- rotates variants across attempts without downloading giant pools;
- intentionally unranked because learners may receive different papers.

This removes the most dangerous ambiguity in the former mock implementation.

## 7. Test versioning

Published tests point to a specific `published_version`. Attempts store both the version ID and version number. Questions, rules, timing, blueprint snapshot, QA report, and content hash live on the version. Database triggers prevent question/rule mutation after publication or first use. Editorial corrections require a new version rather than silently rewriting learner history.

## 8. Mock and runner changes

The serious runner supports:

- server-clock offset and server deadline;
- optional per-section deadline;
- answered, unanswered, marked, and answered+marked palette states;
- previous/next navigation;
- clear response;
- section locking and controlled advancement;
- submit confirmation and automatic submission;
- rapid answer autosave plus periodic/background checkpointing;
- server resume of exact answers/current position/marks/locked sections;
- app background and interruption recovery.

The older dynamic practice mock was preserved and given device-local recovery of its exact paper and interaction state. Its false AIR display was removed. It now explicitly says that AIR is available only on frozen Test Series papers.

## 9. Ranking and percentile

Rank comparison is limited to:

```text
same test_id + same version + rank-counting first attempt
```

Ordering is deterministic:

1. higher net score;
2. lower duration;
3. earlier submission;
4. stable attempt UUID.

Percentile and participant count come from actual completed comparable attempts. Retakes are saved for improvement but excluded from AIR. Generated variants are never ranked. The index supports ordered rank lookup without treating unrelated papers as peers.

## 10. Analytics

Each submitted attempt provides:

- attempted, correct, incorrect, skipped;
- gross, negative, and net marks;
- percentage and accuracy;
- subject, topic, and section aggregates;
- average response time by dimension;
- fast+correct, slow+correct, fast+wrong, slow+wrong counts;
- short actionable observations;
- drill-down from a subject/topic/section result row to only those questions.

Timing bands use each subject's median response time for that attempt rather than one universal hardcoded threshold.

### Weak Topic Score

For topics with enough evidence, Phase 2 uses:

```text
base = 0.45 × (1 - recent accuracy)
     + 0.30 × repeat-error ratio
     + 0.15 × difficulty signal
     + 0.10 × recency signal

confidence multiplier = 0.65 + 0.35 × min(1, evidence_count / 12)
weak score = base × confidence multiplier
```

Fewer than five attempts is treated as insufficient evidence rather than a confident weakness.

### Strong topics

A topic requires at least eight attempts, at least 80% accuracy, and a low repeat-error rate before it can be called strong. One lucky answer cannot create a strength label.

## 11. Result UX

The result surface now shows:

- net score and maximum marks;
- accuracy, time, and attempted count;
- correct/incorrect/skipped/negative marks;
- AIR, percentile, and participants only when valid;
- a truthful retake message where AIR is unavailable;
- subject/topic/section tabs;
- net marks, accuracy, counts, and time/question per dimension;
- drill-down chevrons into filtered review;
- speed×accuracy matrix;
- actionable “costliest area” or “accurate but slow” observations;
- links to review and attempt history.

## 12. Question review

After submission, learners can filter by:

- all;
- correct;
- incorrect;
- skipped;
- marked for review.

Each card shows the original question number, learner choice, correct choice, time, changes, marks, explanation, exam trap where available, and a verified textbook citation line only when provenance passes the existing gate. Learners can bookmark using the Phase 1 bookmark service and ask Miga to explain a wrong answer.

## 13. PYQ intelligence

The existing SQL heatmap is productized through `pyqInsightsService` and the PYQ/Quiz Hub interfaces. It displays:

- high/medium/low historical frequency;
- actual count across the available corpus;
- years represented;
- PYQ-heavy practice entry points.

Copy says “frequently tested historically,” not “this will come in the exam.” Blueprint editors may use historical weighting as a suggestion, but the system does not automatically declare an official mock from frequency alone.

## 14. Current Affairs integration

Current Affairs is a native test type, not a duplicate Daily Mission implementation. It supports daily, weekly, and monthly cadence; blueprint current-affairs/static shares; current-affairs pool metadata; ordered series placement; and visible cadence labels on series cards and test instructions.

Actual availability still depends on editors supplying and validating the corresponding current-affairs questions.

## 15. Editorial workflow

The internal CLI supports:

```text
create-series
create-blueprint
create-test
attach-blueprint
freeze
generate-variants
validate
preview
publish
unpublish
sync
list
```

Important properties:

- cryptographic UUIDs;
- SHA-256 content hashes;
- atomic local workspace writes;
- sanitized preview output;
- explicit service-role requirement for remote sync;
- publish always revalidates and fails closed;
- no production sync was run during implementation.

## 16. Publishing QA

Publication validation rejects:

- wrong question count;
- duplicate or missing stable IDs;
- invalid answer indexes;
- quarantined/below-threshold questions;
- missing required explanations or provenance;
- disallowed source types;
- blueprint distribution mismatch;
- section count/timer mismatch;
- invalid marks/duration;
- excessive duplicate-family concentration;
- blueprint tests without validated unique variants.

## 17. Performance and scalability

- frozen papers load only their exact version;
- generated practice uses prevalidated variants rather than client-side giant-pool downloads;
- normalized response rows avoid repeating the question payload;
- review is virtualized and lazy-rendered in React Native;
- rank access has a partial composite index matching the ordering policy;
- attempt history, series progress, and dimension queries have dedicated indexes;
- autosave is bounded and payload size/response telemetry are validated server-side;
- one-live-attempt uniqueness and idempotent start prevent duplicate sessions;
- repeated submit returns the already-computed result rather than double-counting.

## 18. Tests and verification

### Phase 2 domain/editorial tests

Command:

```text
npm.cmd run test:assessment-v2:phase2
```

Result: **23/23 scenarios passed**.

Covered:

- quota conversion;
- valid and invalid publishing;
- duplicate IDs;
- answer validity and quarantine;
- explanations and provenance;
- section counts/timers;
- duplicate families;
- blueprint requirements;
- exact configured distributions;
- PYQ/current-affairs shares;
- exclusions and pool shortfall;
- no invented distribution;
- all four speed×accuracy cells;
- weak/strong topic evidence thresholds;
- deterministic ranking ties;
- timing median;
- static SQL answer privacy/server scoring assertions;
- exact version/first-attempt AIR;
- resumable single attempt/deadlines;
- generated variant separation;
- CLI cryptographic IDs and frozen hashes.

### Phase 1 regression tests

Command:

```text
npm.cmd run test:assessment-v2:phase1
```

Result: **19/19 tests passed** across question sampling, stable identity, content QA, and sectional timing helpers.

### Fresh PostgreSQL runtime test

The Phase 1 prerequisite migration and final Phase 2 migration were applied to a fresh disposable PostgreSQL 16 database. Then `scripts/tests/assessment-v2-phase2-sql.test.sql` was executed.

Result: **PASS**.

Runtime assertions covered:

- authenticated users cannot directly read private test versions;
- no answer key leaks in the start/resume paper;
- review is blocked until submission;
- starting twice resumes the same live attempt;
- server negative marking and counts;
- normalized dimension analytics;
- post-submit review;
- repeated submit idempotency;
- retake exclusion from AIR;
- same-version participant count/rank;
- expired attempts reject late answer changes and auto-submit;
- future-section answers are ignored;
- locked-section answers cannot be mutated;
- active-section answers save and score;
- published/attempted version content is immutable.

### Lint and type validation

Targeted ESLint over the Phase 2 screens/services and the changed mock/PYQ/Quiz Hub files completed with exit code 0.

A TypeScript diagnostic filtered to the changed Phase 2 files reported no Phase 2 errors. The wider repository still contains unrelated pre-existing errors in other Quiz Hub room files (`create.tsx`, `dashboard.tsx`, and `join.tsx`), so this report does not claim a clean repository-wide TypeScript build.

### Android/device QA

- ADB was located, but no device or emulator was connected.
- Native `assembleDebug` was started with Android Studio's bundled JDK.
- Gradle configuration, Expo modules, resources, manifests, and a substantial portion of native compilation ran; dependency deprecation warnings appeared.
- The build was paused before completion when the user asked to review this report and use Expo first.
- Therefore **no final Android build pass and no physical-device UX pass are claimed**.

## 19. Practical learner and teacher/editor use cases

### UPSC aspirant: comparable ranked full mock

The learner opens a 2027 series, reads rules, starts the same frozen Test 04 as every peer, resumes after an interruption, submits, receives version-scoped AIR/percentile, sees Economy was the main mark loss, and taps Economy to review only those questions with explanations and verified source hooks.

### TNPSC learner: syllabus-grounded sectional test

An editor publishes a frozen Polity sectional with Samacheer provenance requirements. The learner sees subject/topic analytics and can bookmark weak questions. The underlying Phase 1 exposure history feeds repeated errors into the weak-topic score without calling it full mastery.

### SSC aspirant: sectional timing fidelity

The learner takes a paper with independently timed sections. Once a section advances, previous answers are locked at the server. Reopening or altering the client cannot move backward or rewrite the completed section.

### NEET/JEE learner: blueprint practice

Editors define explicit chapter, difficulty, and format quotas. The system creates several unique, validated variants. Learners receive repeatable practice without a misleading shared AIR.

### Current Affairs learner

Daily, weekly, and monthly tests can live inside a serious series. The blueprint controls the static/current share, and the UI labels cadence clearly. Supply remains editorially controlled.

### Retake and improvement

Attempt 1 remains the AIR attempt. Attempt 2 and later remain visible as improvement history and score trend without corrupting the leaderboard.

### Editorial team

Editors create a series, define a blueprint, attach a test, freeze question IDs or generate variants, validate, preview a sanitized paper, publish a version, and explicitly sync. Invalid QA/provenance/coverage prevents publication.

### Future Phase 3 Miga Recovery

The response table can answer: which concept was repeatedly wrong, whether the learner was fast-and-wrong or slow-and-wrong, how recently the failure occurred, whether remediation improved the retest, and which verified source supports the recovery lesson.

## 20. Competitive position

Major Indian platforms already set a strong baseline. Testbook advertises saved questions/tests, in-depth strength/weakness analysis, AIR, and topper comparison. PW advertises exam-pattern sectional/full tests, detailed solutions, performance analytics, state/AIR, bilingual access, and cross-platform delivery. Adda247 advertises overall/sectional analysis, rank/topper comparison, and time/accuracy metrics. Unacademy has marketed scheduled curated papers, live ranking, solutions, and detailed analysis.

MindGains Phase 2 now reaches the architectural baseline for serious objective test delivery, but it does not yet match their catalog scale, participant scale, bilingual editorial coverage, mentoring operations, live-test calendars, or years of device QA.

### Where MindGains is meaningfully different

1. **Assessment evidence joins the learning brain.** Review can preserve textbook provenance, Phase 1 exposure history, bookmarks, mistake intelligence, and Miga explanation instead of ending at a score dashboard.

2. **Frozen and generated papers are truthfully separated.** The platform cannot issue AIR for learners who took different generated papers.

3. **Version integrity is enforced in the database.** A published/attempted paper cannot be silently rewritten; analytics remain historically comparable.

4. **The client is not trusted to grade itself.** Score, negative marking, analytics, rank, section locking, and expiry behavior are computed server-side from a private answer snapshot.

5. **Source-aware review is native.** A verified NCERT/Samacheer citation can accompany a question explanation through the existing provenance gate; an unverified citation is not dressed up as evidence.

6. **Weakness is evidence-weighted, not decorative AI copy.** Minimum evidence and a documented formula prevent one-answer overconfidence.

7. **The architecture is Phase 3-ready.** Each question becomes a diagnostic event that can later drive teach → retest → remember, without rebuilding attempts again.

### Where MindGains is not yet ahead

- curated paid-grade question supply and editorial review volume;
- large real participant cohorts for meaningful AIR;
- final production migration and operational monitoring;
- full device matrix and poor-network field testing;
- Hindi/Tamil and other language paper parity across the catalog;
- live-window test operations and delayed-result policies;
- educator/admin graphical CMS;
- mentor evaluation and subjective/Mains answer workflows;
- Phase 3 mastery and remediation intelligence.

Reference product claims used for this comparison:

- Testbook: https://testbook.com/online-test-series
- Testbook live tests: https://testbook.com/free-live-tests-and-quizzes
- PW test series: https://www.pw.live/test-series
- PW UPSC test series: https://www.pw.live/upsc/test-series
- Adda247 example: https://www.adda247.com/product-testseries/98971/neet-nbts-3-0-online-test-series
- Unacademy example: https://unacademy.com/test-series/all-india-rank-predictor-test-series-for-jee-main-2024/HDIM2IAR

## Remaining gaps before production rollout

1. Apply Phase 1 and Phase 2 migrations to the intended Supabase environment through a reviewed migration rollout. The repository has other pending migrations, so a blind bulk push was deliberately not run.
2. Create and publish real editorial series, blueprints, frozen papers, and validated variants. Code cannot substitute for question quality or coverage.
3. Test the deployed RPCs with a real authenticated test user and production-like RLS roles.
4. Complete Expo/device QA on small-screen Android for UPSC, TNPSC, and SSC:
   - catalog;
   - instructions;
   - small sectional;
   - full mock;
   - background/resume;
   - timer/auto-submit;
   - result and drill-down review;
   - retake and series progress.
5. Complete a clean Android build and release build after Expo UX approval.
6. Fix or formally baseline unrelated repository-wide TypeScript errors so CI can become a reliable global gate.
7. Add production observability for RPC latency/errors, abandoned attempts, autosave failures, submission failures, rank query latency, and paper-validation failures.
8. Load-test popular ranked tests and define result-freeze/live-window operations before charging for high-stakes series.
9. Establish editorial governance: author → reviewer → QA approver → publisher, paper correction/version policy, and content incident handling.

## Is MindGains now capable of offering a legitimate paid-grade test-series experience?

# ALMOST

The implemented software architecture is capable of paid-grade test delivery and is substantially more trustworthy than the previous dynamic mock path. However, a paid product is not just schema and screens. Production migrations, real curated papers, representative cohorts, observability, and hands-on device/network QA are still required. Calling it fully ready before those steps would violate the brief's “do not fake features” rule.

## Capability ratings

- Quiz practice: **8.5/10**
- Mock fidelity: **8.0/10**
- Test Series: **8.0/10**
- Question quality infrastructure: **9.0/10**
- Analytics: **8.0/10**
- PYQ intelligence: **7.5/10**
- Personalization: **5.5/10**
- Revision intelligence: **5.5/10**

The lower personalization/revision ratings are intentional: Phase 2 prepares trustworthy signals but does not pretend the Phase 3 mastery/recovery system already exists.

## Exactly what remains before Phase 3 — MindGains Intelligence Layer

Before building **ASSESS → DIAGNOSE → TEACH → RETEST → REMEMBER → MASTER**:

1. deploy and field-validate Phase 2 attempts and normalized response telemetry;
2. ensure stable subject/topic/concept taxonomy across UPSC, TNPSC, SSC, NEET, JEE, and school content;
3. verify enough questions carry trusted difficulty, family, explanation, and provenance metadata;
4. establish minimum-evidence and decay rules for learner state transitions;
5. define misconception labels and recovery content contracts without letting a model invent student history;
6. connect response evidence to mistake notebook and spaced revision without double-counting exposures;
7. define remediation success: lesson consumed, retest passed, delayed retention check passed;
8. add experiment/monitoring hooks so recommendations can be measured against learning outcomes;
9. keep readiness hidden until validation demonstrates that its inputs predict real subsequent performance;
10. then implement the Phase 3 state machine and Miga Recovery on top of these versioned attempts—not beside them.



## Ops follow-up (Sep 12, 2026)

- **Migration:** Phase 1+2 assessment tables/RPCs already on live Supabase; no DDL apply this session (no DATABASE_URL; not needed).
- **DEMO seed:** Redis pools -> CLI freeze/validate/publish/sync. Live now: **6 published series / 8 published tests / 8 published versions** (editorial DEMO, not paid catalog).
- **Validation:** publish gate ok / fidelity 100; stable IDs when missing; no invented answers; no fake AIR.
- **Gap:** device QA + replace DEMO with real editorial full mocks; optional dedupe of duplicate UPSC DEMO series title; bookmark/exposure services must not assume an id column.
- Full detail: C:\Users\ragul\agent-tools\mindwhite-audit\phase2-ops-report.md


## Real COMPLETE series (Sep 12, 2026)

# Real Test Series seed — 12 Sep 2026

## Published (anon-visible)
- UPSC PRELIMS 2027 — COMPLETE TEST SERIES (4 tests): Foundation 50Q, Polity Sectional 50Q, CA Monthly 30Q, GS Full Mock 100Q
- SSC CGL TIER-1 — COMPLETE TEST SERIES (2 tests): Mini Mixed 40Q, Full Mock 100Q
- TNPSC GROUP 4 — COMPLETE TEST SERIES (3 tests): GS Sectional 75Q, Aptitude 25Q, Full Mock 200Q

All frozen, fidelity 100, rank_eligible, first-attempt AIR policy.

## DEMO
6 DEMO series archived (no longer published).

## Still not equal to leading platforms
Editorial calendar depth, multi-year paper volume, large peer AIR cohorts, and device QA remain.

## How to open
Home / Quiz Hub ? Test Series ? exam tab ? series card.

Full IDs + validateForPublish metrics: C:\Users\ragul\agent-tools\mindwhite-audit\real-test-series-seed.md
Anon REST (12 Sep 2026 ~13:26 IST): 3 published COMPLETE series, 9 published tests, 0 DEMO titles visible. TNPSC 200Q full mock validated (no sectional fallback).

