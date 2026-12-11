/**
 * Bridge Shaalaa v2 pools → UI Samacheer keys with Bookback provenance.
 * Source: quiz:subject:samacheer:v2:class{N}:{book}
 * Dest:   quiz:subject:{subject}:samacheer:class{N}
 * Social Science chapters: unit 1 history, 2 geography, 3 polity, 4 economics.
 */
const fs = require("fs");

const env = {};
for (const line of fs.readFileSync("C:/mindwhite/.env", "utf8").split(/\r?\n/)) {
  const m = line.match(/^([^#=]+)=(.*)$/);
  if (m) env[m[1].trim()] = m[2].trim().replace(/^["']|["']$/g, "");
}
const url = env.EXPO_PUBLIC_UPSTASH_REDIS_REST_URL.replace(/\/$/, "");
const token = env.EXPO_PUBLIC_UPSTASH_REDIS_REST_TOKEN;

function qtext(q) {
  return String(q.question_text || q.question || "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function classifySocialScience(chapterTitle) {
  const ch = String(chapterTitle || "");
  const m = ch.match(/•\s*(\d+)/) || ch.match(/\b(\d+)\.\d+/);
  const unit = m ? Number(m[1]) : 0;
  if (unit === 1) return "history";
  if (unit === 2) return "geography";
  if (unit === 3) return "polity";
  if (unit === 4) return "economics";
  const t = ch.toLowerCase();
  if (/constitution|judiciary|rights|government|secular|democracy|civics|parliament|election|foreign policy|human rights/.test(t))
    return "polity";
  if (/climate|weather|soil|rock|ocean|agriculture|population|transport|continent|planet|solar|landform|resource|map|geography/.test(t))
    return "geography";
  if (/economy|globalization|money|bank|development|trade|poverty|employment/.test(t)) return "economics";
  return "history";
}

function mapBookToSubjects(bookSlug, q) {
  const s = bookSlug.toLowerCase();
  if (s.startsWith("social-science")) return [classifySocialScience(q.chapter_title)];
  if (s.startsWith("mathematics") || s.includes("business-mathematics")) return ["maths"];
  if (s.startsWith("science") && !s.includes("computer")) return ["science"];
  if (s.startsWith("english")) return ["english"];
  if (s.startsWith("physics")) return ["physics"];
  if (s.startsWith("chemistry")) return ["chemistry"];
  if (s.startsWith("biology") || s.startsWith("botany") || s.startsWith("zoology")) return ["biology"];
  if (s.startsWith("economics")) return ["economics"];
  if (s.startsWith("computer")) return ["computer"];
  if (s.startsWith("tamil")) return ["tamil"];
  if (s.startsWith("history")) return ["history"];
  if (s.startsWith("geography")) return ["geography"];
  if (s.startsWith("political") || s.startsWith("civics") || s.startsWith("polity")) return ["polity"];
  // accountancy/commerce — no UI topic in base map for 11-12 currently beyond economics; skip
  return [];
}

function tagBookback(q) {
  return {
    ...q,
    source: "shaalaa",
    source_type: "bookback-shaalaa",
    source_tier: "bookback",
    source_schema: "shaalaa",
    exam_types: Array.isArray(q.exam_types) ? q.exam_types : ["samacheer"],
  };
}

async function pipeline(cmds) {
  const r = await fetch(url + "/pipeline", {
    method: "POST",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify(cmds),
  });
  const j = await r.json();
  if (!r.ok) throw new Error("pipeline " + r.status + " " + JSON.stringify(j).slice(0, 300));
  return j;
}

async function llen(key) {
  const j = await pipeline([["LLEN", key]]);
  return j[0]?.result ?? 0;
}

async function lrangeAll(key) {
  const j = await pipeline([["LRANGE", key, 0, -1]]);
  return (j[0]?.result || []).map((s) => {
    try {
      return JSON.parse(s);
    } catch {
      return { question_text: String(s) };
    }
  });
}

async function rpush(key, items) {
  const BATCH = 30;
  let last = null;
  for (let i = 0; i < items.length; i += BATCH) {
    const slice = items.slice(i, i + BATCH).map((q) => JSON.stringify(q));
    const j = await pipeline([["RPUSH", key, ...slice]]);
    last = j[0]?.result;
  }
  return last;
}

async function scanV2() {
  let cursor = "0";
  const found = [];
  do {
    const j = await pipeline([["SCAN", cursor, "MATCH", "quiz:subject:samacheer:v2:*", "COUNT", "500"]]);
    const pair = j[0].result;
    cursor = pair[0];
    for (const k of pair[1] || []) found.push(k);
  } while (cursor !== "0");
  return [...new Set(found)];
}

(async () => {
  const v2keys = await scanV2();
  console.log("v2 keys", v2keys.length);

  /** @type {Record<string, any[]>} */
  const buckets = {};
  const stats = { sources: 0, mapped: 0, skippedBook: 0, byDest: {} };

  for (const key of v2keys) {
    const m = key.match(/quiz:subject:samacheer:v2:class(\d+):(.+)$/);
    if (!m) continue;
    const cls = m[1];
    const bookSlug = m[2];
    const items = await lrangeAll(key);
    stats.sources += items.length;
    for (const q of items) {
      if (!Array.isArray(q.options) || q.options.length < 2) continue;
      const subjects = mapBookToSubjects(bookSlug, q);
      if (!subjects.length) {
        stats.skippedBook++;
        continue;
      }
      for (const sub of subjects) {
        const dest = `quiz:subject:${sub}:samacheer:class${cls}`;
        if (!buckets[dest]) buckets[dest] = [];
        buckets[dest].push(tagBookback(q));
        stats.mapped++;
      }
    }
  }

  const summary = { at: new Date().toISOString(), stats, destinations: {} };

  for (const [dest, items] of Object.entries(buckets)) {
    const before = await llen(dest);
    const existing = await lrangeAll(dest);
    const seen = new Set();
    let existingBB = 0;
    for (const q of existing) {
      const t = qtext(q);
      if (t) seen.add(t);
      const type = String(q.source_type || "").toLowerCase();
      const tier = String(q.source_tier || "").toLowerCase();
      const source = String(q.source || "").toLowerCase();
      if (tier.includes("bookback") || type.startsWith("bookback") || source.includes("shaalaa")) existingBB++;
    }
    const fresh = [];
    for (const q of items) {
      const t = qtext(q);
      if (!t || seen.has(t)) continue;
      seen.add(t);
      fresh.push(q);
    }
    if (fresh.length) await rpush(dest, fresh);
    const after = await llen(dest);
    summary.destinations[dest] = {
      before,
      existingBookback: existingBB,
      candidates: items.length,
      fresh: fresh.length,
      after,
      delta: after - before,
    };
    console.log(
      dest,
      "before",
      before,
      "bbWas",
      existingBB,
      "fresh",
      fresh.length,
      "after",
      after,
    );
  }

  fs.writeFileSync(
    "C:/Users/ragul/agent-tools/mindwhite-audit/bookback-bridge-result.json",
    JSON.stringify(summary, null, 2),
  );
  console.log("DONE mapped", stats.mapped, "from", stats.sources, "skipped", stats.skippedBook);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
