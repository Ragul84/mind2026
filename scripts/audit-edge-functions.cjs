#!/usr/bin/env node
// Scans the client codebase for every SupabaseService.callEdgeFunction('<name>', ...)
// call and cross-checks each name against the live, deployed Supabase Edge Function
// list (via `supabase functions list`). Exits non-zero if any called function isn't
// actually deployed — catches exactly the class of bug found in the 2026-09-05
// StudyTools audit (process-image-ocr, get_study_notes_with_progress: called by the
// client, never deployed).
//
// Usage: node scripts/audit-edge-functions.cjs

const { execSync } = require('child_process');
const { readdirSync, statSync, readFileSync } = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SCAN_DIRS = ['app', 'components', 'services', 'utils'];
const EXTENSIONS = new Set(['.ts', '.tsx']);

function walk(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry.startsWith('.')) continue;
    const full = path.join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) walk(full, out);
    else if (EXTENSIONS.has(path.extname(entry))) out.push(full);
  }
  return out;
}

function getCalledFunctions() {
  const called = new Map(); // name -> [file, file, ...]
  const re = /callEdgeFunction\(\s*['"]([a-zA-Z0-9_-]+)['"]/g;
  for (const dir of SCAN_DIRS) {
    const dirPath = path.join(ROOT, dir);
    let files;
    try { files = walk(dirPath); } catch { continue; }
    for (const file of files) {
      const text = readFileSync(file, 'utf8');
      let m;
      while ((m = re.exec(text))) {
        const name = m[1];
        const rel = path.relative(ROOT, file);
        if (!called.has(name)) called.set(name, []);
        called.get(name).push(rel);
      }
    }
  }
  return called;
}

function getDeployedFunctions() {
  const out = execSync('npx supabase functions list', { cwd: ROOT, encoding: 'utf8' });
  const deployed = new Set();
  for (const line of out.split('\n')) {
    const cols = line.split('|').map((c) => c.trim());
    // Header/separator rows and non-table lines won't have a valid SLUG column.
    if (cols.length >= 3 && cols[3] === 'ACTIVE') {
      deployed.add(cols[2]); // SLUG column
    }
  }
  return deployed;
}

(function main() {
  console.log('Scanning client code for callEdgeFunction(...) usages...');
  const called = getCalledFunctions();
  console.log(`Found ${called.size} distinct edge function names referenced by the client.\n`);

  console.log('Fetching live deployed function list (supabase functions list)...');
  let deployed;
  try {
    deployed = getDeployedFunctions();
  } catch (err) {
    console.error('Could not fetch deployed function list — is the Supabase CLI logged in / linked?');
    console.error(err.message);
    process.exit(2);
  }
  console.log(`${deployed.size} functions are ACTIVE on the server.\n`);

  const broken = [];
  for (const [name, files] of called) {
    if (!deployed.has(name)) broken.push({ name, files });
  }

  if (broken.length === 0) {
    console.log('✅ Every callEdgeFunction() name resolves to a deployed, active function.');
    process.exit(0);
  }

  console.log(`❌ ${broken.length} client call(s) reference a function that is NOT deployed:\n`);
  for (const b of broken) {
    console.log(`  '${b.name}'`);
    for (const f of b.files) console.log(`      called from: ${f}`);
  }
  console.log('\nEither deploy the missing function(s) or fix the caller.');
  process.exit(1);
})();
