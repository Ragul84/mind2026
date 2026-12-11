// pyq-embed: gte-small embeddings for the offline PYQ -> textbook matcher (Exam Intelligence).
// - Same model and settings as textbook_chunks.embedding_gte: Supabase.ai "gte-small",
//   mean_pool + normalize, 384 dims, input truncated to 2000 chars.
// - Runs inside Supabase (no external API, no API key, no cost per call).
// - Private: the bearer token must equal the PYQ_EMBED_TOKEN secret (random, held only by the operator).
//   Anon keys and user JWTs are refused, so the public cannot use it. No CORS headers: it is not callable from browsers.
// - Small batches only (max 2 texts, 2000 chars each), processed sequentially. Writes nothing.
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import postgres from "https://deno.land/x/postgresjs@v3.4.4/mod.js";

const MAX_TEXTS = 2; // measured: 4 x 2000-char texts exceed the per-request CPU limit (HTTP 503)
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

let session: any = null;

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const key = Deno.env.get("PYQ_EMBED_TOKEN") || "";
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!key || !timingSafeEqual(token, key)) return json({ error: "forbidden" }, 403);

  let body: any;
  try { body = await req.json(); } catch { return json({ error: "bad_json" }, 400); }

  // Owner-approved (2026-12-03) textbook retrieval maintenance. Fixed statements only; no caller SQL.
  //  - db_stats: database/table/index sizes and build settings (read-only)
  //  - apply_hnsw: migration 20261203120000 (HNSW on embedding_gte + index-friendly matcher)
  //  - rollback_hnsw: drops that index and restores the previous matcher definition
  //  - write_gte: sets embedding_gte for chunks that have none (never overwrites, never touches content)
  // Incident support (2026-12-03): list active queries; cancel only our own backfill UPDATEs on textbook_chunks.
  if (body?.action === "activity" || body?.action === "cancel_backfill_updates") {
    const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { prepare: false, max: 1, connect_timeout: 20 });
    try {
      await sql.unsafe("set statement_timeout = '15s'");
      const rows = await sql`select pid, usename, application_name, state, wait_event_type, wait_event,
          extract(epoch from (now() - query_start))::int as secs, left(regexp_replace(query, '\\s+', ' ', 'g'), 160) as query
        from pg_stat_activity where datname = current_database() and pid <> pg_backend_pid() and state <> 'idle'
        order by query_start nulls last`;
      const [conn] = await sql`select count(*)::int as total, (select setting::int from pg_settings where name = 'max_connections') as max from pg_stat_activity`;
      if (body.action === "activity") return json({ conn, active: rows });
      const ours = rows.filter((r: any) => /update public\.textbook_chunks as t set embedding_gte/i.test(r.query));
      const cancelled = [];
      for (const r of ours) { const [c] = await sql`select pg_cancel_backend(${r.pid}) as ok`; cancelled.push({ pid: r.pid, ok: c.ok, secs: r.secs }); }
      return json({ cancelled });
    } catch (e) {
      return json({ error: String((e as Error)?.message || e) }, 500);
    } finally {
      await sql.end({ timeout: 1 });
    }
  }

  if (["db_stats", "apply_hnsw", "rollback_hnsw", "write_gte", "probe"].includes(body?.action)) {
    const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { prepare: false, max: 1 });
    try {
      if (body.action === "db_stats") {
        const [db] = await sql`select pg_size_pretty(pg_database_size(current_database())) as db, pg_database_size(current_database()) as db_bytes`;
        const [tbl] = await sql`select pg_size_pretty(pg_total_relation_size('public.textbook_chunks')) as total, pg_size_pretty(pg_relation_size('public.textbook_chunks')) as heap`;
        const idx = await sql`select indexrelname as name, pg_size_pretty(pg_relation_size(indexrelid)) as size from pg_stat_user_indexes where relname = 'textbook_chunks'`;
        const settings = await sql`select name, setting, unit from pg_settings where name in ('maintenance_work_mem','max_parallel_maintenance_workers','shared_buffers')`;
        const [cov] = await sql`select count(*)::int as total, count(embedding_gte)::int as gte from public.textbook_chunks`;
        return json({ db, tbl, idx, settings, cov });
      }
      if (body.action === "apply_hnsw") {
        await sql.unsafe("set statement_timeout = 0");
        // Small instance: a parallel build cannot allocate its shared segment. Build single-threaded with 64 MB,
        // and drop an INVALID leftover from an interrupted concurrent build first ("if not exists" would skip it).
        await sql.unsafe("set maintenance_work_mem = '64MB'");
        await sql.unsafe("set max_parallel_maintenance_workers = 0");
        const [left] = await sql`select i.indisvalid from pg_index i join pg_class c on c.oid = i.indexrelid where c.relname = 'textbook_chunks_embedding_gte_hnsw'`;
        if (left && !left.indisvalid) await sql.unsafe("drop index concurrently if exists public.textbook_chunks_embedding_gte_hnsw");
        const t0 = Date.now();
        await sql.unsafe("create index concurrently if not exists textbook_chunks_embedding_gte_hnsw on public.textbook_chunks using hnsw (embedding_gte vector_cosine_ops) with (m = 16, ef_construction = 64)");
        const built = Date.now() - t0;
        await sql.unsafe(`create or replace function public.match_textbook_chunks_gte(query_embedding vector(384), match_count integer, filter_language text, filter_board text default null)
returns table (id text, source_id text, board text, class_level integer, subject text, chapter text, language text, chunk_type text, content text, similarity double precision)
language plpgsql stable as $f$
begin
  perform set_config('hnsw.ef_search', '100', true);
  perform set_config('hnsw.iterative_scan', 'relaxed_order', true);
  return query
    select c.id, c.source_id, c.board, c.class_level, c.subject, c.chapter, c.language, c.chunk_type, c.content,
           1 - (c.embedding_gte <=> query_embedding) as similarity
    from public.textbook_chunks as c
    where c.embedding_gte is not null
      and (filter_language is null or c.language = filter_language)
      and (filter_board is null or c.board = filter_board)
    order by c.embedding_gte <=> query_embedding
    limit greatest(coalesce(match_count, 6), 1);
end;
$f$`);
        const [valid] = await sql`select indisvalid from pg_index where indexrelid = 'public.textbook_chunks_embedding_gte_hnsw'::regclass`;
        return json({ ok: true, build_ms: built, index_valid: valid?.indisvalid });
      }
      if (body.action === "rollback_hnsw") {
        await sql.unsafe("drop index concurrently if exists public.textbook_chunks_embedding_gte_hnsw");
        await sql.unsafe(`create or replace function public.match_textbook_chunks_gte(query_embedding vector(384), match_count integer, filter_language text, filter_board text default null)
returns table (id text, source_id text, board text, class_level integer, subject text, chapter text, language text, chunk_type text, content text, similarity double precision)
language sql stable as $f$
  select c.id, c.source_id, c.board, c.class_level, c.subject, c.chapter, c.language, c.chunk_type, c.content,
         1 - (c.embedding_gte <=> query_embedding) as similarity
  from public.textbook_chunks as c
  where c.embedding_gte is not null
    and (filter_language is null or c.language = filter_language)
    and (filter_board is null or c.board = filter_board)
  order by c.embedding_gte <=> query_embedding asc, c.id asc
  limit greatest(coalesce(match_count, 6), 1);
$f$`);
        return json({ ok: true, rolled_back: true });
      }
      if (body.action === "probe") {
        // EXPLAIN ANALYZE of the live RPC body for one vector, inside a read-only transaction.
        const v = Array.isArray(body.vector) && body.vector.length === 384 ? `[${body.vector.map(Number).join(",")}]` : null;
        if (!v) return json({ error: "vector_required" }, 400);
        const out: any = {};
        await sql.begin(async (tx: any) => {
          await tx.unsafe("set local transaction read only");
          await tx.unsafe("set local hnsw.ef_search = 100");
          await tx.unsafe("set local hnsw.iterative_scan = relaxed_order");
          const lang = body.language === "tamil" ? "tamil" : "english";
          const plan = await tx.unsafe(`explain (analyze, format text) select c.id from public.textbook_chunks c where c.embedding_gte is not null and c.language = '${lang}' order by c.embedding_gte <=> $1::vector limit 24`, [v]);
          out.plan = plan.map((r: any) => r["QUERY PLAN"]).filter((l: string) => !l.includes("::vector"));
        });
        return json(out);
      }
      if (body.action === "write_gte") {
        // rows: [{id, v:[384 finite numbers, unit norm]}]; only fills NULL embedding_gte; returns ids actually written.
        const rows = Array.isArray(body.rows) ? body.rows.slice(0, 200) : [];
        const valid = rows.filter((r: any) => typeof r?.id === "string" && Array.isArray(r.v) && r.v.length === 384 && r.v.every(Number.isFinite)
          && Math.abs(Math.hypot(...r.v) - 1) < 0.01);
        if (!valid.length) return json({ ok: true, written: [], rejected: rows.length });
        const values = valid.map((r: any) => [r.id, `[${r.v.join(",")}]`]);
        const res = await sql`update public.textbook_chunks as t set embedding_gte = v.emb::vector
          from (values ${sql(values)}) as v(id, emb) where t.id = v.id and t.embedding_gte is null returning t.id`;
        return json({ ok: true, written: res.map((r: any) => r.id), rejected: rows.length - valid.length });
      }
    } catch (e) {
      return json({ error: String((e as Error)?.message || e) }, 500);
    } finally {
      await sql.end({ timeout: 1 });
    }
  }

  // Read-only retrieval diagnostics (fixed statements only, no caller SQL): index list, pgvector version,
  // and the plan of the textbook semantic search with and without the id tie-break.
  if (body?.action === "diag") {
    const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { prepare: false, max: 1 });
    try {
      const v = Array.isArray(body.vector) && body.vector.length === 384 ? `[${body.vector.map(Number).join(",")}]` : null;
      if (!v) return json({ error: "vector_required" }, 400);
      const indexes = await sql`select indexname, indexdef from pg_indexes where tablename = 'textbook_chunks'`;
      const ext = await sql`select extversion from pg_extension where extname = 'vector'`;
      const settings = await sql`select name, setting from pg_settings where name in ('statement_timeout','work_mem','max_parallel_workers_per_gather')`;
      const out: any = { indexes, pgvector: ext[0]?.extversion, settings };
      await sql.begin(async (tx: any) => {
        await tx.unsafe("set local transaction read only");
        await tx.unsafe("set local statement_timeout = '60s'");
        const q1 = await tx.unsafe(`explain (analyze, buffers, format text) select c.id from public.textbook_chunks c where c.embedding_gte is not null and c.language = 'english' order by c.embedding_gte <=> $1::vector asc, c.id asc limit 24`, [v]);
        out.planWithTieBreak = q1.map((r: any) => r["QUERY PLAN"]);
        const q2 = await tx.unsafe(`explain (analyze, buffers, format text) select c.id from public.textbook_chunks c where c.embedding_gte is not null and c.language = 'english' order by c.embedding_gte <=> $1::vector limit 24`, [v]);
        out.planIndexOrder = q2.map((r: any) => r["QUERY PLAN"]);
      });
      return json(out);
    } catch (e) {
      return json({ error: String((e as Error)?.message || e) }, 500);
    } finally {
      await sql.end({ timeout: 1 });
    }
  }
  const texts: string[] = Array.isArray(body?.texts) ? body.texts.map((t: unknown) => String(t ?? "")) : [];
  if (!texts.length) return json({ error: "no_texts" }, 400);
  if (texts.length > MAX_TEXTS) return json({ error: `max_${MAX_TEXTS}_texts` }, 400);

  session ??= new (globalThis as any).Supabase.ai.Session("gte-small");
  const embeddings: (number[] | null)[] = [];
  for (const text of texts) {
    try {
      const value = await session.run(text.slice(0, 2000), { mean_pool: true, normalize: true });
      const v = Array.isArray(value) ? value : Array.from(value ?? []);
      embeddings.push(v.length === 384 && v.every(Number.isFinite) ? v : null);
    } catch {
      embeddings.push(null);
    }
  }
  return json({ model: "gte-small", dims: 384, normalize: true, mean_pool: true, embeddings });
});
