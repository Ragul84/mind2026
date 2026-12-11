/**
 * redisService.ts
 * Upstash Redis client — quiz data layer.
 * Uses HTTP REST API (works on web, iOS, Android).
 *
 * Actual Redis structure (already seeded externally):
 *   quiz:subject:{key}  LIST  — JSON question strings
 *   quiz:ids:{key}      SET   — question IDs (for dedup)
 *   quiz:textnorm:{key} SET   — normalised text (for dedup)
 *
 * Navigation structure (seeded by this file on first load):
 *   quiz:exams          STRING JSON — QuizExam[]
 *   quiz:subjects:{id}  STRING JSON — QuizSubject[]
 *   quiz:topics:{id}:{id} STRING JSON — QuizTopic[]
 */

import { QuizQuestionEnvelope } from './quizQuestionTypes';
import { filterRelevant } from './quizRelevanceGate';

import { computeOversample, pickUniqueRandomIndices, shouldFullScan, SAMPLE_MAX_ROUNDS } from './questionSampling';
import { canonicalQuestionId } from './questionIdentity';

const REDIS_URL   = process.env.EXPO_PUBLIC_UPSTASH_REDIS_REST_URL!;
const REDIS_TOKEN = process.env.EXPO_PUBLIC_UPSTASH_REDIS_REST_TOKEN!;
const REDIS_TIMEOUT_MS = 8_000;

async function redisFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REDIS_TIMEOUT_MS);
  try {
    const res = await fetch(`${REDIS_URL}${path}`, { ...init, signal: controller.signal });
    if (!res.ok) throw new Error(`Redis HTTP ${res.status}`);
    return res;
  } finally {
    clearTimeout(timeout);
  }
}

// ── Raw REST helpers ───────────────────────────────────────────────────────
async function redisCmd<T = any>(...args: (string | number)[]): Promise<T | null> {
  try {
    const res = await redisFetch(`/${args.map(encodeURIComponent).join('/')}`, {
      headers: { Authorization: `Bearer ${REDIS_TOKEN}` },
    });
    const json = await res.json();
    return json.result ?? null;
  } catch (e) {
    console.warn('[Redis] cmd failed:', args[0], e);
    return null;
  }
}

async function redisCmdPost<T = any>(command: (string | number)[]): Promise<T | null> {
  try {
    const res = await redisFetch('', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${REDIS_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(command),
    });
    const json = await res.json();
    return json.result ?? null;
  } catch (e) {
    console.warn('[Redis] POST failed:', e);
    return null;
  }
}

/** Execute many independent Redis reads in one Upstash REST round trip. */
async function redisPipeline<T = any>(commands: (string | number)[][]): Promise<(T | null)[] | null> {
  if (!commands.length) return [];
  try {
    const res = await redisFetch('/pipeline', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${REDIS_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(commands),
    });
    const rows = await res.json() as { result?: T; error?: string }[];
    if (!Array.isArray(rows)) return null;
    return rows.map((row) => row && !row.error ? (row.result ?? null) : null);
  } catch (e) {
    console.warn('[Redis] pipeline failed:', e);
    return null;
  }
}

async function getJson<T>(key: string): Promise<T | null> {
  const raw = await redisCmd<string>('GET', key);
  if (!raw) return null;
  try { return JSON.parse(raw) as T; } catch { return raw as unknown as T; }
}

async function setJson(key: string, value: unknown, exSeconds?: number): Promise<void> {
  const str = JSON.stringify(value);
  if (exSeconds) {
    await redisCmdPost(['SET', key, str, 'EX', String(exSeconds)]);
  } else {
    await redisCmdPost(['SET', key, str]);
  }
}

// ── Types ─────────────────────────────────────────────────────────────────
export interface QuizExam {
  id: string;
  name: string;
  icon: string;
  color: string;
  desc: string;
  /** True when the exam's coverage is too thin/incomplete to surface as a
   *  real option yet — UI shows it disabled as "Coming soon", same pattern
   *  as a subject/topic's comingSoon. */
  comingSoon?: boolean;
}

export interface QuizSubject {
  id: string;
  name: string;
  icon: string;
  /** Suffix of the Redis list key: quiz:subject:{redisKey} */
  redisKey: string;
  /** True when the pool isn't populated yet — UI shows it disabled as "Coming soon". */
  comingSoon?: boolean;
}

// Question-pool availability (Phase 0: zero dead ends). Verified live via
// scripts/quiz-coverage-audit.cjs. A surfaced subject/topic whose pool isn't
// here renders disabled as "Coming soon" instead of an empty quiz.
export const POPULATED_KEYS = new Set<string>([
  'tamil', 'history', 'maths', 'polity', 'economics', 'geography', 'science', 'english',
  'reasoning', 'banking', 'computer', 'physics', 'chemistry', 'biology', 'general_intelligence',
  'current_affairs',
  // P1 2026-09-05: UPSC Environment + CSAT subjects have live topic pools (LLEN 400+)
  'environment', 'csat-quant', 'csat-english',
  'environment:upsc:ecology-basics', 'environment:upsc:biodiversity', 'environment:upsc:climate-change',
  'environment:upsc:pollution', 'environment:upsc:protected-areas', 'environment:upsc:env-laws',
]);

/** Shaalaa v2 inventory gaps: no source book exists to bridge these Bookback lanes. */
function isBookbackLaneUnavailable(cls: number, subjectId: string): boolean {
  // Tamil Bookback: unlock only classes with real skguide bookback MCQs ingested.
  if (subjectId === 'tamil' && !(cls === 6 || cls === 7 || cls === 8 || cls === 9 || cls === 10 || cls === 11 || cls === 12)) return true;
  // Computer Bookback: shaalaa/bridge covers class 11-12 only; 6-10 are subject_fallback generated.
  if (subjectId === 'computer' && cls <= 10) return true;
  // Polity Class 12 Bookback: no shaalaa bridge destination; pool is subject_fallback generated.
  if (subjectId === 'polity' && cls === 12) return true;
  // History + Geography Class 11 Bookback ingested (TM); EN geo still blocked separately if needed.
  return false;
}

const CONTAINER_EXAMS = new Set<string>(['samacheer', 'ncert']);
const isPoolPopulated = (key?: string): boolean => !!key && POPULATED_KEYS.has(key);

export interface QuizTopic {
  id: string;
  name: string;
  questionCount?: number;
  /** Override the parent subject's redisKey for this specific topic */
  redisKey?: string;
  /** Optional UI label for the source lane */
  sourceLabel?: string;
  /** Optional source lane */
  sourceType?: 'generated' | 'shaalaa' | 'legacy';
  /** Filter questions by difficulty — easy=Class6-8, medium=Class9-10, hard=Class11-12/competitive */
  difficulty?: 'easy' | 'medium' | 'hard';
  /** True when the pool isn't populated yet (see QuizSubject). */
  comingSoon?: boolean;
}

export interface RedisQuestion extends QuizQuestionEnvelope {}

// ── Navigation seed data ───────────────────────────────────────────────────
// Redis keys that EXIST: tamil, history, maths, polity, economics, geography, science, english
// Keys marked (🔜) need questions pushed to Redis before they return results.

export const DEFAULT_EXAMS: QuizExam[] = [
  { id: 'tnpsc',      name: 'TNPSC',        icon: 'university',    color: '#00D4C7', desc: 'Tamil Nadu Public Service Commission' },
  { id: 'upsc',       name: 'UPSC',          icon: 'landmark',      color: '#8B5CF6', desc: 'Union Public Service Commission' },
  { id: 'ssc',        name: 'SSC',           icon: 'gavel',         color: '#F59E0B', desc: 'CGL · CHSL · MTS · CPO · GD' },
  // P1 2026-09-05: Banking pools playable (quant/reasoning/english/GA). defence/teaching/management stay orphaned (no topic maps / thin CDP).
  { id: 'banking',    name: 'Banking',       icon: 'piggy-bank', color: '#10B981', desc: 'IBPS · SBI · RBI · Insurance' },
  // Real content-coverage audit (2026-09-01, tmp-quiz-hub-syllabus-audit.md):
  // whole General Science subject thin-to-empty, 2 reasoning topics empty,
  // and RRB's own syllabus names Railway-specific static GK (zones, Railway
  // Board, safety) with no topic for it anywhere — gated until that's fixed
  // instead of shipping a visibly hollow exam.
  { id: 'rrb',        name: 'RRB / Railway',  icon: 'train',         color: '#F43F5E', desc: 'NTPC · Group D · ALP · JE', comingSoon: true },
  { id: 'samacheer',  name: 'Samacheer 6–12', icon: 'book-open',     color: '#6366F1', desc: 'Tamil Nadu School Curriculum' },
  { id: 'ncert',      name: 'NCERT 6–12',     icon: 'graduation-cap', color: '#F97316', desc: 'National School Curriculum (UPSC Foundation)' },
];

