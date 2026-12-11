/*
 * Read-only textbook source integrity gate.
 *
 * It exercises the same lexical retrieval RPC that MIGA uses before model
 * generation. Every fixture must return an actual passage in the requested
 * board/class and a source-document label whose fields are approved for
 * student display. It intentionally makes no LLM call and writes no database
 * rows, so it is safe to run in CI or when provider credit is unavailable.
 */
require('dotenv').config({ quiet: true });
const fs = require('fs');
const path = require('path');
const { createClient } = require('@supabase/supabase-js');

const url = process.env.EXPO_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !serviceKey) throw new Error('Supabase URL and service-role key are required.');

const db = createClient(url, serviceKey, { auth: { persistSession: false } });
const studentFacing = new Set(['verified_official', 'verified_ingestion_manifest', 'existing_curated_mapping']);

const fixtures = [
  { name: 'fundamental_duties', query: 'fundamental duties constitution', board: 'ncert', classLevel: 11, source: 'india-constitution-at-work' },
  { name: 'preamble', query: 'preamble constitution india', board: 'ncert', classLevel: 11, source: 'india-constitution-at-work' },
  { name: 'nutrition_in_plants', query: 'nutrition in plants', board: 'ncert', classLevel: 7, source: 'class-7-science-curiosity-en-chapter-10' },
  { name: 'revolt_1857', query: 'revolt 1857', board: 'ncert', classLevel: 8, source: 'class-8-social-science-exploring-society-india-and-beyond-part-i-en-chapter-04' },
  { name: 'acids_bases_salts', query: 'acids bases salts', board: 'ncert', classLevel: 10, source: 'class-10-science-science-en-chapter-02' },
  { name: 'respiration_in_plants', query: 'respiration in plants', board: 'ncert', classLevel: 11, source: 'biology-en-chapter-12' },
  { name: 'molecular_inheritance', query: 'molecular basis inheritance', board: 'ncert', classLevel: 12, source: 'biology-en-chapter-05' },
  { name: 'samacheer_optics', query: 'optics', board: 'samacheer', classLevel: 10, source: 'samacheer-class-10-science-english-book-pdf' },
  { name: 'samacheer_constitution', query: 'constitution', board: 'samacheer', classLevel: 8, source: 'samacheer-class-8-social-science-english-book-pdf' },
  { name: 'samacheer_electromagnetic_induction', query: 'electromagnetic induction', board: 'samacheer', classLevel: 12, source: 'samacheer-class-12-physics-volume-1-english-book-pdf' },
];

async function runFixture(fixture) {
  const { data: rows, error } = await db.rpc('match_textbook_chunks_lexical', {
    query_text: fixture.query,
    match_count: 24,
    filter_language: 'english',
    filter_board: fixture.board,
    filter_class_level: fixture.classLevel,
  });
  if (error) throw new Error(`${fixture.name}: retrieval RPC failed: ${error.message}`);
  const candidates = Array.isArray(rows) ? rows : [];
  const matching = candidates.find((row) => String(row.source_id || '').includes(fixture.source));
  const classBoardSafe = candidates.every((row) =>
    String(row.board || '').toLowerCase() === fixture.board && Number(row.class_level) === fixture.classLevel,
  );
  if (!matching) return { ...fixture, pass: false, reason: 'expected textbook passage was not retrieved', candidateCount: candidates.length };
  if (!classBoardSafe) return { ...fixture, pass: false, reason: 'retrieval returned a different board or class', candidateCount: candidates.length };

  const { data: document, error: documentError } = await db
    .from('textbook_source_documents')
    .select('source_id,board,class_level,subject,language,book_title,field_provenance')
    .eq('source_id', matching.source_id)
    .maybeSingle();
  if (documentError || !document) return { ...fixture, pass: false, reason: 'source document is missing from provenance catalog', sourceId: matching.source_id };
  const provenance = document.field_provenance || {};
  const labelSafe = ['board', 'class_level', 'subject'].every((field) => studentFacing.has(String(provenance[field] || '')));
  const documentMatches = String(document.board || '').toLowerCase() === fixture.board && Number(document.class_level) === fixture.classLevel;
  if (!labelSafe || !documentMatches) return { ...fixture, pass: false, reason: 'source label is not display-safe', sourceId: matching.source_id, document };
  return { ...fixture, pass: true, sourceId: matching.source_id, subject: document.subject, bookTitle: document.book_title || null };
}

(async () => {
  const results = [];
  for (const fixture of fixtures) results.push(await runFixture(fixture));
  const failed = results.filter((result) => !result.pass);
  const report = { generatedAt: new Date().toISOString(), pass: failed.length === 0, fixtures: results };
  fs.mkdirSync(path.join(process.cwd(), 'reports'), { recursive: true });
  fs.writeFileSync(path.join(process.cwd(), 'reports', 'textbook-source-integrity.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ pass: report.pass, total: results.length, failed: failed.map(({ name, reason }) => ({ name, reason })) }, null, 2));
  process.exitCode = report.pass ? 0 : 1;
})().catch((error) => { console.error(error.stack || error); process.exit(1); });
