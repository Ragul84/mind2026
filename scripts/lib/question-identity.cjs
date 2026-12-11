'use strict';
const crypto = require('crypto');

function sha256Hex(message) {
  return crypto.createHash('sha256').update(String(message ?? ''), 'utf8').digest('hex');
}

function normalizeForIdentity(text) {
  return String(text ?? '')
    .toLowerCase()
    .replace(/[\u2018\u2019\u201c\u201d]/g, "'")
    .replace(/[^\p{L}\p{N}\s|]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isStableQuestionId(id) {
  if (typeof id !== 'string') return false;
  const s = id.trim();
  if (s.length < 6) return false;
  if (/^(undefined|null|nan|none|n\/a)$/i.test(s)) return false;
  if (/^(tmp_|temp_|rand_|ephemeral_|new_)/i.test(s)) return false;
  return true;
}

function contentSignature(q) {
  q = q || {};
  const stem = normalizeForIdentity(q.question_text || q.question || q.prompt || q.passage || '');
  const opts = (Array.isArray(q.options) ? q.options : []).map((o) => normalizeForIdentity(o)).join('|');
  return stem + '|' + opts;
}

function canonicalQuestionId(q) {
  const existing = q && (q.id ?? q.question_id);
  if (isStableQuestionId(existing)) return String(existing).trim();
  const sig = contentSignature(q || {});
  const hex = sha256Hex(sig || 'empty');
  return 'mq_' + hex.slice(0, 24);
}

module.exports = {
  sha256Hex,
  normalizeForIdentity,
  isStableQuestionId,
  contentSignature,
  canonicalQuestionId,
};
