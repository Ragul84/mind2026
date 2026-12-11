// Offline test suite for supabase/functions/miga_stream/web-evidence.ts.
// Same pattern as scripts/test-retrieval-scoring.mjs — Node's native TS
// execution + the sibling package.json's "type":"module" makes this a plain
// ESM import, no build step, works identically to how Deno loads the file.
import {
  webEvidenceFromAnnotations,
  sanitizePlainText,
  normalizeUrlForDedup,
  extractHostname,
  computeLiveVerificationState,
} from '../supabase/functions/miga_stream/web-evidence.ts';

let pass = 0, fail = 0;
function check(name, condition, detail) {
  if (condition) { pass++; }
  else { fail++; console.error(`FAIL: ${name}${detail ? ' — ' + JSON.stringify(detail) : ''}`); }
}

// ── duplicate URLs ──────────────────────────────────────────────────────
{
  const out = webEvidenceFromAnnotations([
    { url_citation: { url: 'https://example.com/article', title: 'A', content: 'x' } },
    { url_citation: { url: 'https://example.com/article', title: 'A again', content: 'y' } },
  ]);
  check('exact duplicate URL collapses to 1', out.length === 1, out);
}
{
  const out = webEvidenceFromAnnotations([
    { url_citation: { url: 'https://Example.com/article/', title: 'A' } },
    { url_citation: { url: 'https://example.com/article', title: 'A' } },
    { url_citation: { url: 'https://example.com/article?utm_source=twitter&utm_medium=social', title: 'A' } },
  ]);
  check('case/trailing-slash/tracking-param variants dedup to 1 (normalized URL, not raw string)', out.length === 1, out);
}
{
  const out = webEvidenceFromAnnotations([
    { url_citation: { url: 'https://example.com/a?id=1' } },
    { url_citation: { url: 'https://example.com/a?id=2' } },
  ]);
  check('genuinely different query params are NOT deduped', out.length === 2, out);
}

// ── malformed URL ────────────────────────────────────────────────────────
{
  const out = webEvidenceFromAnnotations([
    { url_citation: { url: 'not a url at all', title: 'Bad' } },
    { url_citation: { url: '', title: 'Empty' } },
    { url_citation: { url: 'ftp://example.com/file', title: 'Wrong scheme' } },
    { url_citation: { url: 'javascript:alert(1)', title: 'XSS attempt' } },
    { url_citation: { url: 'data:text/html,hi', title: 'data URI' } },
  ]);
  check('malformed / non-http(s) URLs are rejected outright, never guessed at', out.length === 0, out);
}
{
  const out = webEvidenceFromAnnotations([
    { url_citation: { url: 'https://valid.example.com/ok', title: 'Good' } },
    { url_citation: { url: 'not-a-url', title: 'Bad' } },
  ]);
  check('one malformed entry does not drop the valid sibling', out.length === 1 && out[0].hostname === 'valid.example.com', out);
}

// ── citation without title ──────────────────────────────────────────────
{
  const out = webEvidenceFromAnnotations([
    { url_citation: { url: 'https://rbi.org.in/notice', content: 'repo rate is 6.5%' } },
  ]);
  check('missing title falls back to hostname, card still emitted', out.length === 1 && out[0].display.bookTitle === 'rbi.org.in', out);
}

// ── citation without excerpt ──────────────────────────────────────────────
{
  const out = webEvidenceFromAnnotations([
    { url_citation: { url: 'https://pib.gov.in/release', title: 'PIB release' } },
  ]);
  check('missing excerpt/content still emits a card with empty excerpt, not dropped', out.length === 1 && out[0].excerpt === '', out);
}

// ── model mentions a URL in prose but provides no structured annotation ──
{
  // This is the invariant check: the function's ONLY input is annotations.
  // A model's raw text output is never passed to it at all, so there is no
  // code path by which prose-mentioned-but-unannotated URLs could become
  // evidence — verified here by confirming the function's signature/behavior
  // ignores everything except the annotations array.
  const modelProseWithUrl = 'You can check https://example.com/rates for the latest figure.';
  const out = webEvidenceFromAnnotations(undefined); // no annotations came back at all
  check('no structured annotations -> zero evidence regardless of prose content (prose is never even passed in)', out.length === 0 && typeof modelProseWithUrl === 'string', out);
}
{
  const out = webEvidenceFromAnnotations([]);
  check('empty annotations array -> zero evidence', out.length === 0, out);
}
{
  const out = webEvidenceFromAnnotations([{ type: 'unrelated_annotation_shape', foo: 'bar' }]);
  check('an annotation with no url_citation/url at all is skipped, not guessed at', out.length === 0, out);
}

