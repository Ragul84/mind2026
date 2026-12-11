# MindGains Assessment System — Deep Production Audit

**Date:** 2026-09-08 IST  
**Mode:** READ-ONLY (no production code/DB/Redis writes during audit)  
**Codebase:** `C:\mindwhite` (Mindwhite / MindGains) on machine `raavan`  
**Evidence sources:** live code paths + Redis live-inventory snapshot (2026-09-04) + part audits under `agent-tools/mindwhite-audit/`

---

## Executive Summary

MindGains already has **two real assessment surfaces**:

1. **Quiz Hub / Quick Sprint** — topic practice with a **per-question timer** (not exam simulation).
2. **Mock Tests** — a **separate mock engine** with paper timer, negative marking, section scores, and AIR rank RPC.

Plus **Verified PYQs** (Supabase papers), **mistake notebook → weak-topic spaced revision (Sprint)**, Redis-backed banks shared with Gyan Clash / Daily Mission CA / quiz rooms, and strong **textbook corpus provenance** (NCERT/Samacheer) that is **not yet wired as clickable evidence on quiz explanations**.

What it is **not** yet: a paid-test-series replacement. Missing curated **test series**, exam-realistic **sectional timing enforcement**, adaptive selection, productized PYQ intelligence, persistent question bookmarks, and a content CMS that blocks wrong keys before publish. Question supply is large (~**155k** on UI-linked Redis keys as of 2026-09-04) but **quality/verification is uneven**, and serve path downloads **entire topic lists** (`LRANGE 0 -1`) every session.

**Verdicts (bottom line):**
- Replace serious paid Indian EdTech test series if free tomorrow? **NO**
- Foundation quality for eventually being *substantially better* than conventional paid series: **6 / 10**

---

## Current Architecture

```
Home (app/(tabs)/home.tsx)
├── Quiz Hub → app/quiz-hub/index.tsx
│     exam → subject → topic (handleSelectTopic)
│     → /quiz/reader (QuizPlayerScreen)     [QUIZ-WITH-TIMER]
│        RedisService.getQuestions → answer → explanation → results
│        SecureRewards XP + quiz_history + user_topic_progress
│        QuizMistakeNotebook → weakAreasService
├── Quick Sprint → same reader?mode=quick-sprint
├── Mock Tests → app/mock/[examId].tsx (MockRunner)  [MOCK ENGINE]
│     mockConfig → assembleMock → paper timer + scoreMock
│     submit_mock_attempt AIR (no XP)
├── PYQ → app/pyq/* (PyqService / Supabase)
├── Daily Mission → Redis CA + SecureRewards
├── Gyan Clash → questionBank.loadGyanClashQuestions(Redis)
├── Sprint → weakAreas spaced SR (AI cards; not quiz reader)
└── Daily Dose → Thirukkural (not assessment infra)
```

| Layer | Implementation | Key paths |
|---|---|---|
| UI entry | Home tiles | `app/(tabs)/home.tsx` |
| Hub navigation | exam/subject/topic | `app/quiz-hub/index.tsx` |
| Practice session | per-Q timer player | `app/quiz/reader.tsx` |
| Question serve | Redis lists | `utils/redisService.ts` `getQuestions` |
| Types/eval | envelope + evaluate | `utils/quizQuestionTypes.ts`, `components/quiz/QuestionRenderer.tsx` |
| Mock assemble/score | config-driven | `utils/mockConfig.ts`, `utils/mockService.ts` |
| Mock UI | palette + timer | `app/mock/[examId].tsx` |
| Rank | Supabase RPC | `utils/mockRankService.ts` → `submit_mock_attempt` |
| PYQ | Supabase views | `utils/pyqService.ts`, `app/pyq/*` |
| Mistakes/SR | AsyncStorage + weak topics | `utils/quizMistakeNotebook.ts`, `services/weakAreasService.ts` |

**Critical distinction:** mock engine ≠ quiz-with-timer. Do not treat them as equivalent.

---

## Question Bank Inventory

### UI-linked Redis pools (snapshot 2026-09-04)

From `live-inventory.json` (UI-linked exams/topics with live LLENs):