// redisKey maps to actual quiz:subject:{redisKey} list in Redis
export const DEFAULT_SUBJECTS: Record<string, QuizSubject[]> = {

  // ── TNPSC (Group 1 / 2 / 2A / 4 / VAO — 2024 Syllabus) ──────────────────
  tnpsc: [
    { id: 'aptitude',      name: 'Aptitude & Mental Ability', icon: 'calculator',    redisKey: 'maths'      },
    { id: 'tamil',         name: 'Tamil Language & Literature', icon: 'book',         redisKey: 'tamil'      },
    { id: 'history',       name: 'History & Culture',          icon: 'monument',      redisKey: 'history'    },
    { id: 'geography',     name: 'Geography',                  icon: 'globe-asia',    redisKey: 'geography'  },
    { id: 'polity',        name: 'Indian Polity',              icon: 'balance-scale', redisKey: 'polity'     },
    { id: 'economy',       name: 'Economy & Development',      icon: 'rupee-sign',    redisKey: 'economics'  },
    { id: 'science',       name: 'General Science',            icon: 'flask',         redisKey: 'science'    },
    { id: 'current',       name: 'Current Affairs',            icon: 'newspaper',     redisKey: 'current_affairs' },
  ],

  // ── UPSC (Prelims GS + CSAT — 2024 Syllabus) ─────────────────────────────
  upsc: [
    { id: 'history',       name: 'History & Art & Culture',   icon: 'history',       redisKey: 'history'    },
    { id: 'geography',     name: 'Geography (India & World)', icon: 'globe-asia',    redisKey: 'geography'  },
    { id: 'polity',        name: 'Polity & Governance',       icon: 'balance-scale', redisKey: 'polity'     },
    { id: 'economy',       name: 'Economy & Agriculture',     icon: 'rupee-sign',    redisKey: 'economics'  },
    { id: 'science',       name: 'Science & Technology',      icon: 'flask',         redisKey: 'science'    },
    { id: 'environment',   name: 'Environment & Ecology',     icon: 'leaf',          redisKey: 'environment' },
    { id: 'csat-quant',    name: 'CSAT — Quantitative',       icon: 'calculator',    redisKey: 'csat-quant' },
    { id: 'csat-english',  name: 'CSAT — Comprehension',      icon: 'language',      redisKey: 'csat-english' },
    // "Current events of national and international importance" is the FIRST
    // item in UPSC's own official Prelims syllabus — was entirely missing
    // from Quiz Hub. These topics reuse the same real, dated, factual
    // current-affairs content already verified for TNPSC (G20, Chandrayaan-3,
    // Aditya-L1, Nari Shakti Adhiniyam, etc.) — real events, not generic filler.
    { id: 'current',       name: 'Current Affairs',           icon: 'newspaper',     redisKey: 'current_affairs' },
  ],

  // ── SSC (CGL / CHSL / MTS / CPO / GD — 2024 Syllabus) ───────────────────
  ssc: [
    { id: 'quant',         name: 'Quantitative Aptitude',      icon: 'percentage',    redisKey: 'maths'      },
    { id: 'reasoning',     name: 'General Intelligence',       icon: 'brain',         redisKey: 'reasoning'  },
    { id: 'english',       name: 'English Language',           icon: 'language',      redisKey: 'english'    },
    { id: 'history',       name: 'General Awareness — History', icon: 'history',      redisKey: 'history'    },
    { id: 'geography',     name: 'General Awareness — Geography', icon: 'globe-asia', redisKey: 'geography'  },
    { id: 'polity',        name: 'General Awareness — Polity',  icon: 'balance-scale', redisKey: 'polity'     },
    { id: 'science',       name: 'General Awareness — Science', icon: 'flask',        redisKey: 'science'    },
    { id: 'economy',       name: 'General Awareness — Economy', icon: 'rupee-sign',    redisKey: 'economics'  },
    // CGL Tier-2 Computer Knowledge Test (qualifying) — unlocks quiz:subject:computer mega-pool
    { id: 'computer',      name: 'Computer Knowledge (Tier-2)', icon: 'laptop',        redisKey: 'computer'   },
  ],

  // ── Banking (IBPS PO/Clerk · SBI PO/Clerk — 2024 Syllabus) ──────────────
  banking: [
    { id: 'quant',         name: 'Quantitative Aptitude',     icon: 'calculator',    redisKey: 'maths'      },
    { id: 'reasoning',     name: 'Reasoning Ability',         icon: 'brain',         redisKey: 'reasoning'  },
    { id: 'english',       name: 'English Language',          icon: 'language',      redisKey: 'english'    },
    { id: 'general-aware', name: 'General & Banking Awareness', icon: 'landmark',    redisKey: 'banking'    },
    // Computer uses bare quiz:subject:computer mega-pool via topic redisKey override (topic map below).
    { id: 'computer',      name: 'Computer & Technology',     icon: 'laptop',        redisKey: 'computer'   },
  ],

  // ── RRB (NTPC / Group D / ALP — 2024 Syllabus) ───────────────────────────
  rrb: [
    { id: 'maths',         name: 'Mathematics',               icon: 'calculator',    redisKey: 'maths'      },
    { id: 'reasoning',     name: 'General Intelligence',      icon: 'brain',         redisKey: 'reasoning'  },
    { id: 'science',       name: 'General Science',           icon: 'flask',         redisKey: 'science'    },
    { id: 'general-aware', name: 'General Awareness',         icon: 'newspaper',     redisKey: 'current_affairs' },
    { id: 'polity',        name: 'Polity & History',          icon: 'history',       redisKey: 'polity'     },
    { id: 'physics',       name: 'Physics',                   icon: 'atom',          redisKey: 'physics'    },
    { id: 'chemistry',     name: 'Chemistry',                 icon: 'flask',         redisKey: 'chemistry'  },
    { id: 'biology',       name: 'Biology',                   icon: 'dna',           redisKey: 'biology'    },
  ],

  // ── Samacheer Kalvi 6–12 (Class → Subject Flow) ──────────────────────
  samacheer: [
    { id: 'class6',  name: 'Class 6',  icon: 'book',            redisKey: 'samacheer' },
    { id: 'class7',  name: 'Class 7',  icon: 'book',            redisKey: 'samacheer' },
    { id: 'class8',  name: 'Class 8',  icon: 'book',            redisKey: 'samacheer' },
    { id: 'class9',  name: 'Class 9',  icon: 'book-open',       redisKey: 'samacheer' },
    { id: 'class10', name: 'Class 10', icon: 'book-open',       redisKey: 'samacheer' },
    { id: 'class11', name: 'Class 11', icon: 'graduation-cap',  redisKey: 'samacheer' },
    { id: 'class12', name: 'Class 12', icon: 'graduation-cap',  redisKey: 'samacheer' },
  ],

  // ── NCERT (Class -> Subject Flow) ──────────────────────────────────────
  ncert: [
    { id: 'class6',  name: 'Class 6',  icon: 'book-reader', redisKey: 'ncert' },
    { id: 'class7',  name: 'Class 7',  icon: 'book-reader', redisKey: 'ncert' },
    { id: 'class8',  name: 'Class 8',  icon: 'book-reader', redisKey: 'ncert' },
    { id: 'class9',  name: 'Class 9',  icon: 'book-reader', redisKey: 'ncert' },
    { id: 'class10', name: 'Class 10', icon: 'book-reader', redisKey: 'ncert' },
    { id: 'class11', name: 'Class 11', icon: 'book-reader', redisKey: 'ncert' },
    { id: 'class12', name: 'Class 12', icon: 'book-reader', redisKey: 'ncert' },
  ],

  // ── Defence (NDA / CDS / AFCAT) ──────────────────────────────────────────
  defence: [
    { id: 'gk',        name: 'General Knowledge', icon: 'globe',         redisKey: 'current_affairs' },
    { id: 'english',   name: 'English Ability',   icon: 'language',      redisKey: 'english' },
    { id: 'maths',     name: 'Mathematics',       icon: 'calculator',    redisKey: 'maths' },
  ],

  // ── Teaching (CTET / TET) ────────────────────────────────────────────────
  teaching: [
    { id: 'cdp',       name: 'Child Development', icon: 'child',         redisKey: 'child_development' },
    { id: 'evs',       name: 'Environmental Sci', icon: 'leaf',          redisKey: 'science' },
    { id: 'language',  name: 'Language Ability',  icon: 'language',      redisKey: 'english' },
  ],

  // ── Management (CAT / MAT) ───────────────────────────────────────────────
  management: [
    { id: 'varc',      name: 'Verbal Ability',    icon: 'book',          redisKey: 'english' },
    { id: 'quants',    name: 'Quant Ability',     icon: 'calculator',    redisKey: 'maths' },
    { id: 'dilr',      name: 'Logic & Data',      icon: 'th-large',      redisKey: 'general_intelligence' },
  ],
};

