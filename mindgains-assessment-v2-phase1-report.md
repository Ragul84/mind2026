# MindGains Assessment V2 — Phase 1 Report

**Date:** 2026-09-08 (Asia/Calcutta)  
**Machine:** raavan (`a609d8b7-6510-4cb7-b6a0-3e19ae69cbaa`)  
**Repo:** `C:\mindwhite`  
**Constraint:** no git; no mass Redis rewrite

---

## 1. Executive summary

Phase 1 remaining work (1E–1M) is implemented in code:

- Quiz Hub now routes topic taps to a **configure** screen before the reader.
- Bookmarks + exposure services talk to Supabase tables from the Phase 1 migration (soft-fail if not applied).
- Reader records exposures, supports selection modes, bookmark toggle, Normal vs Timed, richer explanations, gated textbook citations.
- Mock runner enforces **sectional timing** when `config.sectionalTiming === true` (IBPS/bank); other mocks unchanged.
- `secure-rewards` **ignores client amount** for `quiz_completion` and recomputes `score * 10` with caps + claimKey dedupe; mocks rejected.
- Unit tests for sampling/identity/QA (existing) + new sectional timing tests; report written here and copied to `agent-tools/mindwhite-audit/`.

**Not done / pending ops:** applying the SQL migration on the live Supabase project; deploying the updated edge function; full manual QA on device.

---

## 2. Scope covered this wave

| ID | Item | Status |
|----|------|--------|
| 1A–1D | Sampling / identity / QA gate / Redis opts | Already done (not redone) |
| 1E | Quiz Hub configure sheet | **Done in code** |
| 1F–1H | Bookmarks + exposure + unseen/incorrect | **Done in code** (soft-fail) |
| 1I | Mock sectional timing | **Done in code** |
| 1J | XP security | **Done in code** (edge fn) |
| 1K–1L | Rich explanation + textbook cite gate | **Done in code** |
| 1M | Analytics foundation via exposures | **Done in schema+writer** |
| Tests | assessment-v2 + sectional | **Done / run** |
| Report | this file | **Done** |

---

## 3. Already-complete baseline (not reverted)

- `utils/questionSampling.ts`, `questionIdentity.ts`, `contentQaGate.ts`
- Stubs → now fleshed: `quizBookmarksService.ts`, `questionExposureService.ts`
- `scripts/lib/content-qa-gate.cjs`, `safe-quiz-rpush.cjs` (+ `.bak-pre-phase1`)
- `supabase/migrations/20260908000000_assessment_v2_phase1.sql`
- `redisService.getQuestions` capped LINDEX sampling + `excludeIds`
- `normaliseQuestion`: `canonicalQuestionId` + `trust_status` default `legacy_unverified`

---

## 4. 1E — Quiz Hub configure flow

**Files:**

- `app/quiz-hub/configure.tsx` (**new**)
- `app/quiz-hub/index.tsx` — `handleSelectTopic` → `/quiz-hub/configure` (not reader)

**UI:** count chips 5/10/15/25/50 (filtered by `getQuestionCount` supply), Timed vs Normal, selection All/Unseen/Incorrect/Bookmarked (disabled + helper text when tables/auth/data missing), difficulty Mixed/Easy/Medium/Hard only when probe finds enough metadata.

**Params to reader:** `count`, `timed=1|0`, `selectionMode`, `difficulty`, plus redis/topic context.

Visual language matches hub (bands, chips, Poppins/Inter, teal `#00AFA5`).

---

## 5. 1F–1H — Bookmarks, exposure, selection filters

**Services:**

- `utils/quizBookmarksService.ts` — list/listIds/add/remove/toggle/isBookmarked/`checkTablesAvailable`
- `utils/questionExposureService.ts` — getSeenIds/getIncorrectIds/record/recordBatch/`checkTablesAvailable`

**Reader:**

- On answer / timeout → `record` with `response_ms`, result, topic/exam/redis context
- On `finishQuiz` → `recordBatch` from result ledger
- Bookmark button when tables available
- `selectionMode=unseen` → `excludeIds` via `getQuestions` opts
- `incorrect` / `bookmarked` → include-id post-filter (+ over-fetch fallback)

Soft-fail: console.warn; configure hides/disables Unseen/Incorrect/Bookmarked when migration not applied.

---

## 6. 1I — Mock sectional timing

**Files:**

- `utils/mockSectionalTiming.ts` (+ `scripts/lib/mock-sectional-timing.cjs` for tests)
- `app/mock/[examId].tsx`

When `config.sectionalTiming === true` (currently `bank` / IBPS PO):

- Per-section countdown from `sections[].durationMin`
- Prior sections locked (palette + navigation)
- Auto-advance on section expiry; “Next section” at section end
- Overall submit / overall auto-submit preserved

When `sectionalTiming === false`: behavior unchanged (overall timer only).

---

## 7. 1J — XP security

**File:** `supabase/functions/secure-rewards/index.ts`

- For `reason === 'quiz_completion'`: **ignore client `amount`**; compute `min(score * 10, 2000)` from metadata; validate score ≤ totalQuestions ≤ 200
- Durable `claimKey` dedupe via existing `secure_reward_claims` / `secure_adjust_user_balance`
- Replay → `duplicate: true`
- Zero-score: records amount-0 claim without balance bump
- `metadata.mock` / `quizType=mock` → rejected (mocks no XP)

**Client:** `services/secureRewardsService.ts` documented; reader still sends `score`/`totalQuestions` in metadata (required for server formula).

**Pending:** deploy edge function to the linked Supabase project.

---

## 8. 1K–1L — Explanation + textbook citation gate

