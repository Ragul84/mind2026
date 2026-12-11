// Live check (2026-12-08): MIGA source cards show the mapped unit/chapter after the unit map v2 write.
require('dotenv').config({ quiet: true });
const url = process.env.EXPO_PUBLIC_SUPABASE_URL, anon = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
const qs = ['What are microorganisms? Class 8 science samacheer', 'முதல் உலகப்போரின் காரணங்கள் யாவை?', 'இராமலிங்க அடிகளார் எழுதிய நூல்கள் யாவை?', 'Explain the causes of the First World War in Samacheer class 10 history', 'What is photosynthesis?'];
(async () => {
  for (const q of qs) {
    const r = await fetch(url + '/functions/v1/miga_stream', { method: 'POST', headers: { 'content-type': 'application/json', apikey: anon, authorization: 'Bearer ' + anon }, body: JSON.stringify({ user_id: 'source-card-check', messages: [{ role: 'user', content: q }], mode: 'chat' }) });
    let type = '', ev = []; for (const line of (await r.text()).split(/\r?\n/)) { if (line.startsWith('event:')) type = line.slice(6).trim(); if (type === 'evidence' && line.startsWith('data:')) { try { ev = JSON.parse(line.slice(5)).evidence || []; } catch {} } }
    console.log('\nQ', q, '| status', r.status, '| cards', ev.length);
    for (const e of ev.slice(0, 3)) { const p = e.provenance || e; console.log("  ", e.sourceId, "=>", JSON.stringify(Object.fromEntries(Object.entries(e).filter(([k, v]) => /unit|chapter|lesson|title|label|book|class/i.test(k) && v))).slice(0, 400)); }
  }
})();
