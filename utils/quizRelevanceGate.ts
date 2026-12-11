/**
 * Quiz Hub relevance gate — keep served/pushed questions on-topic for their Redis key.
 *
 * Topic id is the last segment of keys like:
 *   quiz:subject:maths:tnpsc:simplification  →  simplification
 *
 * Fail-open: unknown topics are not filtered.
 * Fail-closed for known contaminated topics: strong negative stems are dropped.
 */

export type GateQuestion = {
  question?: string;
  question_text?: string;
  prompt?: string;
  passage?: string;
  [key: string]: unknown;
};

export function questionText(q: GateQuestion): string {
  return String(q.question_text || q.question || q.prompt || q.passage || '').trim();
}

/** Last path segment after quiz:subject:… */
export function topicIdFromRedisKey(redisKey: string): string | null {
  const key = redisKey.startsWith('quiz:subject:') ? redisKey.slice('quiz:subject:'.length) : redisKey;
  const parts = key.split(':').filter(Boolean);
  if (parts.length === 0) return null;
  // school keys end with classN; topic is the subject pool (first segment) when only 3 parts: subject:exam:classN
  // competitive: subject:exam:topicId → topicId
  const last = parts[parts.length - 1];
  if (/^class\d+$/i.test(last) && parts.length >= 3) {
    // e.g. tamil:samacheer:class12 → gate on subject "tamil" (+ school meta rules)
    return parts[0];
  }
  // bookback-tamil etc.
  return last.replace(/^bookback-/, '');
}

function has(text: string, re: RegExp): boolean {
  return re.test(text);
}

function isTamilTextbookMeta(text: string): boolean {
  if (/முதல் பதிப்பு|பாடத்திட்ட|பாடநூல்|பதிப்பாகும்|வெளியிட|விலையின்றி|விலையில்/.test(text) && /ஆண்டு|பதிப்பு|பாடநூல்/.test(text)) {
    return true;
  }
  if (/textbook|publication|publisher|first edition|which year.*(book|edition)|edition.*year/i.test(text)) return true;
  return false;
}

type Profile = {
  /** If any reject matches → drop (unless allow also matches). */
  reject: RegExp[];
  /** Soft allow: if present, keep even when a weak reject fired — not used for strong rejects. */
  allow?: RegExp[];
};

const PROFILES: Record<string, Profile> = {
  simplification: {
    allow: [/simplif|bodmas|value of|find the value|[\d)]\s*[+\-×x*/÷]/i],
    reject: [
      /percent|%\s*of|percentage/i,
      /profit|loss|selling price|cost price/i,
      /simple interest|compound interest|rate of interest/i,
      /\bratio\b|a\s*:\s*b|proportion|mixture/i,
      /\baverage\b|\bmean\b|\bmode\b|\bmedian\b/i,
      /perimeter|area of|volume of|triangle|rectangle|cylinder|sphere/i,
      /\bsin\b|\bcos\b|\btan\b|θ|theta/i,
      /probability|fair coin|arranged in a row|permutation|combination/i,
      /\blog\b|natural numbers|arithmetic progression|\bAP\b|common difference|sum of first/i,
      /square root|prime number|divisible by/i,
      /\bequation\b|quadratic|polynomial|\bx\s*=/i,
    ],
  },
  'physics-optics': {
    allow: [/\blight\b|lens|mirror|reflection|refraction|optics|sound|echo|photoelectric|prism|convex|concave/i],
    reject: [
      /photosynth|chlorophyll|stomata|plant makes food|plants take in/i,
      /vitamin|periodic table|lightest element|atomic number|electron configuration/i,
      /type of energy does the sun|solar energy only/i,
      // P1 2026-09-05 WARN scrub residuals
      /ultrasound|ultrasonography|sonography/i,
      /photography|photographic|silver[- ]?based film|camera film/i,
      /\bpH\b|acids? react|active metals|seismograph/i,
    ],
  },
  'physical-world': {
    allow: [/andes|rockies|amazon|nile|sahara|alps|plate|subduction|aurora|ocean current|latitude|longitude|equator|hemisphere|tropic/i],
    reject: [/ganga|yamuna|brahmaputra|godavari|cauvery|kaveri|longest river in india|tsangpo|barren island/i],
  },
  'money-banking': {
    allow: [/\brbi\b|repo|reverse repo|crr|slr|bank rate|monetary|npa|money supply|\bm3\b|commercial bank|cash reserve/i],
    reject: [
      /\bfdi\b|\bwto\b|world trade|gini|green revolution|\bhdi\b|poverty ratio/i,
      /law of demand|law of supply|mundell-fleming|is-lm/i,
      /fiscal deficit|union budget|gst\b/i,
      // P1 2026-09-05 WARN scrub residuals
      /\bEPFO\b|Employees'? Provident Fund/i,
      /\bNIIF\b|National Investment and Infrastructure Fund|National Infrastructure and Investment Fund/i,
      /white revolution|blue revolution|five[- ]year plan|planning commission|niti aayog/i,
      /food security|\bNFSA\b|ujjwala|\bMSP\b|minimum support price|agricultural reform/i,
      /economics is defined as/i,
    ],
  },
  planning: {
    allow: [/five[- ]year plan|planning commission|niti aayog|plan period|economic planning/i],
    reject: [/\bfdi\b|gini|inequality|poverty ratio|\bhdi\b/i],
  },
  'vedic-age': {
    allow: [/vedic|rigveda|samaveda|yajurveda|atharvaveda|upanishad|brahmana/i],
    reject: [/harappa|mohenjo|indus valley|dholavira|lothal|kalibangan|great bath/i],
  },
  tamil: {
    reject: [], // handled via meta check below
  },
};