export const DEFAULT_TOPICS: Record<string, QuizTopic[]> = {
  // NCERT Class Topics — difficulty + count scale with class level
  ...[6,7,8,9,10,11,12].reduce((acc, cls) => {
    const difficulty: 'easy' | 'medium' | 'hard' = cls <= 8 ? 'easy' : cls <= 10 ? 'medium' : 'hard';
    const count = cls <= 8 ? 30 : cls <= 10 ? 40 : 50;
    const base = [
      ...(cls <= 10 ? [{ id: 'maths',   name: 'Mathematics', redisKey: 'maths',   difficulty, questionCount: count }] : []),
      ...(cls <= 10 ? [{ id: 'science', name: 'Science',     redisKey: 'science', difficulty, questionCount: count }] : []),
      { id: 'history',  name: 'History',         redisKey: 'history',  difficulty, questionCount: count },
      { id: 'geography',name: 'Geography',       redisKey: 'geography',difficulty, questionCount: count },
      { id: 'polity',   name: 'Civics & Polity', redisKey: 'polity',   difficulty, questionCount: count },
      ...(cls <= 10 ? [{ id: 'english', name: 'English',     redisKey: 'english', difficulty, questionCount: count }] : []),
    ];
    const mid = cls >= 9 ? [
      { id: 'economics',name: 'Economics',       redisKey: 'economics',difficulty, questionCount: count },
    ] : [];
    const senior = cls >= 11 ? [
      { id: 'physics',  name: 'Physics',         redisKey: 'physics',  difficulty, questionCount: count },
      { id: 'chemistry',name: 'Chemistry',       redisKey: 'chemistry',difficulty, questionCount: count },
      { id: 'biology',  name: 'Biology',         redisKey: 'biology',  difficulty, questionCount: count },
    ] : [];
    acc[`ncert:class${cls}`] = [...base, ...mid, ...senior];
    return acc;
  }, {} as Record<string, QuizTopic[]>),

  // Samacheer Class Topics — LIVE UI source for getTopics('samacheer', 'classN').
  // Do NOT re-add later literal 'samacheer:classN' keys in this object; they overwrite
  // this reduce (legacy trap removed 2026-09-04).
  // Redis key = quiz:subject:{topic.redisKey}:samacheer:class{N}
  // Dual lanes: Broad quizzes (generated) + Bookback (shaalaa). Classes 6–12 expose
  // History / Geography / Civics & Polity separately (not a single Social→history row).
  ...[6,7,8,9,10,11,12].reduce((acc, cls) => {
    const difficulty: 'easy' | 'medium' | 'hard' = cls <= 8 ? 'easy' : cls <= 10 ? 'medium' : 'hard';
    const count = cls <= 8 ? 30 : cls <= 10 ? 40 : 50;
    // Base subjects present in all classes 6-12 (science excluded for 11-12 — they have physics/chem/bio)
    const base = [
      { id: 'tamil',    name: 'Tamil',           icon: 'book',          redisKey: `tamil`,     difficulty, questionCount: count },
      { id: 'english',  name: 'English',         icon: 'language',      redisKey: `english`,   difficulty, questionCount: count },
      { id: 'maths',    name: 'Mathematics',     icon: 'calculator',    redisKey: `maths`,     difficulty, questionCount: count },
      ...(cls <= 10 ? [{ id: 'science', name: 'Science', icon: 'flask', redisKey: `science`, difficulty, questionCount: count }] : []),
      { id: 'history',  name: 'History',         icon: 'monument',      redisKey: `history`,   difficulty, questionCount: count },
      { id: 'geography',name: 'Geography',       icon: 'globe-asia',    redisKey: `geography`, difficulty, questionCount: count },
      { id: 'polity',   name: 'Civics & Polity', icon: 'balance-scale', redisKey: `polity`,    difficulty, questionCount: count },
    ];
    // Class 6-8: computer science
    const computer6to8 = cls <= 8 ? [
      { id: 'computer', name: 'Computer Science',icon: 'laptop',        redisKey: `computer`,  difficulty, questionCount: count },
    ] : [];
    // Class 9-10: economics + computer
    const mid = cls >= 9 && cls <= 10 ? [
      { id: 'economics',name: 'Economics',       icon: 'chart-line',    redisKey: `economics`, difficulty, questionCount: count },
      { id: 'computer', name: 'Computer Science',icon: 'laptop',        redisKey: `computer`,  difficulty, questionCount: count },
    ] : [];
    // Class 11-12: science splits into physics/chemistry/biology + economics + computer
    const senior = cls >= 11 ? [
      { id: 'physics',  name: 'Physics',         icon: 'atom',          redisKey: `physics`,   difficulty, questionCount: count },
      { id: 'chemistry',name: 'Chemistry',       icon: 'vial',          redisKey: `chemistry`, difficulty, questionCount: count },
      { id: 'biology',  name: 'Biology',         icon: 'dna',           redisKey: `biology`,   difficulty, questionCount: count },
      { id: 'economics',name: 'Economics',       icon: 'chart-line',    redisKey: `economics`, difficulty, questionCount: count },
      { id: 'computer', name: 'Computer Science',icon: 'laptop',        redisKey: `computer`,  difficulty, questionCount: count },
    ] : [];
    const generatedTopics = [...base, ...computer6to8, ...mid, ...senior].map((topic) => ({
      ...topic,
      sourceLabel: 'Broad quizzes',
      sourceType: 'generated' as const,
    }));
    const bookbackTopics = [...base, ...computer6to8, ...mid, ...senior].map((topic) => ({
      ...topic,
      id: `bookback-${topic.id}`,
      name: `${topic.name} — Bookback`,
      redisKey: topic.redisKey,
      sourceLabel: 'Bookback',
      sourceType: 'shaalaa' as const,
      comingSoon: isBookbackLaneUnavailable(cls, topic.id),
    }));
    acc[`samacheer:class${cls}`] = [...generatedTopics, ...bookbackTopics];
    return acc;
  }, {} as Record<string, QuizTopic[]>),

  // ═══════════════════════════════════════════════════════════════════
  // TNPSC
  // ═══════════════════════════════════════════════════════════════════
  'tnpsc:aptitude': [
    { id: 'number-system',    name: 'Number System',           questionCount: 20 },
    { id: 'simplification',   name: 'Simplification & BODMAS', questionCount: 20 },
    { id: 'hcf-lcm',          name: 'HCF & LCM',              questionCount: 15 },
    { id: 'percentage',       name: 'Percentage',              questionCount: 18 },
    { id: 'ratio-proportion', name: 'Ratio & Proportion',      questionCount: 16 },
    { id: 'profit-loss',      name: 'Profit & Loss',           questionCount: 16 },
    { id: 'simple-interest',  name: 'Simple & Compound Interest', questionCount: 15 },
    { id: 'time-work',        name: 'Time & Work',             questionCount: 16 },
    { id: 'time-distance',    name: 'Time, Speed & Distance',  questionCount: 16 },
    { id: 'algebra',          name: 'Algebra',                 questionCount: 15 },
    { id: 'geometry',         name: 'Geometry & Mensuration',  questionCount: 18 },
    { id: 'data-interpretation', name: 'Data Interpretation',  questionCount: 15 },
    // Both confirmed empty in the 2026-09-01 audit; both are explicitly
    // named in TNPSC's own official Reasoning unit. Checked for reuse
    // first (per pattern established for the SSC quant gaps): Logical
    // Reasoning is generic aptitude content UPSC's CSAT already tests under
    // the same label (live-checked 400 questions); Coding & Decoding is a
    // standardized technique identical across every exam's syllabus, and
    // SSC's own General Intelligence pool for it is the richest one that
    // exists anywhere in the app (live-checked 640 questions) — reused
    // instead of UPSC's smaller 109-question RRB pool.
    { id: 'logical-reasoning',name: 'Logical Reasoning',       redisKey: 'quiz:subject:csat-quant:upsc:logical-reasoning', questionCount: 20 },
    { id: 'series',           name: 'Number & Letter Series',  questionCount: 15 },
    { id: 'coding-decoding',  name: 'Coding & Decoding',       redisKey: 'quiz:subject:reasoning:ssc:coding-decoding', questionCount: 15 },
  ],

  'tnpsc:tamil': [
    { id: 'ezhuthu-ilakkanam',name: 'எழுத்து இலக்கணம் (Phonology)', questionCount: 20 },
    { id: 'sol-ilakkanam',    name: 'சொல் இலக்கணம் (Morphology)',   questionCount: 20 },
    { id: 'porul-ilakkanam',  name: 'பொருள் இலக்கணம (Semantics)',  questionCount: 15 },
    { id: 'tolkappiyam',      name: 'தொல்காப்பியம் (Tolkappiyam)',  questionCount: 15 },
    { id: 'sangam',           name: 'சங்க இலக்கியம் (Sangam Lit.)',  questionCount: 18 },
    { id: 'thirukkural',      name: 'திருக்குறள் (Thirukkural)',     questionCount: 20 },
    { id: 'epic-literature',  name: 'காப்பியங்கள் (Epics — Silappathikaram etc.)', questionCount: 15 },
    { id: 'post-sangam',      name: 'பதினென்கீழ்க்கணக்கு',          questionCount: 12 },
    { id: 'bhakti-literature',name: 'பக்தி இலக்கியம் (Bhakti Lit.)',questionCount: 12 },
    { id: 'modern-tamil',     name: 'நவீன தமிழ் இலக்கியம்',         questionCount: 15 },
    { id: 'proverbs',         name: 'பழமொழி & மரபுத்தொடர்',         questionCount: 12 },
    { id: 'translation',      name: 'மொழிபெயர்ப்பு & பொருள்',       questionCount: 10 },
    // Added 2026-09-04: real official General Tamil syllabus audit (Group 4
    // notification) found the exam's actual paper is 100 Qs across 7 units —
    // Grammar 25, Vocabulary 15, Writing Skills 15, Technical Terms 10,
    // Reading Comprehension 15, Simple Translation 5, Literature 15 — and
    // this topic list, despite being deep on literature, had ZERO coverage
    // of Writing Skills, Technical Terms, and Reading Comprehension, and no
    // synonym/antonym vocabulary or sentence-level translation. For Group 4
    // specifically this paper is HALF the total exam and counts toward
    // merit rank, making these the highest-leverage gap in the whole app.
    { id: 'writing-skills',   name: 'எழுதும் திறன் (Writing Skills)', questionCount: 15 },
    { id: 'vocabulary-synonyms', name: 'சொல்லகராதி (Synonyms & Antonyms)', questionCount: 15 },
    { id: 'technical-terms',  name: 'கலைச் சொற்கள் (Technical Terms)', questionCount: 10 },
    { id: 'reading-comprehension', name: 'வாசித்தல் - புரிதல் (Reading Comprehension)', questionCount: 15 },
    { id: 'simple-translation', name: 'எளிய மொழிபெயர்ப்பு (Sentence Translation)', questionCount: 5 },
  ],

  'tnpsc:history': [
    { id: 'indus-valley',     name: 'Indus Valley Civilisation',    questionCount: 15 },
    { id: 'vedic-age',        name: 'Vedic Age',                    questionCount: 12 },
    { id: 'jainism-buddhism', name: 'Jainism & Buddhism',          questionCount: 15 },
    { id: 'mauryan',          name: 'Mauryan Empire',               questionCount: 15 },
    { id: 'gupta-post-gupta', name: 'Gupta & Post-Gupta Period',   questionCount: 14 },
    { id: 'medieval-india',   name: 'Medieval India (Delhi Sultanate)', questionCount: 15 },
    { id: 'mughal',           name: 'Mughal Empire',                questionCount: 16 },
    { id: 'maratha',          name: 'Maratha & Sikh Kingdoms',      questionCount: 12 },
    { id: 'british-rule',     name: 'British Rule & Administration',questionCount: 18 },
    { id: 'freedom-struggle', name: 'Indian Freedom Struggle',      questionCount: 22 },
    { id: 'post-independence',name: 'Post-Independence India',      questionCount: 15 },
    { id: 'tamil-history',    name: 'Tamil History (Sangam–Medieval)',questionCount: 18 },
    { id: 'chola-pandya',     name: 'Chola, Pandya & Chera Dynasties', questionCount: 16 },
    { id: 'vijayanagara',     name: 'Vijayanagara & Nayak Period', questionCount: 12 },
    { id: 'art-culture',      name: 'Indian Art, Architecture & Culture', questionCount: 15 },
    { id: 'social-reform',    name: 'Social Reform Movements',      questionCount: 14 },
  ],

  'tnpsc:geography': [
    { id: 'earth-universe',   name: 'Earth & Universe',             questionCount: 12 },
    { id: 'india-physical',   name: 'India — Physical Features',   questionCount: 18 },
    { id: 'india-climate',    name: 'India — Climate & Monsoon',   questionCount: 16 },
    { id: 'india-rivers',     name: 'India — Rivers & Lakes',      questionCount: 16 },
    { id: 'india-soils',      name: 'India — Soils & Vegetation',  questionCount: 14 },
    { id: 'india-resources',  name: 'India — Natural Resources',   questionCount: 15 },
    { id: 'tn-geography',     name: 'Tamil Nadu Geography',         questionCount: 18 },
    { id: 'tn-districts',     name: 'TN Districts & Administration',questionCount: 16 },
    { id: 'world-geography',  name: 'World Geography — Continents',questionCount: 15 },
    { id: 'world-oceans',     name: 'Oceans, Seas & Straits',      questionCount: 12 },
    { id: 'transport-trade',  name: 'Transport, Trade & Tourism',  questionCount: 12 },
  ],

  'tnpsc:polity': [
    { id: 'constitution-making', name: 'Making of Indian Constitution', questionCount: 12 },
    { id: 'preamble',         name: 'Preamble & Key Features',     questionCount: 14 },
    { id: 'fundamental-rights', name: 'Fundamental Rights & Duties', questionCount: 20 },
    { id: 'dpsp',             name: 'DPSP & Amendments',           questionCount: 15 },
    { id: 'parliament',       name: 'Parliament & Central Legislature', questionCount: 18 },
    { id: 'president-pm',     name: 'President, PM & Council of Ministers', questionCount: 16 },
    { id: 'judiciary',        name: 'Supreme Court & Judiciary',   questionCount: 16 },
    { id: 'state-govt',       name: 'State Government & Legislature', questionCount: 15 },
    { id: 'local-bodies',     name: 'Local Bodies (Panchayat & Municipality)', questionCount: 15 },
    { id: 'elections',        name: 'Elections & Electoral System',questionCount: 14 },
    { id: 'governance',       name: 'Governance, RTI & Public Policy', questionCount: 12 },
    { id: 'tn-polity',        name: 'Tamil Nadu Government & Admin',questionCount: 14 },
  ],

  'tnpsc:economy': [
    { id: 'national-income',  name: 'National Income & GDP',       questionCount: 16 },
    { id: 'planning',         name: 'Planning & Five-Year Plans',  questionCount: 15 },
    { id: 'agriculture',      name: 'Agriculture & Green Revolution', questionCount: 16 },
    { id: 'industry',         name: 'Industries & Industrial Policy', questionCount: 14 },
    { id: 'banking-finance',  name: 'Banking & Financial System',  questionCount: 16 },
    { id: 'budget-taxation',  name: 'Budget, Taxation & GST',      questionCount: 15 },
    { id: 'international-trade', name: 'International Trade & WTO',questionCount: 12 },
    { id: 'poverty-welfare',  name: 'Poverty, Employment & Welfare Schemes', questionCount: 16 },
    { id: 'tn-economy',       name: 'Tamil Nadu Economy',          questionCount: 16 },
    { id: 'current-schemes',  name: 'Government Schemes & Programs',questionCount: 18 },
  ],

  'tnpsc:science': [
    { id: 'physics-motion',   name: 'Physics — Motion & Force',    questionCount: 16 },
    { id: 'physics-electricity', name: 'Physics — Electricity & Magnetism', questionCount: 16 },
    { id: 'physics-optics',   name: 'Physics — Light & Sound',     questionCount: 14 },
    { id: 'chemistry-matter', name: 'Chemistry — Matter & Atoms',  questionCount: 15 },
    { id: 'chemistry-reactions', name: 'Chemistry — Chemical Reactions', questionCount: 15 },
    { id: 'chemistry-acids',  name: 'Chemistry — Acids, Bases & Salts', questionCount: 14 },
    { id: 'biology-cells',    name: 'Biology — Cell & Life Processes', questionCount: 16 },
    { id: 'biology-human',    name: 'Biology — Human Physiology',  questionCount: 16 },
    { id: 'biology-plants',   name: 'Biology — Plant Science',     questionCount: 14 },
    { id: 'environment',      name: 'Environment & Ecology',       questionCount: 16 },
    { id: 'computer-basics',  name: 'Computer Science Basics',     questionCount: 14 },
    { id: 'science-tech',     name: 'Science in Everyday Life & Inventions', questionCount: 15 },
  ],

  'tnpsc:current': [
    { id: 'national-events',  name: 'National Current Affairs',    questionCount: 20 },
    { id: 'tn-events',        name: 'Tamil Nadu Current Affairs',  questionCount: 18 },
    { id: 'international',    name: 'International Affairs',       questionCount: 15 },
    { id: 'awards-honours',   name: 'Awards, Prizes & Honours',    questionCount: 15 },
    { id: 'sports',           name: 'Sports & Games',              questionCount: 14 },
    { id: 'science-tech-news',name: 'Science, Tech & Space News',  questionCount: 14 },
    { id: 'govt-schemes',     name: 'New Government Schemes',      questionCount: 15 },
  ],

  // ═══════════════════════════════════════════════════════════════════
  // UPSC
  // ═══════════════════════════════════════════════════════════════════
  'upsc:history': [
    { id: 'prehistoric',      name: 'Prehistoric & Indus Valley',  redisKey: 'history', questionCount: 12 },
    { id: 'ancient-kingdoms', name: 'Ancient Kingdoms & Empires',  redisKey: 'history', questionCount: 16 },
    { id: 'medieval-india',   name: 'Medieval India (Sultanate & Mughal)', redisKey: 'history', questionCount: 18 },
    { id: 'british-conquest', name: 'British Conquest & Administration', redisKey: 'history', questionCount: 16 },
    { id: '1857-revolt',      name: '1857 Revolt & Aftermath',     redisKey: 'history', questionCount: 14 },
    { id: 'national-movement',name: 'National Freedom Movement',   redisKey: 'history', questionCount: 20 },
    { id: 'gandhi-era',       name: 'Gandhi & Mass Movements',     redisKey: 'history', questionCount: 16 },
    { id: 'post-1947',        name: 'Post-Independence Consolidation', redisKey: 'history', questionCount: 14 },
    { id: 'art-culture',      name: 'Indian Art, Architecture & Music', redisKey: 'history', questionCount: 16 },
    { id: 'world-history',    name: 'World History (Revolutions, Wars)', redisKey: 'history', questionCount: 15 },
  ],

  'upsc:geography': [
    { id: 'physical-world',   name: 'World Physical Geography',    redisKey: 'geography', questionCount: 16 },
    { id: 'physical-india',   name: 'India Physical Geography',    redisKey: 'geography', questionCount: 18 },
    { id: 'climate',          name: 'Climate, Monsoon & El Niño', redisKey: 'geography', questionCount: 16 },
    { id: 'rivers-drainage',  name: 'Rivers, Drainage & Water Bodies', redisKey: 'geography', questionCount: 16 },
    { id: 'natural-resources',name: 'Natural Resources & Mining',  redisKey: 'geography', questionCount: 14 },
    { id: 'agriculture-geo',  name: 'Agriculture & Cropping Patterns', redisKey: 'geography', questionCount: 14 },
    { id: 'transport-infra',  name: 'Transport & Infrastructure',  redisKey: 'geography', questionCount: 12 },
    { id: 'population',       name: 'Population & Urbanisation',   redisKey: 'geography', questionCount: 14 },
    { id: 'environment-eco',  name: 'Environment & Ecosystems',    redisKey: 'geography', questionCount: 16 },
    { id: 'map-based',        name: 'Map-Based & Locational Facts',redisKey: 'geography', questionCount: 15 },
  ],

  'upsc:polity': [
    { id: 'constitution-features', name: 'Constitution — Features & Sources', redisKey: 'polity', questionCount: 14 },
    { id: 'fundamental-rights',    name: 'Fundamental Rights & FDs', redisKey: 'polity', questionCount: 18 },
    { id: 'dpsp',                  name: 'DPSP & Constitutional Amendments', redisKey: 'polity', questionCount: 15 },
    { id: 'parliament',            name: 'Parliament — Lok Sabha & Rajya Sabha', redisKey: 'polity', questionCount: 18 },
    { id: 'executive',             name: 'Executive — President, PM & Cabinet', redisKey: 'polity', questionCount: 16 },
    { id: 'judiciary',             name: 'Supreme Court & Judicial Review', redisKey: 'polity', questionCount: 16 },
    { id: 'federalism',            name: 'Federalism & Centre-State Relations', redisKey: 'polity', questionCount: 14 },
    { id: 'local-govt',            name: 'Local Government (73rd & 74th Amendments)', redisKey: 'polity', questionCount: 14 },
    { id: 'constitutional-bodies', name: 'Constitutional Bodies (EC, CAG, etc.)', redisKey: 'polity', questionCount: 16 },
    { id: 'int-relations',         name: 'International Relations & Organisations', redisKey: 'polity', questionCount: 15 },
  ],

  'upsc:economy': [
    { id: 'national-income',  name: 'National Income, GDP & Growth', redisKey: 'economics', questionCount: 16 },
    { id: 'money-banking',    name: 'Money, Banking & RBI Policy',  redisKey: 'economics', questionCount: 16 },
    { id: 'budget-fiscal',    name: 'Union Budget & Fiscal Policy', redisKey: 'economics', questionCount: 15 },
    { id: 'inflation',        name: 'Inflation & Monetary Policy',  redisKey: 'economics', questionCount: 14 },
    { id: 'agriculture-eco',  name: 'Agriculture & Rural Economy',  redisKey: 'economics', questionCount: 15 },
    { id: 'industry-msme',    name: 'Industry, MSME & Make in India', redisKey: 'economics', questionCount: 14 },
    { id: 'trade-balance',    name: 'Foreign Trade & Balance of Payments', redisKey: 'economics', questionCount: 14 },
    { id: 'poverty-inclusion',name: 'Poverty, Inequality & Inclusion', redisKey: 'economics', questionCount: 15 },
    { id: 'economic-reforms', name: 'Economic Reforms (1991 & Beyond)', redisKey: 'economics', questionCount: 14 },
  ],

  'upsc:science': [
    { id: 'physics',          name: 'Physics — Key Concepts',      redisKey: 'science', questionCount: 15 },
    { id: 'chemistry',        name: 'Chemistry — Elements & Reactions', redisKey: 'science', questionCount: 14 },
    { id: 'biology',          name: 'Biology — Cell to Organism',  redisKey: 'science', questionCount: 16 },
    { id: 'biotech',          name: 'Biotechnology & Genetics',    redisKey: 'science', questionCount: 14 },
    { id: 'space-tech',       name: 'Space Science & ISRO',        redisKey: 'science', questionCount: 15 },
    { id: 'defence-tech',     name: 'Defence Technology',          redisKey: 'science', questionCount: 12 },
    { id: 'energy',           name: 'Energy — Renewable & Nuclear',redisKey: 'science', questionCount: 14 },
    { id: 'disease-health',   name: 'Diseases & Public Health',    redisKey: 'science', questionCount: 14 },
  ],

  'upsc:environment': [
    { id: 'ecology-basics',   name: 'Ecology & Ecosystems',        redisKey: 'quiz:subject:environment:upsc:ecology-basics', questionCount: 16 },
    { id: 'biodiversity',     name: 'Biodiversity & Conservation', redisKey: 'quiz:subject:environment:upsc:biodiversity', questionCount: 16 },
    { id: 'climate-change',   name: 'Climate Change & Agreements', redisKey: 'quiz:subject:environment:upsc:climate-change', questionCount: 15 },
    { id: 'pollution',        name: 'Pollution & Waste Management',redisKey: 'quiz:subject:environment:upsc:pollution', questionCount: 14 },
    { id: 'protected-areas',  name: 'National Parks & Sanctuaries',redisKey: 'quiz:subject:environment:upsc:protected-areas', questionCount: 14 },
    { id: 'env-laws',         name: 'Environmental Laws & Conventions', redisKey: 'quiz:subject:environment:upsc:env-laws', questionCount: 13 },
  ],

  'upsc:csat-quant': [
    { id: 'number-system',    name: 'Number System & Simplification', redisKey: 'csat-quant', questionCount: 18 },
    { id: 'percentage',       name: 'Percentage, Profit & Loss',    redisKey: 'csat-quant', questionCount: 16 },
    { id: 'time-work',        name: 'Time, Work & Pipes',           redisKey: 'csat-quant', questionCount: 15 },
    { id: 'speed-distance',   name: 'Speed, Distance & Trains',     redisKey: 'csat-quant', questionCount: 15 },
    { id: 'data-sufficiency', name: 'Data Interpretation & Sufficiency', redisKey: 'csat-quant', questionCount: 15 },
    { id: 'logical-reasoning',name: 'Analytical & Logical Reasoning', redisKey: 'csat-quant', questionCount: 20 },
  ],

  'upsc:csat-english': [
    { id: 'comprehension',    name: 'Reading Comprehension',        redisKey: 'csat-english', questionCount: 20 },
    { id: 'logical-deduction',name: 'Logical Deduction & Critical Reasoning', redisKey: 'csat-english', questionCount: 18 },
  ],

  // Reuses the real, already-classified current-affairs content (same source
  // pool and classification as TNPSC's Current Affairs — genuine dated
  // events, not exam-specific in substance) via full bare-key overrides.
  'upsc:current': [
    { id: 'national-events',  name: 'National Current Affairs',    redisKey: 'quiz:subject:current_affairs', questionCount: 20 },
    { id: 'international',    name: 'International Affairs',       redisKey: 'quiz:subject:current_affairs',    questionCount: 20 },
    { id: 'sports',           name: 'Sports & Games',               redisKey: 'quiz:subject:current_affairs',           questionCount: 15 },
    { id: 'science-tech-news',name: 'Science, Tech & Space News',  redisKey: 'quiz:subject:current_affairs',questionCount: 15 },
    { id: 'govt-schemes',     name: 'Government Schemes & Policy', redisKey: 'quiz:subject:current_affairs',     questionCount: 15 },
  ],

  // ═══════════════════════════════════════════════════════════════════
  // SSC
  // ═══════════════════════════════════════════════════════════════════
  'ssc:quant': [
    { id: 'number-system',    name: 'Number System',               questionCount: 18 },
    { id: 'percentage',       name: 'Percentage',                  questionCount: 16 },
    { id: 'profit-loss',      name: 'Profit & Loss',               questionCount: 16 },
    // These 4 topics were confirmed empty in the 2026-09-01 audit. Checked
    // whether UPSC's CSAT quant had equivalent named topics to reuse — it
    // doesn't (CSAT is deliberately basic/qualifying-level; no trigonometry,
    // algebra or ratio/proportion topics exist there at all). TNPSC's
    // Aptitude section does have real, well-populated, exam-agnostic pools
    // for 2 of these 3 concepts (live-checked: ratio-proportion 1393,
    // algebra 1963, data-interpretation 1962) — reused via bare-key
    // overrides. Trigonometry has no populated pool anywhere in the app to
    // reuse; it stays genuinely empty (auto-gated "Coming soon") until
    // real content exists for it.
    { id: 'ratio-proportion', name: 'Ratio, Proportion & Mixture', redisKey: 'quiz:subject:maths:tnpsc:ratio-proportion', questionCount: 15 },
    { id: 'si-ci',            name: 'Simple & Compound Interest',  questionCount: 15 },
    { id: 'time-work',        name: 'Time & Work',                 questionCount: 15 },
    { id: 'speed-distance',   name: 'Speed, Distance & Trains',    questionCount: 15 },
    { id: 'geometry',         name: 'Geometry & Mensuration',      questionCount: 18 },
    { id: 'trigonometry',     name: 'Trigonometry',                questionCount: 15 },
    { id: 'algebra',          name: 'Algebra',                     redisKey: 'quiz:subject:maths:tnpsc:algebra', questionCount: 16 },
    // Partial match, not exact: this reuses TNPSC's "Data Interpretation"
    // pool, which covers the DI half of "Statistics & DI" honestly but has
    // no dedicated statistics-theory content. Better than empty, not a full
    // topical match — flagged here so it isn't mistaken for one later.
    { id: 'statistics',       name: 'Statistics & DI',             redisKey: 'quiz:subject:maths:tnpsc:data-interpretation', questionCount: 14 },
    { id: 'average',          name: 'Average',                     questionCount: 20 },
  ],

  'ssc:reasoning': [
    { id: 'analogy',          name: 'Analogy',                     questionCount: 16 },
    { id: 'classification',   name: 'Classification / Odd One Out', questionCount: 18 },
    { id: 'series',           name: 'Series (Number & Letter)',     questionCount: 16 },
    { id: 'coding-decoding',  name: 'Coding & Decoding',           questionCount: 16 },
    { id: 'blood-relations',  name: 'Blood Relations',             questionCount: 14 },
    { id: 'direction-sense',  name: 'Direction & Distance',        questionCount: 14 },
    { id: 'syllogism',        name: 'Syllogism',                   questionCount: 15 },
    { id: 'matrix-puzzle',    name: 'Matrix & Puzzles',            questionCount: 14 },
    { id: 'venn-diagram',     name: 'Venn Diagrams',               questionCount: 12 },
    { id: 'non-verbal',       name: 'Non-Verbal Reasoning',        questionCount: 16 },
  ],

  'ssc:english': [
    { id: 'synonyms-antonyms',name: 'Synonyms & Antonyms',         questionCount: 20 },
    { id: 'vocabulary',       name: 'Vocabulary & Idioms',         questionCount: 18 },
    { id: 'grammar',          name: 'Grammar (Parts of Speech)',   questionCount: 18 },
    { id: 'sentence-correction', name: 'Sentence Correction',      questionCount: 18 },
    { id: 'fill-blanks',      name: 'Fill in the Blanks',          questionCount: 16 },
    { id: 'comprehension',    name: 'Reading Comprehension',       questionCount: 15 },
    { id: 'cloze-test',       name: 'Cloze Test',                  questionCount: 14 },
    { id: 'one-word',         name: 'One-Word Substitution',       questionCount: 16 },
  ],

  'ssc:history': [
    { id: 'ancient',          name: 'Ancient India',               questionCount: 16 },
    { id: 'medieval',         name: 'Medieval India',              questionCount: 16 },
    { id: 'modern',           name: 'Modern India & Freedom',      questionCount: 18 },
    { id: 'world',            name: 'World History',               questionCount: 14 },
  ],

  'ssc:geography': [
    { id: 'india-geo',        name: 'India Geography',             questionCount: 18 },
    { id: 'world-geo',        name: 'World Geography',             questionCount: 16 },
    { id: 'environment',      name: 'Environment & Ecology',       questionCount: 14 },
  ],

  'ssc:polity': [
    { id: 'constitution',     name: 'Constitution & Polity',       questionCount: 20 },
    { id: 'governance',       name: 'Governance & Public Policy',  questionCount: 15 },
    { id: 'current-gk',       name: 'Static GK',                  questionCount: 18 },
  ],

  'ssc:science': [
    { id: 'physics',          name: 'Physics',                     questionCount: 18 },
    { id: 'chemistry',        name: 'Chemistry',                   questionCount: 18 },
    { id: 'biology',          name: 'Biology',                     questionCount: 18 },
    { id: 'science-tech',     name: 'Science & Technology',        questionCount: 14 },
  ],

  'ssc:economy': [
    { id: 'economy',          name: 'Economy & Finance',           questionCount: 18 },
    { id: 'banking',          name: 'Banking & RBI',               questionCount: 14 },
  ],


  // Tier-2 Computer Knowledge (Paper-I Section-III) — unlocked 2026-09-05 via mega-pool
  'ssc:computer': [
    { id: 'basics',           name: 'Computer Basics (CPU/Memory/I-O)', redisKey: 'quiz:subject:computer', questionCount: 16 },
    { id: 'software-office',  name: 'OS & MS Office',                   redisKey: 'quiz:subject:computer', questionCount: 14 },
    { id: 'internet-email',   name: 'Internet, Email & e-Banking',     redisKey: 'quiz:subject:computer', questionCount: 14 },
    { id: 'network-cyber',    name: 'Networking & Cyber Security',     redisKey: 'quiz:subject:computer', questionCount: 14 },
  ],

  // ═══════════════════════════════════════════════════════════════════
  // Banking
  // ═══════════════════════════════════════════════════════════════════
  'banking:quant': [
    { id: 'number-system',    name: 'Number System',               questionCount: 16 },
    { id: 'percentage',       name: 'Percentage & Profit-Loss',    questionCount: 16 },
    { id: 'si-ci',            name: 'Simple & Compound Interest',  questionCount: 16 },
    { id: 'time-work',        name: 'Time, Work & Pipes',          questionCount: 15 },
    { id: 'speed-distance',   name: 'Speed, Distance & Boats',     questionCount: 15 },
    { id: 'di',               name: 'Data Interpretation',         redisKey: 'quiz:subject:maths:tnpsc:data-interpretation', questionCount: 18 },
    { id: 'quadratic',        name: 'Quadratic Equations',         questionCount: 14 },
    { id: 'probability',      name: 'Probability & Permutations',  questionCount: 14 },
  ],

  'banking:reasoning': [
    { id: 'puzzles-seating',  name: 'Puzzles & Seating Arrangement', questionCount: 20 },
    { id: 'syllogism',        name: 'Syllogism',                   questionCount: 15 },
    { id: 'inequality',       name: 'Inequality',                  questionCount: 14 },
    { id: 'coding-decoding',  name: 'Coding & Decoding',           questionCount: 14 },
    { id: 'blood-direction',  name: 'Blood Relations & Direction', questionCount: 14 },
    { id: 'critical-reasoning', name: 'Critical Reasoning',        questionCount: 15 },
  ],

  'banking:english': [
    { id: 'reading-comp',     name: 'Reading Comprehension',       questionCount: 18 },
    { id: 'error-correction', name: 'Error Spotting & Correction', questionCount: 16 },
    { id: 'fill-blanks',      name: 'Fill in the Blanks',          questionCount: 16 },
    { id: 'para-jumbles',     name: 'Para Jumbles',                questionCount: 14 },
    { id: 'cloze-test',       name: 'Cloze Test',                  questionCount: 14 },
    { id: 'vocabulary',       name: 'Vocabulary & Idioms',         questionCount: 15 },
  ],

  'banking:general-aware': [
    { id: 'banking-basics',   name: 'Banking Fundamentals & RBI', questionCount: 20 },
    { id: 'financial-market', name: 'Financial Markets & SEBI',   questionCount: 16 },
    { id: 'govt-schemes',     name: 'Government Banking Schemes',  questionCount: 16 },
    { id: 'current-affairs',  name: 'Current Affairs — Banking',  questionCount: 18 },
    { id: 'static-gk',       name: 'Static GK (Capitals, HQs)',   questionCount: 15 },
  ],

  'banking:computer': [
    { id: 'basics',         name: 'Computer Fundamentals',       redisKey: 'quiz:subject:computer', questionCount: 16 },
    { id: 'ms-office',      name: 'MS Office & Internet',        redisKey: 'quiz:subject:computer', questionCount: 14 },
    { id: 'banking-tech',   name: 'Banking Technology & Security', redisKey: 'quiz:subject:computer', questionCount: 14 },
  ],

  'banking:polity': [
    { id: 'economy',          name: 'Indian Economy & Budget',     questionCount: 16 },
    { id: 'constitution',     name: 'Polity & Constitution',       questionCount: 14 },
  ],

  // ═══════════════════════════════════════════════════════════════════
  // RRB
  // ═══════════════════════════════════════════════════════════════════
  'rrb:maths': [
    { id: 'number-system',    name: 'Number System',               questionCount: 16 },
    { id: 'arithmetic',       name: 'Arithmetic (%, Profit, SI/CI)', questionCount: 18 },
    { id: 'geometry',         name: 'Geometry & Mensuration',      questionCount: 16 },
    { id: 'time-work',        name: 'Time, Work & Speed',          questionCount: 15 },
    { id: 'algebra',          name: 'Algebra & Trigonometry',      questionCount: 15 },
    { id: 'statistics',       name: 'Statistics & DI',             questionCount: 14 },
  ],

  'rrb:reasoning': [
    { id: 'analogy',          name: 'Analogy & Classification',    questionCount: 15 },
    { id: 'series',           name: 'Number & Alphabet Series',    questionCount: 15 },
    { id: 'coding',           name: 'Coding & Decoding',           questionCount: 14 },
    { id: 'direction',        name: 'Direction & Distance',        questionCount: 14 },
    { id: 'non-verbal',       name: 'Non-Verbal Reasoning',        questionCount: 15 },
  ],

  'rrb:science': [
    { id: 'physics',          name: 'Physics',                     questionCount: 18 },
    { id: 'chemistry',        name: 'Chemistry',                   questionCount: 16 },
    { id: 'biology',          name: 'Biology & Health',            questionCount: 16 },
    { id: 'env-science',      name: 'Environmental Science',       questionCount: 14 },
  ],

  'rrb:general-aware': [
    // History/Geography route to their own real, well-populated pools instead
    // of General Awareness's default 'current_affairs' pool — those topics
    // are not current-affairs content at all.
    { id: 'history',          name: 'History & Culture',           questionCount: 16, redisKey: 'quiz:subject:history' },
    { id: 'geography',        name: 'Geography',                   questionCount: 15, redisKey: 'quiz:subject:geography' },
    { id: 'current-affairs',  name: 'Current Affairs',             questionCount: 18 },
    { id: 'sports-awards',    name: 'Sports, Awards & Schemes',    questionCount: 15 },
  ],

  'rrb:polity': [
    { id: 'polity',           name: 'Polity & Constitution',       questionCount: 16 },
    { id: 'economy',          name: 'Economy & Development',       questionCount: 14 },
  ],

  // ═══════════════════════════════════════════════════════════════════
  // Samacheer Kalvi — Subject-based (new navigation structure)
  // ═══════════════════════════════════════════════════════════════════
  'samacheer:tamil': [
    { id: 'class6',  name: 'Tamil — Class 6',  redisKey: 'tamil', difficulty: 'easy',   questionCount: 30 },
    { id: 'class7',  name: 'Tamil — Class 7',  redisKey: 'tamil', difficulty: 'easy',   questionCount: 30 },
    { id: 'class8',  name: 'Tamil — Class 8',  redisKey: 'tamil', difficulty: 'easy',   questionCount: 30 },
    { id: 'class9',  name: 'Tamil — Class 9',  redisKey: 'tamil', difficulty: 'medium', questionCount: 40 },
    { id: 'class10', name: 'Tamil — Class 10', redisKey: 'tamil', difficulty: 'medium', questionCount: 40 },
    { id: 'class11', name: 'Tamil — Class 11', redisKey: 'tamil', difficulty: 'hard',   questionCount: 50 },
    { id: 'class12', name: 'Tamil — Class 12', redisKey: 'tamil', difficulty: 'hard',   questionCount: 50 },
  ],
  'samacheer:english': [
    { id: 'class6',  name: 'English — Class 6',  redisKey: 'english', difficulty: 'easy',   questionCount: 30 },
    { id: 'class7',  name: 'English — Class 7',  redisKey: 'english', difficulty: 'easy',   questionCount: 30 },
    { id: 'class8',  name: 'English — Class 8',  redisKey: 'english', difficulty: 'easy',   questionCount: 30 },
    { id: 'class9',  name: 'English — Class 9',  redisKey: 'english', difficulty: 'medium', questionCount: 40 },
    { id: 'class10', name: 'English — Class 10', redisKey: 'english', difficulty: 'medium', questionCount: 40 },
    { id: 'class11', name: 'English — Class 11', redisKey: 'english', difficulty: 'hard',   questionCount: 50 },
    { id: 'class12', name: 'English — Class 12', redisKey: 'english', difficulty: 'hard',   questionCount: 50 },
  ],
  'samacheer:maths': [
    { id: 'class6',  name: 'Mathematics — Class 6',  redisKey: 'maths', difficulty: 'easy',   questionCount: 30 },
    { id: 'class7',  name: 'Mathematics — Class 7',  redisKey: 'maths', difficulty: 'easy',   questionCount: 30 },
    { id: 'class8',  name: 'Mathematics — Class 8',  redisKey: 'maths', difficulty: 'easy',   questionCount: 30 },
    { id: 'class9',  name: 'Mathematics — Class 9',  redisKey: 'maths', difficulty: 'medium', questionCount: 40 },
    { id: 'class10', name: 'Mathematics — Class 10', redisKey: 'maths', difficulty: 'medium', questionCount: 40 },
    { id: 'class11', name: 'Mathematics — Class 11', redisKey: 'maths', difficulty: 'hard',   questionCount: 50 },
    { id: 'class12', name: 'Mathematics — Class 12', redisKey: 'maths', difficulty: 'hard',   questionCount: 50 },
  ],
  'samacheer:science': [
    { id: 'class6',  name: 'Science — Class 6',  redisKey: 'science', difficulty: 'easy',   questionCount: 30 },
    { id: 'class7',  name: 'Science — Class 7',  redisKey: 'science', difficulty: 'easy',   questionCount: 30 },
    { id: 'class8',  name: 'Science — Class 8',  redisKey: 'science', difficulty: 'easy',   questionCount: 30 },
    { id: 'class9',  name: 'Science — Class 9',  redisKey: 'science', difficulty: 'medium', questionCount: 40 },
    { id: 'class10', name: 'Science — Class 10', redisKey: 'science', difficulty: 'medium', questionCount: 40 },
  ],
  'samacheer:physics': [
    { id: 'class11', name: 'Physics — Class 11', redisKey: 'physics', difficulty: 'hard', questionCount: 50 },
    { id: 'class12', name: 'Physics — Class 12', redisKey: 'physics', difficulty: 'hard', questionCount: 50 },
  ],
  'samacheer:chemistry': [
    { id: 'class11', name: 'Chemistry — Class 11', redisKey: 'chemistry', difficulty: 'hard', questionCount: 50 },
    { id: 'class12', name: 'Chemistry — Class 12', redisKey: 'chemistry', difficulty: 'hard', questionCount: 50 },
  ],
  'samacheer:biology': [
    { id: 'class11', name: 'Biology — Class 11', redisKey: 'biology', difficulty: 'hard', questionCount: 50 },
    { id: 'class12', name: 'Biology — Class 12', redisKey: 'biology', difficulty: 'hard', questionCount: 50 },
  ],
  'samacheer:history': [
    { id: 'class6',  name: 'History & Civics — Class 6',  redisKey: 'history', difficulty: 'easy',   questionCount: 30 },
    { id: 'class7',  name: 'History & Civics — Class 7',  redisKey: 'history', difficulty: 'easy',   questionCount: 30 },
    { id: 'class8',  name: 'History & Civics — Class 8',  redisKey: 'history', difficulty: 'easy',   questionCount: 30 },
    { id: 'class9',  name: 'History & Civics — Class 9',  redisKey: 'history', difficulty: 'medium', questionCount: 40 },
    { id: 'class10', name: 'History & Civics — Class 10', redisKey: 'history', difficulty: 'medium', questionCount: 40 },
    { id: 'class11', name: 'History — Class 11',          redisKey: 'history', difficulty: 'hard',   questionCount: 50 },
    { id: 'class12', name: 'History — Class 12',          redisKey: 'history', difficulty: 'hard',   questionCount: 50 },
  ],
  'samacheer:geography': [
    { id: 'class6',  name: 'Geography — Class 6',  redisKey: 'geography', difficulty: 'easy',   questionCount: 30 },
    { id: 'class7',  name: 'Geography — Class 7',  redisKey: 'geography', difficulty: 'easy',   questionCount: 30 },
    { id: 'class8',  name: 'Geography — Class 8',  redisKey: 'geography', difficulty: 'easy',   questionCount: 30 },
    { id: 'class9',  name: 'Geography — Class 9',  redisKey: 'geography', difficulty: 'medium', questionCount: 40 },
    { id: 'class10', name: 'Geography — Class 10', redisKey: 'geography', difficulty: 'medium', questionCount: 40 },
    { id: 'class11', name: 'Geography — Class 11', redisKey: 'geography', difficulty: 'hard',   questionCount: 50 },
    { id: 'class12', name: 'Geography — Class 12', redisKey: 'geography', difficulty: 'hard',   questionCount: 50 },
  ],
  'samacheer:polity': [
    { id: 'class6',  name: 'Civics — Class 6',             redisKey: 'polity', difficulty: 'easy',   questionCount: 30 },
    { id: 'class7',  name: 'Civics — Class 7',             redisKey: 'polity', difficulty: 'easy',   questionCount: 30 },
    { id: 'class8',  name: 'Civics — Class 8',             redisKey: 'polity', difficulty: 'easy',   questionCount: 30 },
    { id: 'class9',  name: 'Civics — Class 9',             redisKey: 'polity', difficulty: 'medium', questionCount: 40 },
    { id: 'class10', name: 'Civics — Class 10',            redisKey: 'polity', difficulty: 'medium', questionCount: 40 },
    { id: 'class11', name: 'Political Science — Class 11', redisKey: 'polity', difficulty: 'hard',   questionCount: 50 },
    { id: 'class12', name: 'Political Science — Class 12', redisKey: 'polity', difficulty: 'hard',   questionCount: 50 },
  ],
  'samacheer:economics': [
    { id: 'class11', name: 'Economics — Class 11', redisKey: 'economics', difficulty: 'hard', questionCount: 50 },
    { id: 'class12', name: 'Economics — Class 12', redisKey: 'economics', difficulty: 'hard', questionCount: 50 },
  ],
  'samacheer:computer': [
    { id: 'class6',  name: 'Computer Science — Class 6',  redisKey: 'computer', difficulty: 'easy',   questionCount: 30 },
    { id: 'class7',  name: 'Computer Science — Class 7',  redisKey: 'computer', difficulty: 'easy',   questionCount: 30 },
    { id: 'class8',  name: 'Computer Science — Class 8',  redisKey: 'computer', difficulty: 'easy',   questionCount: 30 },
    { id: 'class9',  name: 'Computer Science — Class 9',  redisKey: 'computer', difficulty: 'medium', questionCount: 40 },
    { id: 'class10', name: 'Computer Science — Class 10', redisKey: 'computer', difficulty: 'medium', questionCount: 40 },
    { id: 'class11', name: 'Computer Science — Class 11', redisKey: 'computer', difficulty: 'hard',   questionCount: 50 },
    { id: 'class12', name: 'Computer Science — Class 12', redisKey: 'computer', difficulty: 'hard',   questionCount: 50 },
  ],

  // Samacheer class topics: ONLY the reduce above (`samacheer:class${N}`) is live.
  // It exposes Broad quizzes + Bookback (shaalaa) lanes and splits History /
  // Geography / Civics & Polity for every class (no single Social→history bucket).
  // A former legacy class6–12 list lived here and OVERWROTE that reduce — removed
  // 2026-09-04 so getTopics('samacheer', 'classN') returns the dual-pack maps.

};