- `quizQuestionTypes`: optional `why_correct`, `why_wrong[]`, `source_refs[]` (+ normalize)
- Reader explanation panel renders rich fields when present
- `utils/textbookCitationGate.ts` — verified only if `source_tier|trust_status === verified` **and** (`lesson_id` or `chapter`)
- `mathAndCitationFormatter.ts` — `formatTextbookCitationGated` / gated `formatContentWithMathAndCitations`; **never invent NCERT** from bare Ref: lines

---

## 9. 1M — Analytics foundation

Exposure rows capture: `last_response_ms`, `last_result`, `attempt_count` / correct/incorrect counts, `exam` / `subject` / `topic` / `redis_key` / `difficulty` (schema already in migration; writer wired in reader).

---

## 10. Tests

| Suite | Path | Notes |
|-------|------|-------|
| Sampling | `__tests__/questionSampling.test.js` (+ assessment-v2 wrapper) | existing |
| Identity | `__tests__/questionIdentity.test.js` (+ wrapper) | existing |
| QA gate | `__tests__/contentQaGate.test.js` (+ wrapper) | existing |
| Sectional | `__tests__/assessment-v2/mockSectionalTiming.test.js` | **new** |

Run: `node --test __tests__/questionSampling.test.js __tests__/questionIdentity.test.js __tests__/contentQaGate.test.js __tests__/assessment-v2/mockSectionalTiming.test.js`

---

## 11. Files touched / added (this wave)

**Added**

- `app/quiz-hub/configure.tsx`
- `utils/mockSectionalTiming.ts`
- `utils/textbookCitationGate.ts`
- `scripts/lib/mock-sectional-timing.cjs`
- `__tests__/assessment-v2/mockSectionalTiming.test.js`
- `__tests__/assessment-v2/{questionSampling,questionIdentity,contentQaGate}.test.js` (wrappers)
- `mindgains-assessment-v2-phase1-report.md`
- `agent-tools/mindwhite-audit/mindgains-assessment-v2-phase1-report.md`

**Updated**

- `app/quiz-hub/index.tsx`
- `app/quiz/reader.tsx`
- `app/mock/[examId].tsx`
- `utils/quizBookmarksService.ts`
- `utils/questionExposureService.ts`
- `utils/quizQuestionTypes.ts`
- `utils/mathAndCitationFormatter.ts`
- `services/secureRewardsService.ts`
- `supabase/functions/secure-rewards/index.ts`

---

## 12. Migration apply status

**SQL present:** `supabase/migrations/20260908000000_assessment_v2_phase1.sql`  
**Applied on live project:** **unknown / not applied by this agent** (no Supabase CLI migrate run).  
Until applied: bookmark/exposure features soft-fail and configure disables those selection modes.

---

## 13. Manual QA checklist (pending)

- [ ] Hub → configure → start lands in reader with correct count/timed/selection
- [ ] Timed vs Normal timer UI
- [ ] Unseen/Incorrect/Bookmarked after migration + some history
- [ ] Bookmark toggle persists across questions
- [ ] IBPS mock sectional lock + auto-advance; SSC/UPSC unaffected
- [ ] Quiz XP: tampered client amount ignored; replay duplicate
- [ ] Mock finish awards **no** XP
- [ ] Explanation shows why_correct when present; no fake NCERT cite without provenance

---

## 14. Risks / follow-ups

1. Edge function must be **deployed** or client still hits old trust-client-amount behavior.
2. `finishQuiz` still closes over React `score` state (pre-existing race if last answer increments after finish) — consider functional update later.
3. Incorrect/bookmarked selection depends on id coverage in Redis samples; over-fetch helps but huge pools may under-fill.
4. Difficulty probe adds a few Redis reads on configure open.

---

## 15. Honesty bar — done vs pending

| Done in repo code | Pending outside this wave |
|-------------------|---------------------------|
| Configure flow | Live migration apply |
| Services + reader wiring | Edge function deploy |
| Sectional timing | Device / E2E manual QA |
| XP harden (source) | Production verification of claim dedupe |
| Citation gate | Content pipeline filling why_correct / verified provenance |
| Unit tests run locally | CI wiring if desired |

---

## 16. Success criteria mapping

| Criterion | Met? |
|-----------|------|
| Configure flow works in code | **Yes** |
| Bookmarks/exposure services real | **Yes** (soft-fail without tables) |
| Mock sectional timing when configured | **Yes** |
| XP hardened | **Yes** in edge fn source |
| Textbook cite gated | **Yes** |
| Phase1 report written | **Yes** (repo + agent-tools audit copy) |
| No git / no mass Redis rewrite | **Honored** |

---

## Appendix — Unit test run (2026-09-08 IST)

Command:
`node --test __tests__/questionSampling.test.js __tests__/questionIdentity.test.js __tests__/contentQaGate.test.js __tests__/assessment-v2/mockSectionalTiming.test.js`

Result: **19/19 passed** (sampling, identity, content QA, sectional timing).

Note: `questionSampling` oversample assertion was aligned to the Phase-1A formula `min(n, max(count*10, 80), 200)` (prior expectation incorrectly assumed count=15 hits the 200 max cap).

---

## Appendix — Unit test run (2026-09-08 IST)

Command:
`node --test __tests__/questionSampling.test.js __tests__/questionIdentity.test.js __tests__/contentQaGate.test.js __tests__/assessment-v2/mockSectionalTiming.test.js`

Result: **19/19 passed** (sampling, identity, content QA, sectional timing).

Note: `questionSampling` oversample assertion was aligned to the Phase-1A formula `min(n, max(count*10, 80), 200)` (prior expectation incorrectly assumed count=15 hits the 200 max cap).