| Exam | Subjects | Topics | Live questions (sum of topic LLENs) |
|---|---:|---:|---:|
| TNPSC | 8 | 100 | **40,154** |
| UPSC | 9 | 66 | **27,888** |
| SSC | 8 | 46 | **21,025** |
| RRB | 8 | 21 | **11,996** (product still “coming soon” in places) |
| NCERT | 7 | 46 | **22,512** |
| Samacheer | 7 | 48 | **31,722** |
| **Total UI-linked** | | **327 topics** | **~155,297** |

**Caveats**
- Counts are **list lengths**, not deduped unique stems across keys (same Q can exist in backups / multiple lanes).
- Backup/tmp keys (`quiz:backup:…`, wave backups) are **excluded** from this UI-linked sum when inventory used serving keys only.
- Orphan exam configs in data but not hub-primary: banking, defence (and similar) — see inventory `orphans`.
- TNPSC Maths alone is ~15.5k on 12 topic keys (Grok 8 verified 6466/6466; Claude 4 still has thousands unparseable as of Waves 8–9) — **verified ≠ entire bank**.
- Language / difficulty / PYQ-vs-non-PYQ / authored-vs-generated: encoded unevenly in envelope fields (`source`, `source_type`, `source_tier`, school lanes) — **no single clean warehouse rollup** in app.

### PYQs (Supabase)

- Browser: `utils/pyqService.ts` + `app/pyq/*` over verified papers (`pyq_verified_clean`, year summaries).
- Analytics SQL exists (`supabase/migrations/20260725000000_pyq_analytics_views.sql`: topic heat, subject %, year trends, heatmap RPC) but **not consumed by the PYQ UI**.
- Exact PYQ paper counts / year coverage: **require live Supabase query** — mark ⚫ for precise paper totals in this audit pass if env tokens not queried; architecture confirms papers are DB-backed, separate from Redis topic pools.

---

## Question Quality Audit

Representative evidence (not a full hand-grade of 155k):

| Signal | Finding |
|---|---|
| Exam authenticity | Mix of strong PYQ/bookback-shaped stems and **template clones** (esp. maths redesign waves: number-swapped drills). |
| Distractors | Often plausible integers; generators historically mint with fixed `answer_index: 0` risk. |
| Explanations | Present often as text; many do **not** teach alternatives or cite textbook pages. |
| Duplication | High template reuse in maths (unique normalized stems ≪ LLEN). |
| Correctness | Solver verification on TNPSC Maths Grok half closed many wrongs; FP solvers (W7B/W6B) previously rubber-stamped wrongs — fixed 2026-09-07. Sample fixtures still show wrong keys (`unparseable_sample.json` idx 82). |
| Vault samples | `vault_sample.json` placeholder distractors + generic “per NCERT/Samacheer” claim. |

**Do not equate “Redis has questions” with “exam-standard bank.”**

---

## Supported Question Formats

Canonical schema: `utils/quizQuestionTypes.ts`  
UI: `components/quiz/QuestionRenderer.tsx` + `app/quiz/reader.tsx`  
Serve gates: `utils/redisService.ts` `isPlayableQuizQuestion` / `getQuestions`

| Type | Class | Notes |
|---|---|---|
| MCQ | **A** | Primary path |
| true_false | **A** | Synthetic 2-opt |
| assertion_reason | **A** | Stem labels + MCQ options |
| match | **A** | `pairs` + synthesized options |
| multi_statement | **B** | Stem OK; option promotion can be wrong for “1 and 2 only” |
| sequence | **B** | UI/eval exist; serve filter starves supply |
| fill_blank | **B** | UI exists; ≥4-opt gate blocks pure blanks |
| passage | **B** | Passage render then MCQ |
| short_answer | **D** | Type union only |
| numerical | **D** | Absent; bookback filters reject dumps |

---

## Current Quiz Hub UX

**Actual flow:** Exam → Subject → Topic → **immediate** `/quiz/reader` → answer → explanation → results (Correct / % / Missed / +XP / Review mistakes).

| Control | Exposed in UI? | Actual behavior |
|---|---|---|
| Question count | **No** | Topic metadata / default ~15 / cap logic in `getQuestions` |
| Timed / untimed toggle | **No** | Always per-question timer (pause exists) |
| PYQ-only | **No** | Separate `/pyq` product |
| Difficulty picker | **No** | Topic metadata filter when enough items |
| Unseen / incorrect-only | **No** | Quick Sprint has recent-id avoidance only |
| Bookmarks | **No** (quiz) | Mock mark-for-review is session-only |