const TTL_NAV = 3600;

// ── Question normaliser ────────────────────────────────────────────────────
function normaliseQuestion(raw: any): RedisQuestion | null {
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    const question = parsed.question_text || parsed.question || parsed.prompt || parsed.passage;
    if (!question) return null;
    const qtype = (parsed.question_type || parsed.type || '') as string;

    // Synthesize options for match questions from right column so they survive the renderer filter
    let options: string[] | undefined = Array.isArray(parsed.options) ? parsed.options : undefined;
    if (!options && qtype === 'match' && Array.isArray(parsed.pairs)) {
      const rights = (parsed.pairs as any[])
        .map((p) => p.right || p.match || p.b || p.value || '')
        .filter(Boolean) as string[];
      if (rights.length >= 2) options = rights;
    }

    // Content-generation defect: a large share of stored MCQ items always
    // put the correct answer at option A (hub-wide audit: index 0 = ~40% of
    // answers vs. an unbiased ~25%, with many topic keys at literally 100%).
    // Deterministically re-shuffle each question's options (seeded by its
    // own text, so the same question always renders the same way) and remap
    // the answer index to match, rather than serving the stored order as-is.
    let rawAnswerIndex: number | undefined =
      typeof parsed.correct_answer === 'number'
        ? parsed.correct_answer
        : typeof parsed.answer_index === 'number'
          ? parsed.answer_index
          : undefined;
    if (
      options &&
      options.length >= 2 &&
      (!qtype || /mcq/i.test(qtype)) &&
      typeof rawAnswerIndex === 'number' &&
      rawAnswerIndex >= 0 &&
      rawAnswerIndex < options.length
    ) {
      const shuffled = shuffleOptionsSeeded(options, rawAnswerIndex, question);
      options = shuffled.options;
      rawAnswerIndex = shuffled.answerIndex;
    }

    const __norm = {
      id: parsed.id || parsed.question_id,
      question,
      question_text: parsed.question_text,
      prompt: parsed.prompt,
      question_type: (qtype as import('./quizQuestionTypes').QuizQuestionType) || undefined,
      options,
      answer_index: rawAnswerIndex,
      answer_key: Array.isArray(parsed.answer_key) ? parsed.answer_key : undefined,
      explanation: parsed.explanation || '',
      difficulty: parsed.difficulty,
      statements: Array.isArray(parsed.statements) ? parsed.statements : undefined,
      assertion: parsed.assertion ? String(parsed.assertion) : undefined,
      reason: parsed.reason ? String(parsed.reason) : undefined,
      pairs: Array.isArray(parsed.pairs) ? parsed.pairs : undefined,
      items: Array.isArray(parsed.items) ? parsed.items : undefined,
      sequence: Array.isArray(parsed.sequence) ? parsed.sequence : undefined,
      blank_answer: parsed.blank_answer,
      answer_text: parsed.answer_text,
      passage: parsed.passage,
      media: parsed.media,
      source: parsed.source,
      source_tier: parsed.source_tier,
      source_type: parsed.source_type,
      lesson_id: parsed.lesson_id,
      chapter: parsed.chapter,
      subject: parsed.subject,
      class: parsed.class,
      exam_types: Array.isArray(parsed.exam_types) ? parsed.exam_types : undefined,
    };;
      const __cid = canonicalQuestionId(__norm as any);
      __norm.id = __cid;
      (__norm as any).question_id = __cid;
      if (!(__norm as any).trust_status) (__norm as any).trust_status = 'legacy_unverified';
      return __norm;
  } catch {
    return null;
  }
}

