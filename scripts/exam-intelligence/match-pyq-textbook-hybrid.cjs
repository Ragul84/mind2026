// Hybrid PYQ -> textbook chapter matcher (Exam Intelligence). Read-only: writes a local JSON report only.
//
// Retrieval (per question, sequential):
//   - semantic: gte-small embeddings (pyq-embed function, same model as textbook_chunks.embedding_gte)
//     of (a) the full question + resolved correct content and (b) each individual statement; exact cosine
//     search run locally over the cached verified-chapter passages (fetch-verified-chunks.cjs), because the
//     match_textbook_chunks_gte RPC hits the 8s statement timeout.
//   - lexical: match_textbook_chunks_lexical on question keywords + topic tag + concept aliases.
//   - fused with reciprocal-rank fusion, filtered to subject-compatible passages that belong to a
//     textbook source with a verified chapter title (textbook_source_chapters).
//
// Two separate judgements per question:
//   relevance  - how strongly retrieval agrees on one chapter (semantic + lexical agreement, similarity).
//   support    - whether the chapter text actually contains the content that makes the correct answer
//                correct (content-word coverage of the resolved correct option or correct statements).
// Status: 'supported' (relevant AND supported), 'relevant_only', 'unsupported_or_ambiguous', 'not_scoped'.
// Nothing here is written to any database table.
require('dotenv').config({ quiet: true });
const fs = require('node:fs'); const path = require('node:path');
const U = process.env.EXPO_PUBLIC_SUPABASE_URL, K = process.env.SUPABASE_SERVICE_ROLE_KEY;
const T = process.env.PYQ_EMBED_TOKEN || fs.readFileSync(process.env.PYQ_EMBED_TOKEN_FILE, 'utf8').trim();
const CACHE = path.join(__dirname, '.cache');
const [,, filterArg = '', outArg] = process.argv;
const H = { apikey: K, Authorization: `Bearer ${K}`, 'Content-Type': 'application/json' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const STOP = new Set('which following statement statements correct incorrect given above below select answer using code codes consider only both neither none all of the a an and or is are was were be by in on at to for with from as that this these those it its not one two three four who what when where how why has have had been being into than then them they their there also such may can will would should could about other most more many some any each first second third pair pairs matched list'.split(' '));
const words = (t) => (String(t || '').toLowerCase().match(/[a-z][a-z0-9-]{2,}/g) || []).filter((w) => !STOP.has(w));
const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();

function subjKey(s) { if (!s) return 'gs'; s = String(s).toLowerCase(); if (/polity|constitution/.test(s)) return 'polity'; if (/histor|culture|movement/.test(s)) return 'history'; if (/geograph/.test(s)) return 'geography'; if (/econom/.test(s)) return 'economy'; if (/science|technology/.test(s)) return 'science'; if (/environment|ecology/.test(s)) return 'environment'; if (/general studies|general knowledge|current affairs/.test(s)) return 'gs'; return null; }
const SUBJ = { polity: /civics|polit|social|constitution/i, history: /histor|social|art|fine/i, geography: /geograph|social/i, economy: /econom|social/i, science: /science|physics|chemistry|biology|botany|zoology|micro/i, environment: /science|geograph|biology|social|environment/i, gs: /social|civics|histor|geograph|econom|polit|science|physics|chemistry|biology|art/i };

/** Splits numbered statements: "1. ...", "(1) ...", "I. ...", "(i) ...". */
function statements(q) {
  const parts = String(q).split(/\s(?=\(?(?:[1-6]|i{1,3}|iv|v|vi)[.)]\s)/i).slice(1)
    .map((s) => s.replace(/^\(?(?:[1-6]|i{1,3}|iv|v|vi)[.)]\s*/i, '').replace(/(Which|How many|Select|Choose)[\s\S]*$/i, '').trim());
  return parts.filter((s) => s.length > 15).slice(0, 6);
}
const ROMAN = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6 };
/** Resolves what makes the key correct: option text, or the statements named by "1 and 3 only" style keys. */
function correctContent(p, stmts) {
  let ans = String(p.answer_text || '').trim();
  const letter = ans.match(/^\(?([A-Da-d])\)?$/);
  if (letter && Array.isArray(p.options)) ans = String(p.options['abcd'.indexOf(letter[1].toLowerCase())] || '').trim();
  if (!ans) return { kind: 'unresolved', text: '' };
  const nums = [...ans.matchAll(/\b([1-6]|i{1,3}|iv|vi?)\b/gi)].map((m) => Number(m[1]) || ROMAN[m[1].toLowerCase()]).filter(Boolean);
  if (stmts.length && nums.length && /only|and|,|both|^\(?[1-6ivx]+\)?$/i.test(ans) && nums.every((n) => n <= stmts.length)) return { kind: 'statements', text: nums.map((n) => stmts[n - 1]).join(' ') };
  if (/^(only one|only two|only three|all four|all three|none|both|neither|all of the above|none of the above)/i.test(ans)) return { kind: 'count_only', text: '' };
  if (/\[a\]|\[r\]|assertion/i.test(ans)) return { kind: 'assertion_reason', text: '' };
  return { kind: 'option', text: ans.replace(/^[-–\s]+/, '') };
}

