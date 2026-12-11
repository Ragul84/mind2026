# MindGains Assessment V2 — Phase 2 Plan

**Date:** 2026-09-08 (Asia/Calcutta)  
**Repo:** `C:\mindwhite`  
**Constraint:** NEVER use git. Preserve Phase 1. No fake ranks/analytics.

---

## 1. Goals

Build a **legitimate Test Series product + analytics layer** on top of Phase 1:

- Curated Test Series domain (not string-on-mock)
- Blueprint engine (editorial config, not hardcoded invented UPSC %)
- Frozen vs blueprint-generated papers (strictly separate)
- Test versioning; attempts pin `test_id + version`
- AIR/percentile only for same frozen `test_id + version`
- Serious result / review / attempt history / lean trends
- Weak/strong topic scores from real exposures (documented formulas)
- Productize existing PYQ SQL views into Hub insights
- CA tests inside series infra (not Daily Mission duplicate)
- Editorial CLI for create/freeze/validate/publish
- Upgrade MockRunner (resume, server-ish deadlines) — do not rewrite

**Out of scope (Phase 3):** Miga Recovery, mastery SM, IRT, adaptive difficulty, fake readiness %, AI misconception plans.

---

## 2. Compatibility / preserve

Do **not** rebuild: stable IDs, exposure, bookmarks, QA gate, question serving, mock scoring engine, PYQ service, textbook provenance, mistake notebook, `services/weakAreasService.ts`, secure rewards.

**Extend:** `mockConfig` / `mockService` / `MockRunner`, Phase 1 exposure for topic strength, `pyq_*` views for insights.

Existing `mock_attempts` + `submit_mock_attempt` ranks by **exam best-score** — keep for ad-hoc mocks. Series AIR uses **new** tables/RPC keyed by `test_id + version`.

---

## 3. Schema (migration `20260908010000_assessment_v2_phase2.sql`)

### 3.1 `test_series`
- id uuid PK
- exam text not null
- target_year int
- title text not null
- description text
- series_type text (complete|foundation|sectional|ca|mixed)
- language text default 'en'
- status text (draft|published|archived) default 'draft'
- availability text (always|scheduled) default 'always'
- starts_at / ends_at timestamptz null
- sort_order int default 0
- syllabus_coverage jsonb default '[]'
- test_count int default 0
- total_duration_min int default 0
- is_free boolean default true
- metadata jsonb default '{}'
- version int default 1
- created_at / updated_at

### 3.2 `test_blueprints`
- id uuid PK
- slug text unique
- exam text
- title text
- question_count int
- duration_min int
- marks_per_question numeric
- negative_mark numeric
- sectional_timing boolean default false
- sections jsonb  -- [{id,name,count,pools?,durationMin?,subject?}]
- subject_distribution jsonb  -- {polity:15,...} editorial
- topic_distribution jsonb
- difficulty_distribution jsonb  -- {easy:0.2,medium:0.55,hard:0.25}
- format_distribution jsonb
- pyq_inspired_share numeric  -- 0..1 suggestion weight
- current_affairs_share numeric
- static_vs_current jsonb
- provenance_requirements jsonb
- exclusion_rules jsonb
- min_qa_status text default 'legacy_unverified'
- duplicate_family_limit int default 2
- historical_weighting boolean default false  -- PYQ-derived *suggestions* only
- metadata jsonb
- created_at / updated_at

### 3.3 `tests`
- id uuid PK
- series_id uuid FK → test_series
- slug text
- title text not null
- description text
- test_type text not null
  -- topic|chapter|subject|sectional|mini_mock|full_mock|pyq_paper|current_affairs|revision
- language text
- sort_order int
- status text (draft|published|archived)
- creation_mode text (frozen|blueprint) not null
- blueprint_id uuid null FK
- mock_config_exam_id text null  -- reuse MOCK_CONFIGS pattern when applicable
- question_count int
- duration_min int
- max_marks numeric
- marks_per_question numeric
- negative_mark numeric
- sectional_timing boolean
- sections_layout jsonb
- ca_cadence text null  -- daily|weekly|monthly for CA tests
- rank_eligible boolean default false  -- only frozen published
- rank_policy text default 'first_attempt'  -- first_attempt | best_attempt
- metadata jsonb
- unique(series_id, slug)

### 3.4 `test_versions`
- id uuid PK
- test_id uuid FK
- version int not null
- published_at timestamptz null
- status text (draft|published|superseded)
- question_ids text[] not null  -- Phase 1 stable IDs
- question_snapshot jsonb not null  -- frozen payloads for exact paper (required: Redis has no getByIds)
- marking_rules jsonb not null
- duration_min int
- blueprint_snapshot jsonb
- validation_report jsonb
- unique(test_id, version)

### 3.5 `test_attempts`
- id uuid PK
- user_id uuid FK auth.users
- series_id uuid
- test_id uuid
- test_version_id uuid
- version int
- attempt_number int
- started_at timestamptz
- submitted_at timestamptz null
- duration_sec int
- status text (in_progress|submitted|auto_submitted|abandoned)
- server_deadline_at timestamptz  -- authoritative timer anchor
- answers jsonb  -- {qid: {selected, marked, response_ms, changed_count}}
- correctness jsonb  -- compact per-qid
- gross_marks / negative_marks / net_score / max_marks numeric
- section_scores / subject_scores / topic_scores jsonb
- attempted / correct / wrong / skipped int
- accuracy / percentage numeric
- is_rank_counting boolean  -- true if this attempt counts for AIR per policy
- created_at / updated_at
- indexes: (user_id, test_id), (test_id, version, net_score desc) where is_rank_counting