function shuffle<T>(arr: T[]): T[] {
  return [...arr].sort(() => Math.random() - 0.5);
}

// Deterministic (seeded by the question text) Fisher-Yates shuffle of a
// question's options, remapping answerIndex to the correct option's new
// position. Deterministic so a given question always renders the same way
// (no flicker between re-fetches of the same item) while still breaking the
// hub-wide "correct answer defaults to option A" content bias.
function seededRng(seedStr: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  let state = h >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleOptionsSeeded(
  options: string[],
  answerIndex: number,
  seedText: string
): { options: string[]; answerIndex: number } {
  const rng = seededRng(String(seedText || ''));
  const indices = options.map((_, i) => i);
  for (let i = indices.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [indices[i], indices[j]] = [indices[j], indices[i]];
  }
  const newOptions = indices.map((i) => options[i]);
  const newAnswerIndex = indices.indexOf(answerIndex);
  return { options: newOptions, answerIndex: newAnswerIndex };
}

function isObviousMetaJunk(q: RedisQuestion): boolean {
  const text = String(q.question || q.question_text || q.prompt || q.passage || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
  if (!text) return true;
  const patterns = [
    /(^|\b)(textbook|booklet|publication|publisher|author|preface|foreword|introduction|index|glossary|appendix|answer key|answers?)(\b|$)/i,
    /\b(concept map|qr code|scan the qr|camera detects|back cover|inside cover|title page|cover page)\b/i,
    /\b(our textbook|this textbook|textbook page|textbook chapter|this chapter contains)\b/i,
    // 2026-09-04: Samacheer OCR/meta stems (syllabus packaging, term books, passage prompts)
    /\b(new syllabus|syllabus is published|pattern in which.*syllabus)\b/i,
    /\b(first term|second term|third term)\b.*\b(book|textbook|science book)\b/i,
    /\b(science book for the first time|book for the first time)\b/i,
    /\b(given passage|this passage|provided textbook|provided textbook passage|textbook passage)\b/i,
    /\b(publication under which|under which the textbook is published)\b/i,
    /\b(main topic of (the )?(provided|given) (textbook )?passage)\b/i,
  ];
  return patterns.some((pattern) => pattern.test(text));
}


function isPlayableQuizQuestion(q: RedisQuestion): boolean {
  const type = String(q.question_type || (q as any).type || '').toLowerCase();
  const text = String(q.question || q.question_text || q.prompt || '');
  const pairs = Array.isArray((q as any).pairs) ? (q as any).pairs : [];
  if (type === 'match' || pairs.length >= 2) {
    return pairs.length >= 2 && pairs.length <= 6;
  }
  if (type === 'sequence' || Array.isArray((q as any).sequence) || Array.isArray((q as any).items)) {
    const n = Array.isArray((q as any).sequence)
      ? (q as any).sequence.length
      : ((q as any).items || []).length;
    return n >= 2 && n <= 8;
  }
  if (/answer in brief|one line|short\/brief|short answer|\bexplain\b/.test(type)) {
    return false;
  }
  const opts = Array.isArray(q.options) ? q.options.map((o) => String(o ?? '')) : [];
  if (/explain\.?\s*$/i.test(text.trim()) && opts.length < 4) return false;
  if (opts.length < 2) return false;
  const norm = opts.map((o) => o.trim().toLowerCase());
  if (opts.length === 2) {
    return norm.includes('true') && norm.includes('false');
  }
  if (opts.length < 4) return false;
  const longCount = opts.filter((o) => o.length > 160).length;
  if (longCount >= 2) return false;
  return true;
}

/** Stricter gate for Bookback/Shaalaa: only exam-style MCQs with short options.
 *  Shaalaa often packs Long Answer / Numerical / Explain stems with solution-dump
 *  "options" — those must not reach the player. */
function isPlayableBookbackQuestion(q: RedisQuestion): boolean {
  if (!isPlayableQuizQuestion(q)) return false;
  const type = String(q.question_type || (q as any).type || '').toLowerCase();
  const pairs = Array.isArray((q as any).pairs) ? (q as any).pairs : [];
  if (type.includes('match') || pairs.length >= 2) {
    return pairs.length >= 2 && pairs.length <= 6;
  }
  if (
    type &&
    !/\bmcq\b|multiple\s*choice|true\s*\/?\s*false/.test(type) &&
    /(long answer|very long|short\/?brief|one line|answer in brief|explain|numerical|derivation|definition|theorem|diagram|fill in the blank)/.test(
      type,
    )
  ) {
    return false;
  }
  const opts = Array.isArray(q.options) ? q.options.map((o) => String(o ?? '').trim()) : [];
  if (opts.length < 4) {
    const norm = opts.map((o) => o.toLowerCase());
    return opts.length === 2 && norm.includes('true') && norm.includes('false');
  }
  if (opts.some((o) => o.length > 220)) return false;
  const longCount = opts.filter((o) => o.length > 110).length;
  if (longCount >= 2) return false;
  const avg = opts.reduce((sum, o) => sum + o.length, 0) / opts.length;
  if (avg > 90) return false;
  return true;
}

function isBookbackProvenance(q: RedisQuestion): boolean {
  const tier = String(q.source_tier || '').toLowerCase();
  const type = String(q.source_type || '').toLowerCase();
  const schema = String((q as any).source_schema || '').toLowerCase();
  const source = String((q as any).source || '').toLowerCase();
  const schemaVersion = String((q as any).schema_version || '').toLowerCase();
  if (tier.includes('bookback')) return true;
  if (type.startsWith('bookback') || type === 'shaalaa') return true;
  if (schema.includes('shaalaa')) return true;
  if (source.includes('shaalaa')) return true;
  if (schemaVersion.includes('shaalaa')) return true;
  return false;
}

// ── Public API ────────────────────────────────────────────────────────────
/** Today's date as YYYY-MM-DD in India Standard Time — the key for the daily
 *  current-affairs cache. Matches the IST convention used across the app. */
export function getIndiaDateKey(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}


function classifyPolityPattern(q: RedisQuestion): 'stmt2' | 'stmt3' | 'stmt4' | 'ar' | 'match' | 'factual' {
  const opts = (Array.isArray(q.options) ? q.options : []).map((o) => String(o ?? '').trim());
  const stem = String(q.question || (q as any).question_text || (q as any).prompt || '');
  const qt = String(q.question_type || (q as any).type || '').toLowerCase();
  const o = opts.slice(0, 4);
  if (o.length === 4 && o[0] === '1 only' && o[1] === '2 only' && o[2] === 'Both 1 and 2') return 'stmt2';
  if (o.length === 4 && o[0] === '1 and 2 only' && o[2] === '1 and 3 only') return 'stmt3';
  if (o.length === 4 && ((o[0] === '1, 2 and 3 only' && o[3] === '1, 2, 3 and 4') || (o[0] === 'Only one' && o[1] === 'Only two'))) return 'stmt4';
  if (/assertion\s*\(?a\)?/i.test(stem) && /reason\s*\(?r\)?/i.test(stem)) return 'ar';
  if (/statement-i/i.test(stem) && /statement-ii/i.test(stem) && opts.some((x) => /explanation/i.test(x))) return 'ar';
  if (qt.includes('assertion')) return 'ar';
  if (qt.includes('match') || /match the following|list-i\b/i.test(stem)) return 'match';
  if (/statement\s*3\s*:/i.test(stem) || (/(?:^|\n)\s*3[\.\)]\s+\S/.test(stem) && /(?:^|\n)\s*1[\.\)]\s+\S/.test(stem))) {
    if (/(?:^|\n)\s*4[\.\)]\s+\S/.test(stem)) return 'stmt4';
    return 'stmt3';
  }
  if (/statement\s*1\s*:/i.test(stem) && /statement\s*2\s*:/i.test(stem)) return 'stmt2';
  return 'factual';
}