---

## Mock Test Engine

**Exists and is real** (`utils/mockConfig.ts`, `utils/mockService.ts`, `app/mock/[examId].tsx`):

- Configured exams: upsc, ssc, rrb, tnpsc, bank  
- `assembleMock`: pool mix, dedupe, shuffle, section counts  
- `scoreMock`: marks + **negative marking** + section breakdown  
- Runner: overall duration, palette, mark-for-review, submit / auto-submit  
- AIR via `submit_mock_attempt`  
- **No XP** on mocks (good for seriousness)

**Gaps vs real exam sim**
- `sectionalTiming` configured (e.g. IBPS) but **not enforced** in MockRunner (overall timer only)
- Not proven 1:1 with every official paper’s navigation/language rules for all exams
- **No Test Series** product (no curated Test 01… Full Mock N sequence)

---

## Test-Series / Curation

**Absent.** Dynamic assemble from Redis pools each run; no admin-defined series blueprint surface found.

---

## Question Selection Engine

`RedisService.getQuestions` (`utils/redisService.ts`):

1. `LRANGE key 0 -1` (full pool)  
2. Normalise + playable + relevance + lane filters  
3. Optional difficulty filter  
4. Polity **stratified** sample **or** Fisher–Yates shuffle → slice count  

**Not:** IRT/adaptive, mastery-aware, PYQ-frequency-weighted, mistake-aware for next hub item.  
Quick Sprint: multi-pool + AsyncStorage recent avoidance.  
Mock: section pool shuffle/slice.

---

## Attempt Data Model

| Store | Fields (high level) | Path |
|---|---|---|
| `quiz_history` | user, quiz_type, subject, topic, score, totals, time, xp | `utils/xpService.ts` |
| `user_topic_progress` | attempted/correct/best/time/proficiency/weak/strong | `app/quiz/reader.tsx` finishQuiz |
| Mock RPC | exam, scores, accuracy, duration, sections… | `submit_mock_attempt` |
| AsyncStorage mistakes | full Q snapshot + selected/correct indexes | `quizMistakeNotebook.ts` |
| Mongo | **Not used** for attempts in inspected paths | |

**Possible today:** coarse topic accuracy, XP history, mock AIR, local mistake replay.  
**Not possible cleanly:** per-question exposure mastery across devices, misconception taxonomy, confidence, changed-answer trails (not stored).

---

## Analytics

| Capability | State |
|---|---|
| Raw score / % / correct/missed | 🟢 LIVE (quiz results) |
| Time taken | 🟡 stored / partial UI |
| Topic progress | 🟡 `user_topic_progress` |
| Mock net score + sections + AIR percentile | 🟢 LIVE |
| Speed vs accuracy charts | 🔴 |
| Weak-topic from true taxonomy | 🟠 (uses difficulty labels as weak/strong — weak signal) |
| National/state rank from mocks | 🟡 AIR when RPC ok; state leaderboard is XP-based not mock |

---

## Mistake Intelligence

**Exists:** `QuizMistakeNotebook` → screens `app/quiz/mistakes.tsx`, `app/quiz/revise.tsx` → `weakAreasService.recordWrong` (spaced fields: strength, next_due_at, times_wrong).

**Does not:** classify misconception, auto-link textbook chunk, auto-build recovery quiz in Hub, change live difficulty mid-session.

---

## Revision & Spaced Repetition

**True SR fields exist** in `services/weakAreasService.ts` (`next_due_at`, strength box, markRevised, generateSprint).  
Consumed by **Sprint** (`app/study/sprint.tsx`), **not** by next Quiz Hub `getQuestions`.  
Daily Dose / home personalization from quiz mistakes: **not** a closed assess→teach→retest loop in Hub.

---

## Personalization / Adaptivity

Light: coming-soon locks, school lane filters, polity stratification, Quick Sprint recent avoidance, proficiency upsert.  
**No** real two-user divergent practice from mastery model inside Hub.

---

## PYQ Intelligence

**DB:** heat/weightage/trends SQL ✅  
**Product:** browse papers mostly ✅; intelligence **not productized** ❌  
**No** evidence PYQ heat drives Redis practice selection.

---

## Textbook Grounding

