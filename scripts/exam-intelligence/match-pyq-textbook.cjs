// Read-only deterministic PYQ -> textbook chapter matcher. No AI calls, no writes.
// Uses the existing match_textbook_chunks_lexical RPC. A match is ACCEPTED only when:
//  1. the correct answer (>=4 chars, not a number/option code) appears verbatim in the passage,
//  2. the passage carries a real chapter label (not a generic subject/board placeholder),
//  3. the passage subject is compatible with the PYQ subject,
//  4. the best two answer-bearing passages agree on chapter, or the best one clearly outranks the next.
// Everything else is HELD with a reason. Output: JSON report for review.
require('dotenv').config({ quiet: true });
const fs = require('node:fs'); const path = require('node:path');
const U = process.env.EXPO_PUBLIC_SUPABASE_URL, K = process.env.SUPABASE_SERVICE_ROLE_KEY;
const CACHE = path.join(__dirname, '.cache');
const [,, filterArg = '', outArg] = process.argv; // e.g. "TNPSC:2025:tnpsc-group4-prelims-2025,UPSC:2020"
const STOP = new Set('which following statement statements correct incorrect given above below select answer using code codes consider only both neither none all of the a an and or is are was were be by in on at to for with from as that this these those it its not one two three four who what when where how why'.split(' '));
const GENERIC = /^(english|tamil|science|social|social science|maths|mathematics|history|geography|civics|economics|full|text|part|term|unknown|\d+)$/i;
const SUBJ = { polity: /civics|polit|social/i, history: /histor|social/i, geography: /geograph|social/i, economy: /econom|social/i, science: /science|physics|chemistry|biology|botany|zoology/i, environment: /science|geograph|biology|social/i, gs: /social|civics|histor|geograph|econom|polit|science|physics|chemistry|biology/i };
function subjKey(s = '') { s = s.toLowerCase(); if (/polity|constitution/.test(s)) return 'polity'; if (/histor|culture|movement/.test(s)) return 'history'; if (/geograph/.test(s)) return 'geography'; if (/econom/.test(s)) return 'economy'; if (/science/.test(s)) return 'science'; if (/environment/.test(s)) return 'environment'; if (/general studies|general knowledge|current affairs/.test(s)) return 'gs'; return null; }
function keywords(t) { return [...new Set(t.toLowerCase().replace(/[^a-z0-9\s-]/g, ' ').split(/\s+/).filter((w) => w.length > 3 && !STOP.has(w)))].slice(0, 10); }
const norm = (s) => s.toLowerCase().replace(/\s+/g, ' ').trim();
async function lexical(q) {
  const r = await fetch(`${U}/rest/v1/rpc/match_textbook_chunks_lexical`, { method: 'POST', headers: { apikey: K, Authorization: `Bearer ${K}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ query_text: q, match_count: 12, filter_language: 'english' }) });
  if (!r.ok) throw new Error(`rpc ${r.status}`); return r.json();
}
(async () => {
  const pyqs = JSON.parse(fs.readFileSync(path.join(CACHE, 'pyqs.json'), 'utf8'));
  // Verified chapter titles come from textbook_source_chapters (verified_ingestion_manifest), not the chunk's own chapter field.
  const chapRows = await (await fetch(`${U}/rest/v1/textbook_source_chapters?select=source_id,chapter_title,verification_status`, { headers: { apikey: K, Authorization: `Bearer ${K}` } })).json();
  const CHAP = new Map(chapRows.filter((c) => c.chapter_title && /verified/.test(c.verification_status || '')).map((c) => [c.source_id, c.chapter_title]));
  const filters = filterArg.split(',').filter(Boolean).map((f) => f.split(':'));
  const rows = pyqs.filter((p) => !filters.length || filters.some(([e, y, s]) => p.exam === e && String(p.year) === y && (!s || p.source_id === s)));
  const res = { accepted: [], held: [] };
  for (const p of rows) {
    let ans = (p.answer_text || '').trim();
    const letter = ans.match(/^\(?([A-Da-d])\)?$/); if (letter && Array.isArray(p.options)) ans = String(p.options['abcd'.indexOf(letter[1].toLowerCase())] || ans).trim();
    ans = ans.replace(/^[-–\s]+/, '');
    if (p.nullified) { res.held.push({ id: p.id, reason: 'nullified_question' }); continue; }
    if (Array.isArray(p.options) && p.options.length && !p.options.some((o) => norm(String(o)).includes(norm(ans)) || norm(ans).includes(norm(String(o))))) { res.held.push({ id: p.id, reason: 'answer_not_in_options' }); continue; } const sk = subjKey(p.subject);
    const hold = (reason, extra = {}) => res.held.push({ id: p.id, reason, ...extra });
    if (!sk) { hold('subject_not_textbook_scoped'); continue; }
    if (ans.length < 4 || /^(\(?[a-d]\)?|\d+(\.\d+)?|both|neither|all of the above|none of the above|only one|only two|only three|all four|none|all three|all two)$/i.test(ans) || /only|and|,/.test(ans) && ans.length < 12) { hold('answer_not_distinctive'); continue; }
    const q = [...keywords(p.question_text), ...keywords(ans)].join(' ');
    let hits; try { hits = await lexical(q.split(' ').slice(0, 12).join(' or ')); } catch (e) { hold('rpc_error'); continue; }
    const good = hits.filter((h) => norm(h.content).includes(norm(ans)) && CHAP.has(h.source_id) && SUBJ[sk].test(`${h.subject} ${h.subject_reclassified || ''}`));
    if (!good.length) { hold(hits.length ? 'no_answer_bearing_passage' : 'no_lexical_hit'); continue; }
    const [a, b] = good; const ch = (h) => `${h.board}|${h.class_level}|${CHAP.get(h.source_id)}`;
    const agree = b && ch(a) === ch(b); const clear = !b || a.lexical_rank >= 1.5 * b.lexical_rank;
    if (!agree && !clear) { hold('ambiguous_chapter', { candidates: good.slice(0, 2).map(ch) }); continue; }
    res.accepted.push({ id: p.id, exam: p.exam, year: p.year, subject: p.subject, answer: ans, board: a.board, class_level: a.class_level, chapter: CHAP.get(a.source_id), source_id: a.source_id, chunk_id: a.id, rule: agree ? 'top2_agree' : 'clear_margin', evidence: a.content.slice(Math.max(0, norm(a.content).indexOf(norm(ans)) - 120), norm(a.content).indexOf(norm(ans)) + ans.length + 120) });
  }
  const reasons = res.held.reduce((o, h) => (o[h.reason] = (o[h.reason] || 0) + 1, o), {});
  const out = outArg || path.join(CACHE, 'textbook-match-report.json');
  fs.writeFileSync(out, JSON.stringify({ generated: new Date().toISOString(), scope: filterArg || 'all', total: rows.length, accepted: res.accepted.length, held: res.held.length, heldReasons: reasons, ...res }, null, 1));
  console.log(`total ${rows.length} · accepted ${res.accepted.length} · held ${res.held.length}`, reasons);
})().catch((e) => { console.error(e); process.exit(1); });