function stratifiedPolitySample(pool: RedisQuestion[], count: number): RedisQuestion[] {
  const buckets: Record<string, RedisQuestion[]> = { stmt3: [], stmt4: [], ar: [], match: [], factual: [], stmt2: [] };
  for (const q of pool) {
    const p = classifyPolityPattern(q);
    (buckets[p] || buckets.factual).push(q);
  }
  for (const k of Object.keys(buckets)) buckets[k] = shuffle(buckets[k]);
  const plan: [keyof typeof buckets, number][] = [
    ['factual', Math.max(1, Math.round(count * 0.37))],
    ['stmt3', Math.max(1, Math.round(count * 0.20))],
    ['stmt2', Math.max(1, Math.round(count * 0.15))],
    ['stmt4', Math.max(1, Math.round(count * 0.12))],
    ['ar', Math.max(1, Math.round(count * 0.08))],
    ['match', Math.max(0, Math.round(count * 0.08))],
  ];
  const picked: RedisQuestion[] = [];
  const used = new Set<string>();
  const idOf = (q: RedisQuestion) => String((q as any).id || q.question || JSON.stringify(q.options || []).slice(0, 80));
  for (const [bucket, n] of plan) {
    let take = n;
    for (const q of buckets[bucket] || []) {
      if (picked.length >= count || take <= 0) break;
      const id = idOf(q);
      if (used.has(id)) continue;
      used.add(id); picked.push(q); take -= 1;
    }
  }
  if (picked.length < count) {
    for (const q of shuffle(pool)) {
      if (picked.length >= count) break;
      const id = idOf(q);
      if (used.has(id)) continue;
      used.add(id); picked.push(q);
    }
  }
  return shuffle(picked).slice(0, count);
}

