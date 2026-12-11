/**
 * Safe Redis RPUSH for Quiz Hub pools.
 * Filters off-topic stems via quiz-relevance-gate + content QA gate before write.
 * Failed QA → RPUSH quiz:quarantine:{key} (never deletes live pools).
 *
 *   const { safeRpush } = require('./lib/safe-quiz-rpush.cjs');
 *   await safeRpush({ url, token, key: 'quiz:subject:maths:tnpsc:simplification', items });
 */
const {
  filterRelevant,
  scoreRelevance,
  isOffTopicForRedisKey,
  questionText,
} = require('./quiz-relevance-gate.cjs');
const {
  validateQuestionContent,
  isLivePushAllowed,
} = require('./content-qa-gate.cjs');

/** Extra reject patterns for bare subject pools (quiz:subject:maths). */
const SUBJECT_REJECT = {
  maths: [/indus valley|harappa|constitution|fundamental right|photosynth|chlorophyll|பாடநூல்/i],
  science: [/simple interest|compound interest|repo rate|\brbi\b|preamble|fundamental right/i],
  tamil: [],
  history: [/photosynth|repo rate|simple interest|% of \d/i],
  geography: [/photosynth|repo rate|fundamental right|simple interest/i],
  polity: [/photosynth|square root|simple interest|ganga originates/i],
  economics: [/photosynth|harappa|mohenjo|speed of light/i],
  english: [/photosynth|repo rate|harappa/i],
  reasoning: [/photosynth|harappa|repo rate|fundamental right/i],
  banking: [/photosynth|harappa|mohenjo|indus valley/i],
  physics: [/photosynth|chlorophyll|repo rate|fundamental right|gini/i],
  chemistry: [/photosynth|repo rate|fundamental right|harappa/i],
  biology: [/repo rate|fundamental right|simple interest|harappa/i],
  computer: [/photosynth|harappa|repo rate|fundamental right/i],
  current_affairs: [/square root of|what is 15% of|bodmas/i],
};

function normalizeKey(key) {
  return key.startsWith('quiz:subject:') ? key : 'quiz:subject:' + key;
}

function baseSubject(key) {
  const k = normalizeKey(key).slice('quiz:subject:'.length);
  return k.split(':')[0];
}

function isOffTopicSubject(q, key) {
  if (isOffTopicForRedisKey(q, key)) return true;
  const sub = baseSubject(key);
  const text = questionText(q);
  if (!text) return true;
  if (/பாடநூல்|பதிப்பு|பாடத்திட்ட/.test(text) && /ஆண்டு|பதிப்பு/.test(text)) return true;
  const regs = SUBJECT_REJECT[sub];
  if (!regs) return false;
  return regs.some((re) => re.test(text));
}

function parseItem(item) {
  if (typeof item !== 'string') return item;
  try { return JSON.parse(item); } catch { return { question: String(item) }; }
}

function filterForPush(items, key) {
  const out = [];
  const rejected = [];
  const quarantined = [];
  const knownSignatures = new Set();
  for (const item of items) {
    const q = parseItem(item);
    if (isOffTopicSubject(q, key)) {
      rejected.push(q);
      continue;
    }
    const gate = validateQuestionContent(q, {
      redisKey: key,
      knownSignatures,
      relevanceCheck: (qq, k) => !isOffTopicForRedisKey(qq, k),
    });
    if (!gate.ok || !isLivePushAllowed(gate.status)) {
      quarantined.push({ item, q, gate });
      continue;
    }
    if (gate.signature) knownSignatures.add(gate.signature);
    // Stamp trust_status for live bank
    if (typeof item === 'string') {
      try {
        const obj = JSON.parse(item);
        obj.trust_status = gate.status;
        out.push(JSON.stringify(obj));
      } catch {
        out.push(item);
      }
    } else {
      out.push({ ...q, trust_status: gate.status });
    }
  }
  return { kept: out, rejected, quarantined };
}

