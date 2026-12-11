'use strict';
function clamp01(x) { return Math.max(0, Math.min(1, x)); }
function median(nums) {
  if (!nums.length) return null;
  const a = [...nums].sort((x, y) => x - y);
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}
function classifySpeedAccuracy(opts) {
  if (opts.skipped || opts.responseMs == null) return 'skipped';
  const fast = opts.responseMs <= opts.thresholdMs;
  if (opts.correct && fast) return 'fast_correct';
  if (opts.correct && !fast) return 'slow_correct';
  if (!opts.correct && fast) return 'fast_wrong';
  return 'slow_wrong';
}
function weakTopicScore(input) {
  if (input.n < 5) return { score: null, label: 'insufficient_evidence', reason: `Need at least 5 attempts (have ${input.n})` };
  const base =
    0.45 * (1 - clamp01(input.recentAccuracy)) +
    0.30 * clamp01(input.repeatErrorRate) +
    0.15 * clamp01(input.avgDifficulty01) +
    0.10 * clamp01(input.recencyWeight01);
  const confidence = Math.min(1, input.n / 12);
  const score = Math.round(100 * base * (0.65 + 0.35 * confidence));
  return { score, label: score >= 55 ? 'weak' : 'watch', reason: `accuracy ${Math.round(input.recentAccuracy * 100)}%, repeat-error rate ${Math.round(input.repeatErrorRate * 100)}%, ${input.n} attempts` };
}
function strongTopicCheck(input) {
  if (input.n < 8) return { strong: false, reason: `Need at least 8 attempts (have ${input.n})` };
  if (input.recentAccuracy < 0.8) return { strong: false, reason: 'Accuracy below 80%' };
  if (input.repeatErrorRate > 0.15) return { strong: false, reason: 'Repeat-error rate above 15%' };
  return { strong: true, reason: 'Reliable strength with enough evidence' };
}
function tieRank(rows, me) {
  // rows: {user, score, duration, submittedAt, id?}; same ordering as SQL.
  const sorted = [...rows].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (a.duration !== b.duration) return a.duration - b.duration;
    if (a.submittedAt !== b.submittedAt) return a.submittedAt - b.submittedAt;
    return String(a.id || a.user).localeCompare(String(b.id || b.user));
  });
  const idx = sorted.findIndex((r) => r.user === me);
  return idx < 0 ? null : idx + 1;
}
module.exports = { median, classifySpeedAccuracy, weakTopicScore, strongTopicCheck, tieRank };