export const RedisService = {
  async ping(): Promise<boolean> {
    const r = await redisCmd<string>('PING');
    return r === 'PONG';
  },

  /** Fetch questions from quiz:subject:{redisKey} list, shuffle, return up to `count`.
   *  If `difficulty` is supplied, prefer questions matching that level (falls back to full
   *  pool when not enough filtered questions exist). */
  async getQuestions(redisKey: string, count = 15, difficulty?: string, sourceType?: string, opts?: { excludeIds?: string[] }): Promise<RedisQuestion[]> {
    const key = redisKey.startsWith('quiz:subject:') ? redisKey : `quiz:subject:${redisKey}`;
    const excludeIds = new Set((opts?.excludeIds || []).map(String).filter(Boolean));

    const llenRaw = await redisCmd<number>('LLEN', key);
    const n = typeof llenRaw === 'number' && Number.isFinite(llenRaw) ? llenRaw : 0;
    if (n <= 0) return [];

    const applyFilters = (rows: RedisQuestion[]): RedisQuestion[] => {
      let all = rows;
      all = all.filter((q) => (Array.isArray(q.options) && q.options.length >= 2) || (Array.isArray((q as any).pairs) && (q as any).pairs.length >= 2));
      all = all.filter(isPlayableQuizQuestion);
      if (key.includes(':samacheer:') || key.includes(':ncert:')) {
        if (sourceType === 'shaalaa' || sourceType === 'bookback') {
          all = all.filter(isBookbackProvenance).filter(isPlayableBookbackQuestion);
        } else {
          all = all.filter((q) => !isBookbackProvenance(q)).filter((q) => !isObviousMetaJunk(q));
        }
      }
      all = filterRelevant(all, key);
      if (excludeIds.size) all = all.filter((q) => !excludeIds.has(String(q.id || (q as any).question_id || '')));
      return all;
    };

    let pool: RedisQuestion[] = [];

    if (shouldFullScan(n)) {
      const raw = await redisCmd<string[]>('LRANGE', key, 0, -1);
      if (!raw || raw.length === 0) return [];
      pool = applyFilters(raw.map(normaliseQuestion).filter(Boolean) as RedisQuestion[]);
    } else {
      const usedIdx = new Set<number>();
      for (let round = 0; round < SAMPLE_MAX_ROUNDS && pool.length < count; round++) {
        const need = computeOversample(n, count);
        const idxs = pickUniqueRandomIndices(n, need, usedIdx);
        if (!idxs.length) break;
        idxs.forEach((i) => usedIdx.add(i));
        const raws = await redisPipeline<string>(idxs.map((i) => ['LINDEX', key, i]));
        if (!raws) break;
        const batch = applyFilters(raws.map(normaliseQuestion).filter(Boolean) as RedisQuestion[]);
        // dedupe by id within pool
        const seen = new Set(pool.map((q) => String(q.id)));
        for (const q of batch) {
          const id = String(q.id || '');
          if (id && seen.has(id)) continue;
          if (id) seen.add(id);
          pool.push(q);
        }
      }
    }

    if (difficulty) {
      const filtered = pool.filter((q) => q.difficulty === difficulty);
      if (filtered.length >= Math.min(count, 15)) pool = filtered;
    }
    if (key.includes(':polity:upsc') || key === 'quiz:subject:polity' || key.endsWith(':polity')) {
      return stratifiedPolitySample(pool, count);
    }
    return shuffle(pool).slice(0, count);
  },

  async getQuestionCount(redisKey: string): Promise<number> {
    const key = redisKey.startsWith('quiz:subject:') ? redisKey : `quiz:subject:${redisKey}`;
    const raw = await redisCmd<number>('LLEN', key);
    return typeof raw === 'number' && Number.isFinite(raw) ? raw : 0;
  },

  // Navigation data is bundled — return from defaults directly, no Redis roundtrip needed.
  async getExams(): Promise<QuizExam[]> {
    return DEFAULT_EXAMS;
  },

  async getSubjects(examId: string): Promise<QuizSubject[]> {
    const subs = DEFAULT_SUBJECTS[examId] || [];
    if (CONTAINER_EXAMS.has(examId)) return subs;
    return subs.map((s) => ({ ...s, comingSoon: !isPoolPopulated(s.redisKey) }));
  },

  async getTopics(examId: string, subjectId: string): Promise<QuizTopic[]> {
    const topics = DEFAULT_TOPICS[`${examId}:${subjectId}`] || [];
    if (CONTAINER_EXAMS.has(examId)) return topics;
    const subject = (DEFAULT_SUBJECTS[examId] || []).find((s) => s.id === subjectId);
    // Real per-topic population, not a static per-subject guess: a subject
    // being generally "populated" (e.g. tnpsc:current) doesn't mean every one
    // of its topics is (e.g. "Tamil Nadu Current Affairs" can still be
    // genuinely empty). Mirrors the exact key construction quiz-hub/index.tsx
    // uses at selection time, so "locked" here always matches "empty" there.
    const counts = await Promise.all(topics.map((t) => {
      const subjectKey = t.redisKey ?? subject?.redisKey ?? t.id;
      const key = String(subjectKey).startsWith('quiz:subject:') ? subjectKey : `${subjectKey}:${examId}:${t.id}`;
      return this.getQuestionCount(key);
    }));
    return topics.map((t, i) => ({ ...t, comingSoon: counts[i] === 0 }));
  },

  /** Static coverage audit: every surfaced (non-container) subject whose pool
   *  isn't populated yet. Pure — no network. */
  auditCoverage(): { exam: string; subject: string; key: string }[] {
    const gaps: { exam: string; subject: string; key: string }[] = [];
    for (const [examId, subs] of Object.entries(DEFAULT_SUBJECTS)) {
      if (CONTAINER_EXAMS.has(examId)) continue;
      for (const s of subs) {
        if (!isPoolPopulated(s.redisKey)) gaps.push({ exam: examId, subject: s.name, key: s.redisKey });
      }
    }
    return gaps;
  },

  async getDailyCurrentAffairs(dateStr: string): Promise<RedisQuestion[] | null> {
    const raw = await redisCmd<string>('GET', `daily:current_affairs:${dateStr}`);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as RedisQuestion[];
    } catch {
      return null;
    }
  },

  async setDailyCurrentAffairs(dateStr: string, questions: RedisQuestion[]): Promise<void> {
    const str = JSON.stringify(questions);
    // Expire in 2 days (172800 seconds) to be safe across timezones
    await redisCmdPost(['SET', `daily:current_affairs:${dateStr}`, str, 'EX', '172800']);
  }
};

export default RedisService;