function profileForTopic(topicId: string | null): Profile | null {
  if (!topicId) return null;
  if (PROFILES[topicId]) return PROFILES[topicId];
  // aliases
  if (topicId === 'bookback-tamil') return PROFILES.tamil;
  return PROFILES[topicId] || null;
}

/**
 * Returns true when the question should NOT be served for this redis key.
 */
export function isOffTopicForRedisKey(q: GateQuestion, redisKey: string): boolean {
  const text = questionText(q);
  if (!text) return true;

  const topicId = topicIdFromRedisKey(redisKey);
  const key = redisKey.toLowerCase();

  // School Tamil / any tamil pool: drop textbook publication meta
  if (topicId === 'tamil' || key.includes(':tamil:') || /(^|:)tamil(:|$)/.test(key)) {
    if (isTamilTextbookMeta(text)) return true;
  }

  // Generic English meta junk (extends redisService isObviousMetaJunk ideas)
  if (
    /\b(textbook|booklet|publication|publisher|preface|foreword|qr code|title page|cover page|answer key)\b/i.test(
      text,
    )
  ) {
    return true;
  }

  const profile = profileForTopic(topicId);
  if (!profile) return false;

  const rejected = profile.reject.some((re) => has(text, re));
  if (!rejected) return false;
  // If it also strongly matches allow for optics/banking, still reject when reject fired —
  // rejects here are "wrong subject" signals. Keep strict.
  return true;
}

export function filterRelevant<T extends GateQuestion>(questions: T[], redisKey: string): T[] {
  return questions.filter((q) => !isOffTopicForRedisKey(q, redisKey));
}

export function scoreRelevance<T extends GateQuestion>(
  questions: T[],
  redisKey: string,
): { total: number; kept: number; rejected: number; rejectRate: number } {
  let rejected = 0;
  for (const q of questions) if (isOffTopicForRedisKey(q, redisKey)) rejected++;
  const total = questions.length;
  const kept = total - rejected;
  return { total, kept, rejected, rejectRate: total ? rejected / total : 0 };
}

/** Push-script helper: throw if reject rate on a batch is too high. */
export function assertBatchRelevant(
  questions: GateQuestion[],
  redisKey: string,
  maxRejectRate = 0.15,
): void {
  const s = scoreRelevance(questions, redisKey);
  if (s.total >= 10 && s.rejectRate > maxRejectRate) {
    throw new Error(
      `[quizRelevanceGate] batch for ${redisKey} fails relevance: ` +
        `${s.rejected}/${s.total} (${(s.rejectRate * 100).toFixed(1)}%) off-topic (max ${(maxRejectRate * 100).toFixed(0)}%)`,
    );
  }
}
