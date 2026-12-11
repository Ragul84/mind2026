// Correct the subject of Samacheer uploads filed under the wrong subject (2026-12-08, owner-approved).
// Verifies content first (keyword counts), backs up document + chunk metadata, then patches in small batches.
require('dotenv').config({ path: require('path').join(__dirname, '../../.env'), quiet: true });
const fs = require('fs'), path = require('path');
const U = process.env.EXPO_PUBLIC_SUPABASE_URL, K = process.env.SUPABASE_SERVICE_ROLE_KEY;
const H = { apikey: K, Authorization: `Bearer ${K}`, 'Content-Type': 'application/json' };
const FIX = [
  { sid: 'samacheer-class-10-english-english-english-english-full-10th-mathametics-20english-20medium-text-pdf', subject: 'mathematics', cls: 10, check: ['theorem', 'equation', 'triangle'] },
  { sid: 'samacheer-class-10-science-english-science-english-full-10th-social-20science-em-text-pdf', subject: 'social-science', cls: 10, check: ['colonial', 'monsoon', 'constitution'] },
  { sid: 'samacheer-class-8-science-english-science-english-full-8th-social-20science-20-em-20-text-pdf', subject: 'social-science', cls: 8, check: ['british', 'rocks', 'europeans'] },
  { sid: 'samacheer-class-9-science-english-science-english-full-9th-social-20science-em-text-pdf', subject: 'social-science', cls: 9, check: ['civilisation', 'democracy', 'lithosphere'] },
];
const APPLY = process.argv.includes('--apply');
(async () => {
  const backup = {};
  for (const f of FIX) {
    const doc = await (await fetch(`${U}/rest/v1/textbook_source_documents?source_id=eq.${f.sid}`, { headers: H })).json();
    const ch = [];
    for (let from = 0; ; from += 1000) { const j = await (await fetch(`${U}/rest/v1/textbook_chunks?source_id=eq.${f.sid}&select=id,subject,chapter,content&order=id`, { headers: { ...H, Range: `${from}-${from + 999}` } })).json(); ch.push(...j); if (j.length < 1000) break; }
    const txt = ch.map((c) => c.content).join(' ').toLowerCase();
    const counts = Object.fromEntries(f.check.map((w) => [w, (txt.match(new RegExp(w, 'g')) || []).length]));
    console.log(f.sid.replace('samacheer-', '').slice(0, 60), '| doc subject', doc[0]?.subject, '| chunks', ch.length, '| keywords', JSON.stringify(counts));
    backup[f.sid] = { doc, chunks: ch.map((c) => ({ id: c.id, subject: c.subject, chapter: c.chapter })) };
    if (!APPLY) continue;
    if (Object.values(counts).filter((n) => n >= 5).length < 2) { console.log('  SKIP: content check failed'); continue; }
    const title = `Samacheer Class ${f.cls} ${f.subject.replace('-', ' ')}`;
    let r = await fetch(`${U}/rest/v1/textbook_source_documents?source_id=eq.${f.sid}`, { method: 'PATCH', headers: { ...H, Prefer: 'return=minimal' }, body: JSON.stringify({ subject: f.subject, book_title: title, metadata_source: { ...(doc[0]?.metadata_source || {}), note: `Subject corrected 2026-12-08 (was ${doc[0]?.subject}); content verified. Backup: review/backup-mislabelled-sources-2026-12-08.json`, corrected_by: 'owner-approved metadata fix' }, updated_at: new Date().toISOString() }) });
    console.log('  doc', r.status);
    let ok = 0;
    for (let i = 0; i < ch.length; i += 5) {
      const b = ch.slice(i, i + 5).map((c) => `"${c.id}"`).join(',');
      for (let a = 0; a < 3; a++) { r = await fetch(`${U}/rest/v1/textbook_chunks?id=in.(${b})`, { method: 'PATCH', headers: { ...H, Prefer: 'return=minimal' }, body: JSON.stringify({ subject: f.subject, chapter: f.subject }) }); if (r.status === 204) { ok += Math.min(5, ch.length - i); break; } }
    }
    const c = await fetch(`${U}/rest/v1/textbook_chunks?source_id=eq.${f.sid}&subject=eq.${f.subject}&select=id`, { headers: { ...H, Range: '0-0', Prefer: 'count=exact' } });
    console.log('  chunks updated', ok, '/', ch.length, '| now', c.headers.get('content-range'));
  }
  if (APPLY) fs.writeFileSync(path.join(__dirname, 'review', 'backup-mislabelled-sources-2026-12-08.json'), JSON.stringify(backup));
})();