// ── sanitize title/excerpt as plain text ──────────────────────────────────
{
  const out = webEvidenceFromAnnotations([
    { url_citation: { url: 'https://news.example.com/a', title: '<b>Bold</b> &amp; Title', content: '<script>alert(1)</script>Repo rate &nbsp;is&nbsp;6.5%\n\n  extra   spaces' } },
  ]);
  check('title strips HTML tags and decodes entities', out[0].display.bookTitle === 'Bold & Title', out[0].display.bookTitle);
  check('excerpt strips tags/scripts and collapses whitespace', out[0].excerpt === 'Repo rate is 6.5% extra spaces', out[0].excerpt);
}
{
  const long = 'x'.repeat(1000);
  const out = webEvidenceFromAnnotations([{ url_citation: { url: 'https://example.com/long', content: long } }]);
  check('excerpt is capped at 420 chars', out[0].excerpt.length === 420, out[0].excerpt.length);
}

// ── hostname extracted independently from provider metadata ──────────────
{
  const out = webEvidenceFromAnnotations([
    { url_citation: { url: 'https://www.rbi.org.in/Scripts/notice.aspx', title: 'Reserve Bank Official Site' } },
  ]);
  check('hostname is computed from the URL, present alongside a real title (not just as a fallback)',
    out[0].hostname === 'www.rbi.org.in' && out[0].display.bookTitle === 'Reserve Bank Official Site', out[0]);
}
check('extractHostname handles a bad URL by returning empty string, not throwing', extractHostname('not a url') === '');
check('extractHostname is case-normalized', extractHostname('https://EXAMPLE.com/x') === 'example.com');

// ── multiple citations from same domain ───────────────────────────────────
{
  const out = webEvidenceFromAnnotations([
    { url_citation: { url: 'https://pib.gov.in/release-1', title: 'Release 1' } },
    { url_citation: { url: 'https://pib.gov.in/release-2', title: 'Release 2' } },
  ]);
  check('two distinct pages on the same domain both survive (same-domain is not a dedup key, same-URL is)', out.length === 2, out);
}

// ── search 402 / timeout / succeeds with 0 citations (verification state) ─
{
  const state = computeLiveVerificationState({ wantedLiveSearch: false, searchRequestFailed: false, webEvidenceCount: 0 });
  check('question did not need live search -> not_applicable', state.status === 'not_applicable', state);
}
{
  const state = computeLiveVerificationState({ wantedLiveSearch: true, searchRequestFailed: true, searchHttpStatus: 402, webEvidenceCount: 0 });
  check('search request itself failed (e.g. 402) -> live_verification_failed, carries the status', state.status === 'live_verification_failed' && state.httpStatus === 402, state);
}
{
  const state = computeLiveVerificationState({ wantedLiveSearch: true, searchRequestFailed: true, searchHttpStatus: 504, webEvidenceCount: 0 });
  check('search request timeout (504) -> live_verification_failed', state.status === 'live_verification_failed' && state.httpStatus === 504, state);
}
{
  const state = computeLiveVerificationState({ wantedLiveSearch: true, searchRequestFailed: false, webEvidenceCount: 0 });
  check('search call succeeded but returned zero usable citations -> live_sources_unavailable, not silently ok', state.status === 'live_sources_unavailable', state);
}
{
  const state = computeLiveVerificationState({ wantedLiveSearch: true, searchRequestFailed: false, webEvidenceCount: 3 });
  check('search succeeded with real citations -> ok with count', state.status === 'ok' && state.citationCount === 3, state);
}

// ── textbook + web evidence in the same response ──────────────────────────
{
  // This module only builds the web half; confirms its output is a plain
  // array that composes with a textbook-evidence array via simple spread,
  // matching how index.ts's emitEvidence() combines them
  // (`[...supportedEvidence, ...externalEvidence]`) — both carry `kind` so
  // the client can tell them apart, and both are schemaVersion 1.
  const textbookEvidenceStub = [{ schemaVersion: 1, evidenceId: 'textbook:x', kind: 'textbook', display: { board: 'ncert', classLevel: 10 } }];
  const webEvidence = webEvidenceFromAnnotations([{ url_citation: { url: 'https://example.com/a', title: 'A' } }]);
  const combined = [...textbookEvidenceStub, ...webEvidence];
  check('textbook + web evidence combine into one array with distinct kind values',
    combined.length === 2 && combined[0].kind === 'textbook' && combined[1].kind === 'web', combined);
}

// ── sanitizePlainText / normalizeUrlForDedup as standalone units ─────────
check('sanitizePlainText handles null/undefined without throwing', sanitizePlainText(null, 50) === '' && sanitizePlainText(undefined, 50) === '');
check('sanitizePlainText strips control characters', sanitizePlainText('a\x00\x01b', 50) === 'ab');
check('normalizeUrlForDedup rejects mailto:', normalizeUrlForDedup('mailto:a@b.com') === null);
check('normalizeUrlForDedup accepts a bare https URL', normalizeUrlForDedup('https://a.com') === 'https://a.com/');

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