### 3.6 RPC `submit_test_series_attempt`
SECURITY DEFINER; inserts/finalizes attempt; computes AIR + percentile over **same test_id+version** among `is_rank_counting` rows; ties: higher net_score, then lower duration_sec, then earlier submitted_at.

**Rank policy:** `first_attempt` (default for serious ranked tests) — only attempt_number=1 sets `is_rank_counting=true`. Documented in CLI + report.

### 3.7 Soft readiness prep (no UI score)
- `learner_readiness_signals` stub table OR documented columns on attempts for Phase 3 — **do not expose % ready**.

---

## 4. Code modules

| File | Role |
|------|------|
| `utils/testSeriesTypes.ts` | shared types / taxonomy |
| `utils/testBlueprintEngine.ts` | assemble from blueprint constraints |
| `utils/testSeriesService.ts` | CRUD read published series/tests |
| `utils/testVersionService.ts` | freeze / load version snapshot |
| `utils/testAttemptService.ts` | start/resume/submit/history |
| `utils/testRankService.ts` | RPC wrapper AIR/percentile |
| `utils/testAnalyticsService.ts` | section/subject/topic/speed×accuracy/trends |
| `utils/topicStrengthService.ts` | weak/strong from exposures (+ thresholds) |
| `utils/pyqInsightsService.ts` | wrap `pyq_topic_frequency` / `get_topic_heatmap` |
| `utils/testPublishValidation.ts` | loud publish gate |
| `utils/mockResumeStore.ts` | AsyncStorage resume for MockRunner / series runner |
| extend `utils/mockService.ts` | `assembleFromSnapshot`, `assembleFromBlueprint` |
| extend `app/mock/[examId].tsx` | resume + deadline; keep ad-hoc mocks |
| `app/test-series/*` | list, series detail, instructions, runner, results, review |
| `scripts/admin/test-series-cli.cjs` | create/freeze/validate/publish/unpublish/version |
| `config/test-blueprints/*.json` | editorial examples (labeled EXAMPLE, not official) |
| `scripts/tests/assessment-v2-phase2*.cjs` | unit tests |
| migration SQL | as above |

---

## 5. Frozen vs generated

- **Frozen:** `creation_mode=frozen`; publish requires `test_versions` with exact `question_ids` + `question_snapshot`; every learner sees same paper; `rank_eligible=true` allowed.
- **Blueprint-generated:** assemble at start via blueprint engine; **no AIR**; store generated snapshot on the attempt only (not shared rank pool).
- Never mix.

---

## 6. UX navigation

Assessment entry (home / quiz-hub):

- Practice (existing hub)
- Test Series (new)
- PYQs (existing)

Series screen: title, progress, completed, upcoming, avg score, best percentile **if data exists**.

Test card: type, Q count, duration, marks, status.

Instructions → START TEST.

Results: SCORE / NET / ACCURACY / AIR / PERCENTILE / TIME + analysis tabs.

Review filters: All / Correct / Incorrect / Skipped / Marked + bookmark via Phase 1.

---

## 7. Analytics formulas (document in code)

**Weak Topic Score** (0–100, higher = weaker):  
`0.35*(1-recent_acc) + 0.25*repeat_error_rate + 0.15*min(1,n/20) + 0.15*avg_diff + 0.10*recency_weight`  
Require `n >= 5` attempts in topic window else `insufficient_evidence`.

**Strong:** recent_acc ≥ 0.8, n ≥ 8, repeat_error_rate ≤ 0.15, else not labeled Strong.

**Speed bands:** relative to subject median response_ms on that test version (or configurable expected_ms in blueprint); not universal hardcoded seconds.

**PYQ wording:** "Frequently tested historically" / High|Medium|Low frequency from heat_score terciles — never predictive claims.

---

## 8. Editorial CLI

`node scripts/admin/test-series-cli.cjs <cmd>`

cmds: `create-series`, `create-test`, `attach-blueprint`, `freeze`, `validate`, `preview`, `publish`, `unpublish`, `version`, `seed-demo`

Publish fails loud if validation fails.

---

## 9. Implementation order

1. Migration + types + publish validation + blueprint engine (pure)
2. Services (series/version/attempt/rank/analytics/pyq/strength)
3. CLI + seed demo series (UPSC/TNPSC/SSC sectional + mini) using live pools at freeze time
4. UX screens + MockRunner resume
5. Hub PYQ frequency badges
6. Tests + Phase 2 report

---

## 10. Risks

- Phase 1 SQL may be unapplied → soft-fail exposures/bookmarks; series tables independent but strength analytics thinner
- Snapshot size: keep compact fields only
- Do not invent AIR when participants < 1 (show "—" / "Unranked until others attempt")
- Device QA required before claiming UX success

---

## 11. Success criteria

- Series create → freeze → publish → attempt → resume → submit → AIR among same version → result analytics → review bookmark
- Blueprint practice path works without rank
- Phase 1 tests still pass
- Report answers paid-grade YES/ALMOST/NO honestly