| Layer | State |
|---|---|
| Envelope `source` / `lesson_id` / chapter | Present |
| Clickable evidence in quiz reader | **Absent** |
| `formatTextbookCitation` | Exists, **unwired** to reader |
| NCERT/Samacheer corpus + `textbook_chunks` + `tb-admin` | Strong for RAG |

Distance to “wrong → exact chapter → revise → retest”: **architecture partially ready, product gap large**.

---

## Gamification

- Quiz XP = `score * 10` client-side → `secure-rewards` with claimKey including start timestamp  
- Streak on finish; leaderboard via `profiles.total_xp` (indirect)  
- Mocks do not grant XP (good)  
- **Exploit risk:** if edge trusts client amount without regrade → XP farm; pause timer softens timed practice

---

## Content Operations

```
ingest/generate scripts → safe-quiz-rpush (relevance gate) → Redis LIST
                         → serve-time playable/relevance filters
                         → offline verify/audit scripts
```

**Weak points:** no semantic answer verification at write; wrong keys playable; no in-app CMS; CLI-only ops; full-list LRANGE at serve.

---

## Scale / Performance

Risks already in code:
1. Every quiz: **full `LRANGE`** then client filter/shuffle  
2. Hub: per-topic `LLEN` fan-out  
3. No RedisSearch index for sampling  
4. 100k–1M Q feasible for storage; **concurrent mock + full-list downloads** will hurt without redesign  

---

## Capability Matrix

| Capability | State | Evidence |
|---|---|---|
| Topic quiz | 🟢 | Quiz Hub → reader |
| Chapter quiz | 🟡 | School lanes / chapter metadata uneven |
| Subject test | 🟠 | Mock sections approx; no dedicated subject test product |
| Sectional test | 🟠 | Mock sections; sectional timing not enforced |
| Full mock | 🟡 | Real engine; exam fidelity incomplete |
| PYQ practice | 🟢 | `/pyq` |
| PYQ paper simulation | 🟡 | Paper browse/attempt; not full mock chrome for all |
| Timed mode | 🟡 | Always-on per-Q or mock paper timer; no toggle |
| Exam-realistic mock UI | 🟡 | Palette/review/submit; gaps (sectional lock, lang switch…) |
| Negative marking | 🟢 | `scoreMock` |
| Question palette | 🟢 | MockRunner |
| Mark for review | 🟡 | Mock session-only |
| Multi-format questions | 🟡 | MCQ-strong; several B/D |
| Solutions | 🟡 | Text explanations common; depth uneven |
| Textbook citations | 🟠 | Fields/corpus yes; reader links no |
| Question quality validation | 🟠 | Relevance + offline audits; not answer-proof |
| Difficulty tagging | 🟡 | Present/filtered inconsistently |
| Adaptive difficulty | 🔴 | |
| Weak-topic detection | 🟡 | Mistakes → weakAreas (coarse) |
| Mistake notebook | 🟢 | |
| Revision queue | 🟡 | Sprint SR |
| Spaced repetition | 🟡 | weakAreasService |
| Personalized quizzes | 🟠 | Light filters only |
| Analytics | 🟡 | Basic quiz + stronger mock |
| Topic analytics | 🟡 | user_topic_progress |
| Speed analytics | 🔴 | |
| Rank / percentile | 🟡 | Mock AIR |
| Test series | 🔴 | |
| Live tests | 🟠 | Quiz rooms / social — not proctored live series |
| Current affairs quizzes | 🟢 | Daily Mission / CA pools |
| PYQ intelligence | 🟠 | SQL yes, UI no |
| Mastery model | 🟠 | proficiency fields weak |
| Exposure tracking | 🟠 | Quick Sprint recent only |
| Duplicate prevention | 🟠 | ids/textnorm sets unused for serve sampling |
| Bookmarks | 🔴 | quiz persistent |
| Incorrect-only practice | 🟠 | revise notebook, not Hub filter |
| Unseen-only practice | 🟠 | Sprint recent only |
| Daily practice | 🟡 | Mission / Sprint / Dose (Dose ≠ MCQ) |
| Gamification | 🟡 | XP/streak; farm risk |
| Admin/content pipeline | 🟠 | CLI, no CMS |

---

## Competitive-Readiness Assessment

Paid platforms win on: curated series, paper fidelity, analytics depth, editorial QA, recovery plans.  
MindGains today wins on: breadth of free Redis bank, dual practice+mock, PYQ DB, mistake→Sprint seed, textbook corpus potential, gamified daily loops.

