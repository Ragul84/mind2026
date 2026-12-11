// Offline check of the Tamil grounding gate for MIGA (2026-12-06), before it goes into miga_stream.
// MIGA's evidence gate counts English words only, so a correct Tamil passage could never ground an answer.
// Tamil gate: Tamil content stems (words >= 4 letters minus question/filler words, prefix ~60%) must
// co-occur in one passage (question needs >= 3 stems; >= max(2, 30%) of them in one passage), AND the top
// bge-m3 similarity must be >= 0.50. Real Tamil questions should pass; chit-chat/off-topic should not.
require('dotenv').config({ quiet: true });
const U = process.env.EXPO_PUBLIC_SUPABASE_URL, K = process.env.SUPABASE_SERVICE_ROLE_KEY;
const A = process.env.CLOUDFLARE_ACCOUNT_ID, T = process.env.CLOUDFLARE_AI_TOKEN;
const TA_STOP = new Set('யாவை என்ன என்னென்ன எவை எது யார் எப்படி எப்போது ஏன் எங்கே எத்தனை எழுதிய பற்றி விளக்குக விளக்கவும் கூறுக கூறு குறிப்பு வரைக இந்த அந்த ஒரு மற்றும் போன்ற என்று என்பது உள்ள உள்ளது இருக்கு இருக்கீங்க இருந்த ஆகும் ஆகிய தேர்ந்தெடு தேர்ந்தெடுக்கவும் சரியான பின்வரும் கொடுக்கப்பட்ட நான் நாங்கள் நாம் நீங்கள் உங்கள் உங்களுக்கு எனக்கு என்னை எனது உனக்கு அவர் அவர்கள் இன்று நாளை நேற்று இப்போது இங்கே அங்கே பெயர் சொல்லுங்கள் சொல்லு வேண்டும் முடியுமா தெரியுமா நல்லது சரி ரொம்ப மிகவும் கொஞ்சம்'.split(' '));
const tamilStems = (t) => [...new Set((String(t).match(/[஀-௿]+/g) || []).filter((w) => w.length >= 4 && !TA_STOP.has(w)).map((w) => w.slice(0, Math.max(3, Math.ceil(w.length * 0.6)))))];
function gate(prompt, rows) {
  const stems = tamilStems(prompt); if (!stems.length || !rows.length) return { ok: false, stems, best: 0 };
  let best = 0; for (const r of rows.slice(0, 6)) { const n = stems.filter((s) => r.content.includes(s)).length; if (n > best) best = n; }
  const need = Math.max(2, Math.ceil(stems.length * 0.3));
  return { ok: stems.length >= 3 && rows[0].similarity >= 0.5 && best >= need, stems: stems.length, best, top: +rows[0].similarity.toFixed(3) };
}
const real = require('./review/tamil-embedding-test.json').map((x) => x.q);
const off = ['வணக்கம் எப்படி இருக்கீங்க', 'இந்த ஆப் ஏன் மெதுவாக உள்ளது', 'நன்றி', 'எனக்கு பசிக்கிறது இன்று என்ன சாப்பிடலாம்', 'கிரிக்கெட் உலகக்கோப்பை 2023 யார் வென்றார்கள்', 'உங்கள் பெயர் என்ன'];
(async () => {
  const out = { real: [], off: [] };
  for (const [kind, list] of [['real', [...real, 'இராமலிங்க அடிகளார் எழுதிய நூல்கள் யாவை?', 'இந்திய அரசியலமைப்பின் அடிப்படை உரிமைகள் என்னென்ன?']], ['off', off]]) for (const q of list) {
    const e = await (await fetch(`https://api.cloudflare.com/client/v4/accounts/${A}/ai/run/@cf/baai/bge-m3`, { method: 'POST', headers: { Authorization: `Bearer ${T}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ text: [q] }) })).json();
    let v = e.result.data[0]; const n = Math.hypot(...v); v = v.map((x) => x / n);
    const rows = await (await fetch(`${U}/rest/v1/rpc/match_textbook_chunks_m3`, { method: 'POST', headers: { apikey: K, Authorization: `Bearer ${K}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ query_embedding: v, match_count: 6 }) })).json();
    const g = gate(q, rows); out[kind].push({ q, ...g, src: rows[0]?.source_id });
    console.log(kind, g.ok ? 'GROUND' : '  -   ', JSON.stringify({ stems: g.stems, best: g.best, top: g.top }), q.slice(0, 45));
  }
  console.log('real grounded', out.real.filter((x) => x.ok).length, '/', out.real.length, '| off-topic grounded', out.off.filter((x) => x.ok).length, '/', out.off.length);
  require('fs').writeFileSync(require('path').join(__dirname, 'review', 'tamil-ground-gate-test.json'), JSON.stringify(out, null, 1));
})();
