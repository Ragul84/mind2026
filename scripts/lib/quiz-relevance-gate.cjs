/**
 * CJS mirror of utils/quizRelevanceGate.ts for push/audit scripts.
 * Keep reject profiles in sync with the TS file.
 */
function questionText(q) {
  return String(q.question_text || q.question || q.prompt || q.passage || '').trim();
}

function topicIdFromRedisKey(redisKey) {
  const key = redisKey.startsWith('quiz:subject:') ? redisKey.slice('quiz:subject:'.length) : redisKey;
  const parts = key.split(':').filter(Boolean);
  if (!parts.length) return null;
  const last = parts[parts.length - 1];
  if (/^class\d+$/i.test(last) && parts.length >= 3) return parts[0];
  return last.replace(/^bookback-/, '');
}

function isTamilTextbookMeta(text) {
  if (/முதல் பதிப்பு|பாடத்திட்ட|பாடநூல்|பதிப்பாகும்|வெளியிட|விலையின்றி|விலையில்/.test(text) && /ஆண்டு|பதிப்பு|பாடநூல்/.test(text)) return true;
  if (/textbook|publication|publisher|first edition|which year.*(book|edition)|edition.*year/i.test(text)) return true;
  return false;
}

const PROFILES = {
  simplification: {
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
    reject: [
      /photosynth|chlorophyll|stomata|plant makes food|plants take in/i,
      /vitamin|periodic table|lightest element|atomic number/i,
      /type of energy does the sun/i,
    ],
  },
  'physical-world': {
    reject: [/ganga|yamuna|brahmaputra|godavari|cauvery|kaveri|longest river in india|tsangpo|barren island/i],
  },
  'money-banking': {
    reject: [
      /\bfdi\b|\bwto\b|world trade|gini|green revolution|\bhdi\b|poverty ratio/i,
      /law of demand|law of supply|mundell-fleming/i,
      /fiscal deficit|union budget|gst\b/i,
    ],
  },
  planning: {
    reject: [/\bfdi\b|gini|inequality|poverty ratio|\bhdi\b/i],
  },
  'vedic-age': {
    reject: [/harappa|mohenjo|indus valley|dholavira|lothal|kalibangan|great bath/i],
  },
  tamil: { reject: [] },
};

function isOffTopicForRedisKey(q, redisKey) {
  const text = questionText(q);
  if (!text) return true;
  const topicId = topicIdFromRedisKey(redisKey);
  const key = redisKey.toLowerCase();
  if (topicId === 'tamil' || key.includes(':tamil:') || /(^|:)tamil(:|$)/.test(key)) {
    if (isTamilTextbookMeta(text)) return true;
  }
  if (/\b(textbook|booklet|publication|publisher|preface|foreword|qr code|title page|cover page|answer key)\b/i.test(text)) {
    return true;
  }
  const profile = PROFILES[topicId] || null;
  if (!profile) return false;
  return profile.reject.some((re) => re.test(text));
}

function filterRelevant(questions, redisKey) {
  return questions.filter((q) => !isOffTopicForRedisKey(q, redisKey));
}

function scoreRelevance(questions, redisKey) {
  let rejected = 0;
  for (const q of questions) if (isOffTopicForRedisKey(q, redisKey)) rejected++;
  const total = questions.length;
  return { total, kept: total - rejected, rejected, rejectRate: total ? rejected / total : 0 };
}

function assertBatchRelevant(questions, redisKey, maxRejectRate = 0.15) {
  const s = scoreRelevance(questions, redisKey);
  if (s.total >= 10 && s.rejectRate > maxRejectRate) {
    throw new Error(
      `[quizRelevanceGate] batch for ${redisKey} fails relevance: ${s.rejected}/${s.total} (${(s.rejectRate * 100).toFixed(1)}%) off-topic`,
    );
  }
}

module.exports = {
  questionText,
  topicIdFromRedisKey,
  isOffTopicForRedisKey,
  filterRelevant,
  scoreRelevance,
  assertBatchRelevant,
  PROFILES,
};
