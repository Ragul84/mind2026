// Pure, dependency-free web-citation hardening — no Deno/Supabase imports, so
// it loads identically under Deno (the edge function) and Node (the test
// script below), same pattern as retrieval-scoring.ts.
//
// Hard invariant this whole module exists to enforce: web evidence comes
// ONLY from the provider's structured citation objects (OpenRouter's
// `annotations[].url_citation`). Nothing here ever scans the model's prose
// for a URL it happened to mention — a link written in running text with no
// matching structured annotation is not evidence and must never become a
// card. If `annotations` is empty, absent, or every entry is malformed, the
// only correct output is an empty array — never a fabricated or guessed
// citation.

export type WebEvidenceItem = {
  schemaVersion: 1;
  evidenceId: string;
  kind: 'web';
  rank: number;
  supportingChunkCount: 1;
  excerpt: string;
  /** Always derived from the URL itself, never trusted from provider-supplied
   *  site-name metadata — a provider's "source name" field is display copy
   *  it can put anything in; the hostname the app shows is the one thing
   *  that can't lie about which domain the link actually points to. */
  hostname: string;
  display: { bookTitle: string; officialSourceUrl: string };
  displayFieldProvenance: { bookTitle: string; officialSourceUrl: string };
};

export type EvidenceKind = 'textbook' | 'pyq' | 'web';

const TRACKING_PARAM_RE = /^(utm_[a-z_]+|fbclid|gclid|igshid|mc_[ce]id|ref|ref_src|si|feature)$/i;

/** Strips markup and decodes the handful of entities that show up in scraped
 *  page titles/snippets, collapses whitespace/control characters, and caps
 *  length. Provider-supplied text is untrusted external content — never
 *  assume it arrives pre-sanitized plain text. */
export function sanitizePlainText(input: unknown, maxLen: number): string {
  let text = String(input ?? '');
  // Drop script/style ELEMENTS entirely (tag + content) before the generic
  // tag-strip below — a bare tag-strip would delete "<script>" and
  // "</script>" but leave the script body sitting in the text as if it were
  // real excerpt content.
  text = text.replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, ' ');
  text = text.replace(/<[^>]*>/g, ' ');
  text = text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;/gi, "'");
  text = text.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '');
  text = text.replace(/\s+/g, ' ').trim();
  return text.slice(0, maxLen);
}

/** Normalizes a URL for dedup: http/https only (rejects everything else,
 *  including javascript:/data:/mailto: and malformed strings), lowercased
 *  scheme+host, no fragment, no trailing slash, tracking params stripped so
 *  "example.com/a" and "example.com/a?utm_source=x" collapse to one entry.
 *  Returns null for anything that isn't a valid http(s) URL — the caller
 *  must treat null as "reject this citation", never fall back to the raw
 *  string. */
export function normalizeUrlForDedup(rawUrl: string): string | null {
  let u: URL;
  try {
    u = new URL(String(rawUrl || '').trim());
  } catch {
    return null;
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
  if (!u.hostname) return null;
  u.hash = '';
  const kept = [...u.searchParams.entries()].filter(([key]) => !TRACKING_PARAM_RE.test(key));
  const search = kept.length
    ? '?' + kept.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&')
    : '';
  const path = u.pathname.replace(/\/+$/, '') || '/';
  return `${u.protocol}//${u.hostname.toLowerCase()}${path}${search}`;
}

/** Extracts just the hostname from a URL, independent of any normalization
 *  used for dedup — this is what the app displays. Returns '' (never throws,
 *  never guesses) if the URL can't be parsed. */
export function extractHostname(rawUrl: string): string {
  try {
    return new URL(String(rawUrl || '').trim()).hostname.toLowerCase();
  } catch {
    return '';
  }
}

/** Builds the web evidence array for one turn, from OpenRouter's structured
 *  `annotations` array only. Deduplicates by normalized URL (not raw string
 *  equality — see normalizeUrlForDedup), rejects non-http(s) and malformed
 *  URLs outright, sanitizes title/excerpt to plain text, and always attaches
 *  a hostname computed independently of provider title metadata.
 *
 *  Absent/empty/all-malformed annotations correctly produce `[]` — this
 *  function never has a "fall back to something" branch, by design. */
export function webEvidenceFromAnnotations(annotations: unknown): WebEvidenceItem[] {
  if (!Array.isArray(annotations)) return [];
  const seen = new Set<string>();
  const out: WebEvidenceItem[] = [];
  annotations.forEach((annotation: any, index: number) => {
    const citation = annotation?.url_citation || annotation;
    const rawUrl = String(citation?.url || '').trim();
    if (!rawUrl) return;
    const normalized = normalizeUrlForDedup(rawUrl);
    if (!normalized) return; // malformed or non-http(s) — reject, never guess
    if (seen.has(normalized)) return; // duplicate by normalized URL, not raw string
    seen.add(normalized);
    const hostname = extractHostname(rawUrl);
    if (!hostname) return;
    const title = sanitizePlainText(citation?.title, 200) || hostname;
    const excerpt = sanitizePlainText(citation?.content, 420);
    out.push({
      schemaVersion: 1,
      evidenceId: `web:${normalized}`,
      kind: 'web',
      rank: out.length + 1,
      supportingChunkCount: 1,
      excerpt,
      hostname,
      display: { bookTitle: title, officialSourceUrl: rawUrl },
      displayFieldProvenance: { bookTitle: 'openrouter_url_citation', officialSourceUrl: 'openrouter_url_citation' },
    });
  });
  return out;
}

/** Time-sensitive/current queries that go down the live-search path must
 *  never silently read as "answered from a current source" when the search
 *  itself failed or came back empty. Callers compute this once, after the
 *  web-search attempt, and send it to the client as a distinct SSE event —
 *  never folded into the evidence array, so the UI can render "couldn't
 *  verify this is current" instead of just showing zero source cards (which
 *  reads as "no sources needed", not "verification failed"). */
export type LiveVerificationState =
  | { status: 'not_applicable' }
  | { status: 'ok'; citationCount: number }
  | { status: 'live_verification_failed'; reason: 'search_request_failed'; httpStatus?: number }
  | { status: 'live_sources_unavailable'; reason: 'zero_usable_citations' };

export function computeLiveVerificationState(input: {
  wantedLiveSearch: boolean;
  searchRequestFailed: boolean;
  searchHttpStatus?: number;
  webEvidenceCount: number;
}): LiveVerificationState {
  if (!input.wantedLiveSearch) return { status: 'not_applicable' };
  if (input.searchRequestFailed) {
    return { status: 'live_verification_failed', reason: 'search_request_failed', httpStatus: input.searchHttpStatus };
  }
  if (input.webEvidenceCount === 0) {
    return { status: 'live_sources_unavailable', reason: 'zero_usable_citations' };
  }
  return { status: 'ok', citationCount: input.webEvidenceCount };
}