/**
 * @param {{ url: string, token: string, key: string, items: any[], mode?: 'filter'|'assert', maxRejectRate?: number }} opts
 */
async function safeRpush(opts) {
  const { url, token, key, items, mode = 'filter', maxRejectRate = 0.25 } = opts;
  if (!url || !token) throw new Error('safeRpush: missing url/token');
  if (!key) throw new Error('safeRpush: missing key');
  const fullKey = normalizeKey(key);
  const list = Array.isArray(items) ? items : [];
  const { kept, rejected, quarantined = [] } = filterForPush(list, fullKey);
  const score = {
    total: list.length,
    kept: kept.length,
    rejected: rejected.length,
    quarantined: quarantined.length,
    rejectRate: list.length ? (rejected.length + quarantined.length) / list.length : 0,
  };
  if (mode === 'assert' && score.total >= 10 && score.rejectRate > maxRejectRate) {
    const eg = rejected.slice(0, 2).map((q) => questionText(q).slice(0, 80));
    throw new Error(
      '[safeRpush] reject rate ' +
        (score.rejectRate * 100).toFixed(1) +
        '% for ' +
        fullKey +
        ' (max ' +
        (maxRejectRate * 100).toFixed(0) +
        '%). e.g. ' +
        JSON.stringify(eg),
    );
  }
  if (!kept.length) {
    console.warn('[safeRpush] nothing left to push for', fullKey, score);
    return { result: 0, ...score, pushed: 0, samples: rejected.slice(0, 3).map((q) => questionText(q).slice(0, 100)) };
  }
  const payload = kept.map((q) => (typeof q === 'string' ? q : JSON.stringify(q)));
  const base = url.replace(/\/$/, '');
  // Prefer pipeline RPUSH — REST /rpush with multi-value JSON body was unreliable for batches.
  const BATCH = 25;
  let lastResult = null;
  for (let i = 0; i < payload.length; i += BATCH) {
    const slice = payload.slice(i, i + BATCH);
    const res = await fetch(base + '/pipeline', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify([['RPUSH', fullKey, ...slice]]),
    });
    if (!res.ok) {
      const t = await res.text();
      throw new Error('safeRpush pipeline failed ' + res.status + ' ' + t);
    }
    const j = await res.json();
    lastResult = j[0]?.result ?? j.result;
  }
  if (rejected.length) {
    console.warn('[safeRpush]', fullKey, 'filtered', rejected.length, '/', list.length, 'e.g.', questionText(rejected[0]).slice(0, 80));
  }

  // Quarantine failed QA items — NEVER delete; do not touch live pool for these.
  let quarantinedPushed = 0;
  const quarantineKey = 'quiz:quarantine:' + fullKey.replace(/^quiz:subject:/, '');
  if (quarantined.length) {
    const qPayload = quarantined.map(({ item, q, gate }) => {
      const obj = typeof item === 'string' ? parseItem(item) : { ...q };
      obj.trust_status = 'quarantined';
      obj.qa_issues = (gate && gate.issues) || [];
      return JSON.stringify(obj);
    });
    const QB = 25;
    for (let i = 0; i < qPayload.length; i += QB) {
      const slice = qPayload.slice(i, i + QB);
      const res = await fetch(base + '/pipeline', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify([['RPUSH', quarantineKey, ...slice]]),
      });
      if (!res.ok) {
        const t = await res.text();
        console.warn('[safeRpush] quarantine write failed', res.status, t);
        break;
      }
      quarantinedPushed += slice.length;
    }
    console.warn('[safeRpush]', fullKey, 'quarantined', quarantinedPushed, '→', quarantineKey);
  }

  return {
    result: lastResult,
    ...score,
    pushed: kept.length,
    quarantined: quarantined.length,
    quarantinedPushed,
    quarantineKey: quarantined.length ? quarantineKey : null,
  };
}

module.exports = { safeRpush, filterForPush, isOffTopicSubject, normalizeKey };