**Not ready to replace** Unacademy/Testbook/Oliveboard-class series on assessment seriousness alone.

---

## Major Gaps (Top 10 weaknesses)

1. No curated **test series**  
2. Mock **sectional timing** not enforced  
3. Selection = **random**, not mastery/PYQ-weighted  
4. **LRANGE-all** serve architecture  
5. Wrong keys can enter Redis (relevance ≠ correctness)  
6. Template/duplicate quality in large pools  
7. PYQ intelligence **unproductized**  
8. Textbook evidence **unwired** to quiz explanations  
9. Hub UX lacks practice controls (count/mode/incorrect-only)  
10. XP farm risk if rewards trust client score  

## Top 10 strengths

1. Separate **mock engine** with negative marking + AIR  
2. Large multi-exam Redis supply  
3. Quiz Hub clear exam→topic UX  
4. Playable MCQ/match/A-R pipeline  
5. Mistake notebook + revise screens  
6. Spaced **weakAreas → Sprint** foundation  
7. PYQ Supabase verified papers path  
8. School NCERT/Samacheer lanes + corpus provenance tooling  
9. Shared bank across Clash / Mission / rooms  
10. Offline audit/verify script culture (maths solvers, relevance gate)

---

## Existing Assets to Preserve

- `mockConfig` / `assembleMock` / `scoreMock` / MockRunner  
- `quizQuestionTypes` + QuestionRenderer  
- Redis key taxonomy + relevance gate  
- `quiz_history` / `user_topic_progress` / mock RPC  
- Mistake notebook + weakAreas SR  
- PYQ analytics SQL views  
- Textbook chunk provenance + `tb-admin`  
- Maths solver verification methodology (process, not the wave grind forever)

## Architectural Constraints

- Redis **LIST-per-topic** + full download forces client-side selection  
- Dual stores (Redis questions vs Supabase PYQ/attempts) need explicit join strategy for mastery  
- Client-trusted XP claimKeys  
- No CMS → ops bottleneck and QA holes  

---

## Recommended PRIORITIES (no implementation)

1. **Freeze** endless maths unp waves; keep wrong=0 discipline; move launch bandwidth here.  
2. Harden **content QA gate** (answer verification / spot-check) before RPUSH.  
3. Productize **mock fidelity** (enforce sectional timing where configured; series blueprint v0).  
4. Replace full `LRANGE` with **server-side sample** (or capped ranges) before scale marketing.  
5. Wire **PYQ heat → practice** and **textbook citation → reader**.  
6. Close **XP regrade** trust gap.  
7. Hub controls: incorrect-only / unseen / count — small UX, big “serious practice” feel.  
8. Diversity pass on heaviest template clones (quality > LLEN).  

---

## FINAL VERDICTS

### If every existing quiz/mock feature were free tomorrow, would MindGains replace a serious paid Indian EdTech test series?

# **NO**

**Why:** You have volume, a real mock skeleton, PYQs, and promising mistake/SR seeds — but not curated series, not consistent exam-paper fidelity, not editorial-grade bank QA at scale, not deep analytics/recovery, and not the assess→diagnose→teach→retest product loop competitors sell as “test series.” Free access would not close those gaps.

### How close is the CURRENT architecture to supporting something *substantially better* than conventional paid series?

# **Foundation: 6 / 10**

**Why 6:** The hard pieces for a better system are partially present — dual engines, attempt tables, mistake notebook, SR fields, PYQ analytics SQL, textbook corpus.  
**Missing for 8–10:** mastery-aware selection, wired evidence, productized PYQ intelligence, series/curriculum layer, serve-time sampling, and a QA pipeline that makes “free” still trustworthy.

**Strategic target remains valid:** ASSESS → DIAGNOSE → TEACH → RETEST → REMEMBER → MASTER — but that is a **build plan**, not today’s shipped product.

---

## Appendix — Part audit files

- `assessment-audit-part-arch-ux.md` / `.json`  
- `assessment-audit-part-formats-ops.md` / `.json`  
- `live-inventory.json` (2026-09-04 bank snapshot)  
- Maths quality/FP notes: `quality-audit-grok-half-20260907.md`, `fp-sweep-grok-half-20260907.md`
