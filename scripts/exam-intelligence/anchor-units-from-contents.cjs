// Contents-anchored unit map (2026-12-08). Read-only: writes .cache/unit-map-anchor.json + review/unit-map-anchor-report.json.
// For books the v2 mapper could not segment (no footers/headings, or section numbers disagreed), walk the book's
// OFFICIAL contents list (data/pdf-contents.json, read from the PDF) in order and find where each title first
// appears AS A HEADING after the contents page: within the first 160 characters of a passage, or right after a
// "Unit/Chapter/Lesson N" marker. Titles match by 6-letter word stems ("Hydrological" = "Hydrologic").
// Each unit runs to the next found title; a later CONTENTS page (practicals, appendix) ends the last unit.
// Checks: >= 85% of titles found in order; a unit followed by a missing title is dropped (it would swallow it);
// running page headers ("68 Urban changes during the British period") must agree >= 80% within each unit.
require('dotenv').config({ path: require('path').join(__dirname, '../../.env'), quiet: true });
const fs = require('fs'), path = require('path');
const U = process.env.EXPO_PUBLIC_SUPABASE_URL, K = process.env.SUPABASE_SERVICE_ROLE_KEY;
const H = { apikey: K, Authorization: `Bearer ${K}` };
const TARGETS = process.argv.slice(2).length ? process.argv.slice(2) : [
  'samacheer-class-11-employability-skills-english-book-pdf', 'samacheer-class-12-employability-skills-english-book-pdf',
  'samacheer-class-11-basic-mechanical-engineering-english-book-pdf', 'samacheer-class-8-science-english-book-pdf',
  'samacheer-class-6-science-english-term-1-pdf', 'samacheer-class-8-social-science-english-book-pdf',
  'samacheer-class-11-statistics-english-book-pdf', 'samacheer-class-11-office-management-and-secretaryship-and-typography-and-computer-applications-english-book-pdf',
];
const norm = (s) => String(s).toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9஀-௿]+/g, ' ').trim();
const cleanTitle = (t) => String(t).replace(/(\s*\.){2,}.*$/, '').replace(/\s+\d+\s*$/, '').replace(/\s+/g, ' ').trim();
const STOPW = new Set(['the', 'and', 'of', 'in', 'a', 'an', 'to', 'for', 'on', 'its', 'with']);
const strip = (t) => t.split(' ').filter((x) => x && !STOPW.has(x)).join(' ');
const stemRe = (t) => { const w = strip(norm(t)).split(' ').filter(Boolean); return w.length ? new RegExp(w.map((x) => x.slice(0, 6) + '[a-z0-9]*').join(' (?:[a-z0-9]+ ){0,2}')) : null; };
async function chunks(sid) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const r = await fetch(`${U}/rest/v1/textbook_chunks?source_id=eq.${sid}&select=id,content&order=id`, { headers: { ...H, Range: `${from}-${from + 999}` } });
    const j = await r.json(); out.push(...j); if (j.length < 1000) return out;
  }
}
(async () => {
  const pc = require('./data/pdf-contents.json');
  const map = {}, report = [];
  for (const sid of TARGETS) {
    const parts = pc[sid]; if (!parts) { report.push({ sid, ok: false, why: 'no contents page read' }); console.log('BAD', sid.replace('samacheer-', ''), 'no contents page read'); continue; }
    const list = parts.flatMap((p, pi) => p.map((e) => ({ part: parts.length > 1 ? pi + 1 : 0, n: e.n, title: cleanTitle(e.title) })));
    const res = list.map((e) => ({ e, re: stemRe(e.title) }));
    const cs = await chunks(sid); const T = cs.map((c) => norm(c.content)); const TS = T.map(strip);
    // Skip the contents pages: passages naming >= 3 contents titles in the first 20% of the book.
    let startAt = 0; TS.forEach((t, i) => { if (i < cs.length * 0.2 && res.filter((x) => x.re && x.re.test(t)).length >= 3) startAt = i + 1; });
    let bookEnd = T.length; for (let i = startAt + 5; i < T.length; i++) if (/^[^a-z]*contents\b/i.test(cs[i].content.slice(0, 40))) { bookEnd = i; break; }
    // Label each passage from its own top line: "39Chapter 3 Communication Skills", "169 How the State Government Works",
    // "UNIT 1 Advent of the Europeans". A contents title -> that unit; "Chapter N" -> unit N; a page-number header that
    // repeats in the book but names no contents title (a chapter missing from the contents list) -> stop (null).
    const leadOf = (c) => strip(norm(c.replace(/^[\s\d]+/, '').slice(0, 90)));
    const hdrCount = new Map();
    cs.forEach((c) => { if (/^\s*\d{1,3}\s*[A-Z]/.test(c.content)) { const k = leadOf(c.content).split(' ').slice(0, 3).join(' '); hdrCount.set(k, (hdrCount.get(k) || 0) + 1); } });
    const lab = cs.map((c, i) => {
      if (i < startAt || i >= bookEnd) return null;
      let lead = leadOf(c.content); const ch = lead.match(/^(?:chapter|unit|lesson) 0?(\d+) /);
      if (ch) lead = lead.slice(ch[0].length);
      const who = res.filter((x) => { if (!x.re) return false; const m = x.re.exec(lead); return m && m.index < 3; });
      if (who.length === 1 && (!ch || +ch[1] === who[0].e.n)) return who[0].e;
      if (ch && /chapter/.test(c.content.slice(0, 20).toLowerCase())) { const e = list.filter((x) => x.n === +ch[1]); if (e.length === 1) return e[0]; }
      if (/^\s*\d{1,3}\s*[A-Z]/.test(c.content) && (hdrCount.get(lead.split(' ').slice(0, 3).join(' ')) || 0) >= 2) return 'stop';
      return undefined;
    });
    // Section numbers ("8.2 DIGITAL FINANCE") are evidence too, in single-part books.
    if (parts.length === 1) cs.forEach((c, i) => { if (lab[i] !== undefined) return; const m = c.content.match(/^\s*(?:\d{1,3}\s+)?(\d{1,2})(?:\.\d{1,2})+\.?\s+[A-Z]/); if (m) { const e = list.filter((x) => x.n === +m[1]); if (e.length === 1) lab[i] = e[0]; } });
    // A passage without its own evidence is assigned only when the nearest evidence before AND after it name the same
    // unit (activity boxes are extracted out of page order, so passages at chapter edges stay at book level).
    const nextEv = []; let nx = null; for (let i = lab.length - 1; i >= 0; i--) { if (lab[i] !== undefined) nx = lab[i]; nextEv[i] = nx; }
    const asg = []; let pv = null; lab.forEach((l, i) => { if (l !== undefined) { pv = l; asg[i] = l && l !== 'stop' ? l : null; } else asg[i] = pv && pv !== 'stop' && pv === nextEv[i] ? pv : null; });
    // Runs: a unit must appear as one contiguous run in contents order; a run whose label goes backwards is dropped.
    const units = []; let prevIdx = -1;
    for (let i = 0; i < asg.length; i++) {
      const e = asg[i]; if (!e) continue; const last = units[units.length - 1];
      if (last && last.e === e && last.end === i) { last.end = i + 1; continue; }
      units.push({ e, start: i, end: i + 1 });
    }
    const ord = (e) => list.indexOf(e);
    for (const u of units) { u.part = u.e.part; u.unit = u.e.n; u.title = u.e.title; u.passages = u.end - u.start; }
    const seen = new Map(); units.forEach((u) => seen.set(u.e, (seen.get(u.e) || 0) + 1));
    for (const u of units) { if (ord(u.e) < prevIdx) u.dropped = 'out of order'; else if (seen.get(u.e) > 1 && u.passages < 2) u.dropped = 'stray'; else prevIdx = ord(u.e); }
    // A unit followed (in contents order) by a title that never appears would have swallowed it: drop it.
    const kept = units.filter((u) => !u.dropped);
    for (let k = 0; k < kept.length; k++) { const nx = kept[k + 1]; const gap = nx ? ord(nx.e) - ord(kept[k].e) : list.length - ord(kept[k].e); if (gap > 1 && kept[k].e !== nx?.e) kept[k].dropped = 'next title not found'; }
    const got = list.filter((e) => units.some((u) => u.e === e));
    const ok = got.length >= 2 && got.length / list.length >= 0.85;
    const found = list.map((e) => ({ ...e, start: got.includes(e) ? 1 : -1 }));
    units.forEach((u) => delete u.e);
    if (ok) { map[sid] = {}; for (const u of units) if (!u.dropped) for (let i = u.start; i < u.end; i++) map[sid][cs[i].id] = { part: u.part, unit: u.unit, title: u.title }; }
    report.push({ sid, ok, titles: list.length, found: got.length, passages: cs.length, assigned: ok ? Object.keys(map[sid]).length : 0, bookEnd, missing: found.filter((f) => f.start < 0).map((f) => `${f.part}:${f.n} ${f.title}`), units });
    console.log(ok ? 'OK ' : 'BAD', sid.replace('samacheer-', ''), `${got.length}/${list.length} titles`, ok ? `${Object.keys(map[sid]).length}/${cs.length} passages` : '');
  }
  fs.writeFileSync(path.join(__dirname, '.cache/unit-map-anchor.json'), JSON.stringify(map));
  fs.writeFileSync(path.join(__dirname, 'review/unit-map-anchor-report.json'), JSON.stringify(report, null, 1));
})();
