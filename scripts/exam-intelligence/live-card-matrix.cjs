// Live source-card matrix (2026-12-08): per question, which stage kept/dropped the card, and the chapter shown.
require('dotenv').config({ quiet: true });
const url = process.env.EXPO_PUBLIC_SUPABASE_URL, anon = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY, K = process.env.SUPABASE_SERVICE_ROLE_KEY;
const qs = process.argv.length > 2 ? process.argv.slice(2) : ['What are microorganisms? Class 8 science samacheer', 'What is magnetism? class 8 samacheer', 'Explain the causes of the First World War in Samacheer class 10 history',
  'What is photosynthesis?', "Explain Newton's laws of motion", 'What is weathering of rocks? class 8 samacheer', 'What is measures of central tendency? class 11 statistics',
  'What is self motivation? employability skills', 'What is an acid? class 8 samacheer', 'Explain the Battle of Plassey', 'What is the hydrologic cycle?',
  'முதல் உலகப்போரின் காரணங்கள் யாவை?', 'இராமலிங்க அடிகளார் எழுதிய நூல்கள் யாவை?'];
(async () => {
  let withCard = 0;
  for (const q of qs) {
    const r = await fetch(url + '/functions/v1/miga_stream', { method: 'POST', headers: { 'content-type': 'application/json', apikey: anon, authorization: 'Bearer ' + anon }, body: JSON.stringify({ user_id: 'source-card-check', messages: [{ role: 'user', content: q }], mode: 'chat' }) });
    const t = await r.text(); let ev = [];
    for (const l of t.split(/\r?\n/)) if (l.startsWith('data: {"schemaVersion":1')) ev = JSON.parse(l.slice(6)).evidence;
    const ids = ev.map((e) => e.chapterId).filter(Boolean);
    const titles = ids.length ? (await (await fetch(url + '/rest/v1/textbook_source_chapters?chapter_id=in.(' + ids + ')&select=source_id,chapter_number,chapter_title', { headers: { apikey: K, Authorization: 'Bearer ' + K } })).json()).map((c) => c.source_id.replace('samacheer-', '').slice(0, 28) + ' U' + c.chapter_number + ' ' + c.chapter_title) : [];
    if (ev.length) withCard++;
    const d = r.headers.get('x-miga-ground-diag') || '';
    console.log(q.slice(0, 48).padEnd(48), '|', (d.match(/sel=\d+/) || [''])[0], (t.match(/: evidence-diag (.*)/) || ['', '-'])[1], '|', ev.length, 'cards', ev.length && !titles.length ? '(no chapter) ' + (ev[0].sourceId || '') : titles.join(' ; ').slice(0, 160));
  }
  console.log('\nwith card', withCard, '/', qs.length);
})();