async function embed(text) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const r = await fetch(`${U}/functions/v1/pyq-embed`, { method: 'POST', headers: { Authorization: `Bearer ${T}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ texts: [text.slice(0, 2000)] }) });
      if (r.ok) { const v = (await r.json()).embeddings[0]; if (v) return v; }
    } catch { /* network reset: retry */ }
    await sleep(1500 * (attempt + 1));
  }
  return null;
}
async function rpc(name, body) {
  for (let attempt = 0; attempt < 3; attempt++) {
    let r;
    try { r = await fetch(`${U}/rest/v1/rpc/${name}`, { method: 'POST', headers: H, body: JSON.stringify(body) }); } catch { await sleep(2000 * (attempt + 1)); continue; }
    if (r.ok) return r.json();
    if (r.status < 500) throw new Error(`${name} ${r.status}: ${(await r.text()).slice(0, 200)}`);
    await sleep(1500 * (attempt + 1));
  }
  return [];
}

(async () => {
  const pyqs = JSON.parse(fs.readFileSync(path.join(CACHE, 'pyqs.json'), 'utf8'));
  const nodes = JSON.parse(fs.readFileSync(path.join(CACHE, 'nodes.json'), 'utf8'));
  const aliases = JSON.parse(fs.readFileSync(path.join(CACHE, 'aliases.json'), 'utf8'));
  const chapRows = await (await fetch(`${U}/rest/v1/textbook_source_chapters?select=source_id,chapter_title,verification_status`, { headers: H })).json();
  // A usable chapter title: verified, at least 6 characters, and not a back-matter section.
  const CHAP = new Map(chapRows.filter((c) => c.chapter_title && /verified/.test(c.verification_status || '') && c.chapter_title.replace(/[^A-Za-z]/g, '').length >= 6 && !/^(appendix|index|glossary|annexure|references|answers)/i.test(c.chapter_title.trim())).map((c) => [c.source_id, c.chapter_title.replace(/[:\s]+$/, '')]));
  // Concept/topic names and aliases, for query expansion only.
  const aliasTerms = [...new Set([...nodes.filter((n) => n.kind === 'concept' || n.kind === 'topic').map((n) => n.display_name), ...aliases.map((a) => a.alias)])]
    .filter((a) => a && a.length > 4 && /^[\x00-\x7f]+$/.test(a));

  const CHUNKS = JSON.parse(fs.readFileSync(path.join(CACHE, 'verified-chunks.json'), 'utf8')).filter((c) => c.language === 'english');
  const semSearch = (v, n = 20) => CHUNKS.map((c) => { let d = 0; const e = c.embedding_gte; for (let k = 0; k < 384; k++) d += e[k] * v[k]; return [d, c]; })
    .sort((a, b) => b[0] - a[0]).slice(0, n).map(([d, c]) => ({ ...c, similarity: d }));
  const filters = filterArg.split(',').filter(Boolean).map((f) => f.split(':'));
  const rows = pyqs.filter((p) => !filters.length || filters.some(([e, y, s]) => p.exam === e && String(p.year) === y && (!s || p.source_id === s)));
  const results = [];
  let i = 0;
  for (const p of rows) {
    i++;
    const sk = subjKey(p.subject);
    if (!sk) { results.push({ id: p.id, status: 'not_scoped', reason: `subject "${p.subject}" has no textbook scope (aptitude, Tamil, English...)` }); continue; }
    const stmts = statements(p.question_text);
    const correct = correctContent(p, stmts);
    const qText = `${p.question_text} ${correct.text}`.slice(0, 2000);
    const matchedAliases = aliasTerms.filter((a) => norm(qText).includes(norm(a))).slice(0, 4);

    // semantic: full question (+ correct content) and each statement
    const semLists = [];
    for (const text of [qText, ...stmts.slice(0, 4)]) {
      const v = await embed(text);
      if (v) semLists.push(semSearch(v));
    }
    // lexical: keywords + topic tag + aliases
    const lexQuery = [...new Set([...words(p.question_text).slice(0, 8), ...words(correct.text).slice(0, 4), ...words(p.topic).slice(0, 3), ...matchedAliases.flatMap(words).slice(0, 4)])].join(' or ');
    const lex = lexQuery ? await rpc('match_textbook_chunks_lexical', { query_text: lexQuery, match_count: 20, filter_language: 'english' }) : [];

    // reciprocal-rank fusion over eligible passages, aggregated per verified chapter
    const eligible = (h) => CHAP.has(h.source_id) && SUBJ[sk].test(`${h.subject} ${h.source_id}`);
    const chapters = new Map();
    const add = (list, src) => list.filter(eligible).forEach((h, rank) => {
      const key = h.source_id; const c = chapters.get(key) || { source_id: key, title: CHAP.get(key), board: h.board, class_level: h.class_level, rrf: 0, sem: 0, semHits: 0, lexHits: 0, chunks: new Map() };
      c.rrf += 1 / (60 + rank); if (src === 'sem') { c.semHits++; c.sem = Math.max(c.sem, h.similarity || 0); } else c.lexHits++;
      c.chunks.set(h.id, h.content); chapters.set(key, c);
    });
    semLists.forEach((l) => add(l, 'sem')); add(lex, 'lex');
    const ranked = [...chapters.values()].sort((a, b) => b.rrf - a.rrf);
    const top = ranked[0], second = ranked[1];
    if (!top) { results.push({ id: p.id, status: 'unsupported_or_ambiguous', reason: 'no subject-compatible passage in a verified chapter', answerKind: correct.kind }); continue; }

    // relevance: semantic and lexical both point here, decent similarity, clear lead
    const relevance = { semSim: +top.sem.toFixed(3), semHits: top.semHits, lexHits: top.lexHits, lead: second ? +(top.rrf / second.rrf).toFixed(2) : null };
    const relevant = top.semHits > 0 && top.lexHits > 0 && top.sem >= 0.84 && (!second || top.rrf >= 1.15 * second.rrf);

    // support: content words of what makes the key correct, found in this chapter's retrieved passages
    const chapterText = norm([...top.chunks.values()].join(' '));
    const need = [...new Set(words(correct.text))];
    const found = need.filter((w) => chapterText.includes(w));
    const coverage = need.length ? found.length / need.length : 0;
    const supported = need.length >= 2 && coverage >= 0.75;
    const status = relevant && supported ? 'supported' : relevant ? 'relevant_only' : 'unsupported_or_ambiguous';
    results.push({
      id: p.id, exam: p.exam, year: p.year, subject: p.subject, topic: p.topic, status,
      answerKind: correct.kind, correct: correct.text.slice(0, 160),
      chapter: { title: top.title, board: top.board, class_level: top.class_level, source_id: top.source_id },
      runnerUp: second ? second.title : null, relevance,
      support: { coverage: +coverage.toFixed(2), needed: need.slice(0, 12), missing: need.filter((w) => !found.includes(w)).slice(0, 8) },
      aliases: matchedAliases,
      evidence: [...top.chunks.values()][0].slice(0, 400),
    });
    if (i % 25 === 0) console.log(`${i}/${rows.length}`);
  }
  const count = (s) => results.filter((r) => r.status === s).length;
  const summary = { generated: new Date().toISOString(), scope: filterArg, total: results.length, supported: count('supported'), relevant_only: count('relevant_only'), unsupported_or_ambiguous: count('unsupported_or_ambiguous'), not_scoped: count('not_scoped'),
    answerKinds: results.reduce((o, r) => (o[r.answerKind || 'n/a'] = (o[r.answerKind || 'n/a'] || 0) + 1, o), {}) };
  fs.writeFileSync(outArg || path.join(CACHE, 'hybrid-match-report.json'), JSON.stringify({ ...summary, results }, null, 1));
  console.log(summary);
})().catch((e) => { console.error(e); process.exit(1); });
