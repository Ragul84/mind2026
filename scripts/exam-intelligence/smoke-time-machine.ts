// Data-level smoke test for Time Machine eligibility, using the exported pyq_verified_clean rows
// and the app's own answer-resolution helpers (utils/pyqAnswer.ts). Read-only.
import fs from 'node:fs';
import { paperAnswerKeys, acceptedIndicesOf } from '../../utils/pyqAnswer';
const rows: any[] = JSON.parse(fs.readFileSync('scripts/exam-intelligence/.cache/pyqs.json', 'utf8'));
const P = [
  { key: 'upsc_gs1', re: /^upsc-cse-prelims-\d{4}-gs1(-fixed)?$/, n: 100, m: 2, neg: 0.66 },
  { key: 'upsc_csat', re: /^upsc-csat-paper2-\d{4}$/, n: 80, m: 2.5, neg: 0.83 },
  { key: 'tnpsc_g1', re: /^tnpsc-group1-prelims-\d{4}(-gs)?$/, n: 200, m: 1.5, neg: 0 },
];
const COMP = [/^tnpsc-group4-prelims-\d{4}-gs$/, /^tnpsc-group2-prelims-(2022|2023|2024|2025|2026)-gs(-v2)?$/];
const EXCL = new Set(['tnpsc-group1-prelims-2025', 'tnpsc-group4-prelims-2025']);
const by = new Map<string, any[]>(); rows.forEach((r) => by.set(r.source_id, [...(by.get(r.source_id) || []), r]));
let offered = 0;
for (const [sid, rs] of [...by].sort()) {
  const p = P.find((x) => x.re.test(sid)); if (!p || rs[0].year < 2011) continue;
  const ok = rs.filter((r) => acceptedIndicesOf(r.options || [], paperAnswerKeys(r.options || [], r.answer_text, null)).size > 0 && (r.options || []).length >= 2);
  const pass = !EXCL.has(sid) && ok.length >= Math.ceil(p.n * 0.95) && ok.length <= p.n;
  if (pass) offered++;
  console.log(pass ? 'OFFER' : 'skip ', sid, `${ok.length}/${rs.length} gradable of ${p.n}`, pass ? `max ${ok.length * p.m}` : (EXCL.has(sid) ? 'excluded: broken copy' : ''));
}
const gradable = (rs: any[]) => rs.filter((r) => acceptedIndicesOf(r.options || [], paperAnswerKeys(r.options || [], r.answer_text, null)).size > 0 && (r.options || []).length >= 2).length;
for (const [sid, rs] of [...by].sort()) {
  if (!COMP.some((re) => re.test(sid))) continue;
  const tam = sid.replace(/-gs(-v2)?$/, '-tamil'); const tr = by.get(tam) || [];
  const a = gradable(tr), b = gradable(rs); const pass = !EXCL.has(sid) && a >= 95 && a <= 100 && b >= 95 && b <= 100;
  if (pass) offered++;
  console.log(pass ? 'OFFER' : 'skip ', `${tam}+${sid}`, `Part A ${a}/100 · Part B ${b}/100`);
}
console.log('offered', offered);
