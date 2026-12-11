// Read-only: export learning nodes, aliases, mappings and UPSC/TNPSC PYQs for deterministic PYQ->concept matching.
require('dotenv').config({ quiet: true });
const fs = require('node:fs'); const path = require('node:path');
const U = process.env.EXPO_PUBLIC_SUPABASE_URL, K = process.env.SUPABASE_SERVICE_ROLE_KEY;
const out = process.argv[2] || path.join(__dirname, '.cache');
async function all(table, query) {
  const rows = []; for (let s = 0; ; s += 1000) {
    const r = await fetch(`${U}/rest/v1/${table}?${query}`, { headers: { apikey: K, Authorization: `Bearer ${K}`, Range: `${s}-${s + 999}` } });
    if (!r.ok) throw new Error(`${table} ${r.status} ${await r.text()}`);
    const d = await r.json(); rows.push(...d); if (d.length < 1000) return rows;
  }
}
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const sets = {
    nodes: ['learning_nodes', 'select=id,node_key,kind,display_name,parent_id,status,metadata&order=node_key'],
    aliases: ['learning_node_aliases', 'select=node_id,source_system,alias,alias_key,context_key&order=id'],
    mappings: ['learning_node_mappings', 'select=node_id,source_system,source_key,mapping_status,mapping_source&order=id'],
    pyqs: ['pyq_verified_clean', 'select=id,source_id,exam,year,subject,topic,question_text,options,answer_text,answer_source,nullified&exam=in.(UPSC,TNPSC)&order=id'],
  };
  for (const [name, [t, q]] of Object.entries(sets)) { const rows = await all(t, q); fs.writeFileSync(path.join(out, `${name}.json`), JSON.stringify(rows)); console.log(name, rows.length); }
})().catch((e) => { console.error(e.message); process.exit(1); });
