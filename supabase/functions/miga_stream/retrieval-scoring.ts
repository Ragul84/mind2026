// Pure textbook-retrieval scoring logic, extracted from index.ts on
// 2026-09-03 so it can be tested fast and offline (no Deno, no network, no
// live LLM call) instead of only through the full miga_stream endpoint.
//
// Everything in this file is a pure function over strings/arrays — no
// Deno.*, no Supabase client, no I/O. index.ts imports these; a Node test
// script (scripts/test-retrieval-scoring.mjs) imports the exact same file
// directly, so a fix verified here is guaranteed to be the fix that ships.
//
// Node 24 runs .ts files with type-stripping natively — no build step
// needed for either runtime to consume this file.

export type RetrievalQueryBundle = {
  retrievalQuery: string;
  exactPhrase: string;
  terms: string[];
  aliasTokens: string[];
  numericTokens: string[];
  eligible: boolean;
};

export type GroundedTextbookChunk = { id?: string; source_id?: string; content?: string; similarity?: number; [key: string]: any };

// Stopword set for textbook ranking + the cheap "is this a textbook question at all"
// pre-check. Includes common English words AND conversational/non-academic words, so
// gte (which scores everything ~0.9) can't drag chit-chat into grounding.
export const TEXTBOOK_RANK_STOP = new Set(["about","above","after","again","against","along","among","around","because","been","before","being","below","between","both","could","describe","during","explain","following","from","further","have","having","highlight","into","its","itself","mentioned","more","most","only","other","over","provide","reference","same","section","should","some","specific","such","than","that","their","them","then","there","these","they","this","those","through","under","until","using","what","when","where","which","while","with","within","would","your","structure","current","primary","argument","compare","setup","exact","page","are","you","and","the","for","can","will","does","did","was","were","has","had","who","whom","whose","here","also","them","just","give","get","tell","show","need","want",
  "study","studying","studies","tips","tip","help","please","motivate","motivated","motivation","make","made","best","good","great","today","tomorrow","yesterday","plan","planning","time","feel","feeling","eat","food","meal","breakfast","lunch","dinner","sleep","stay","keep","start","begin","hello","thanks","thank","doing","like","really","very","much","many","know","think","things","stuff","idea","ideas","ready","focus","hard","easy","fast","quick","learn","learning","understand","remember",
  // App/UI/meta words — questions ABOUT the app itself are never textbook questions.
  // (Deliberately excludes ambiguous academic-adjacent words like load, force, device,
  // network, response, energy, test — those can be genuine subjects.)
  "lag","lagg","lagging","laggy","glitch","glitchy","glitches","bug","bugs","buggy","crash","crashing","crashed","expo","app","apps","application","freeze","freezing","frozen","stuck","hang","hanging","dots","emoji","wifi","keyboard","scroll","scrolling","tap","click","button","animation","laggs","lags","reply","replies","reload","loading","slow","slower","slowly","laggier","choppy","jerky","smooth","phone","mobile","internet","internets","testing","lmao","lol","haha","wtf","bro",
  // High-frequency plain-English filler that shows up in meta/casual sentences.
  // Deliberately EXCLUDES words that double as science topics (work, power, current,
  // force, energy, wave, field, cell, load, matter, motion…) so real questions still
  // ground; these are only conversational glue.
  "take","takes","taken","took","taking","long","longer","longest","reason","reasons","here","does","maybe","perhaps","kinda","gonna","wanna","actually","seem","seems","seemed","look","looks","looking","come","comes","came","coming","want","wants","wanted","way","ways","back","again","still","pretty","kind","sort","thing","things","lot","lots","bit","stuff","gotta","cant","cannot","wont","dont","doesnt","isnt","arent"]);
export const TEXTBOOK_SHORT_QUERY_ALLOW = new Set(["dpsp", "fr", "dna", "gdp"]);
export const TEXTBOOK_QUERY_LEADIN_RE = /^(?:please\s+|kindly\s+)?(?:teach me|teach|help me learn|help me revise|explain|describe|discuss|define|state|tell me about|tell me|write about|give me|what is|what are|how to|why is|why are|short note on|brief note on|notes on|note on|according to|from)\b[\s:,-]*/i;
export const TEXTBOOK_QUERY_ARTICLE_RE = /\b(?:article|art\.?)\s*(\d{1,3})\b/i;
export const TEXTBOOK_QUERY_YEAR_RE = /\b(1[5-9]\d{2}|20\d{2})\b/g;
export const TEXTBOOK_QUERY_NUMBERED_RE = /\b(?:chapter|unit|lesson|theme|part|book|class|standard|section|article|amendment|act|rule)\s*(\d{1,3}|[ivxlcdm]{1,6})\b/ig;

export const normalizeTextbookQuery = (prompt: string) => String(prompt || "")
  .normalize("NFKC")
  .replace(/[“”‘’]/g, '"')
  .replace(/[_•·]/g, " ")
  .replace(/[^\p{L}\p{N}\s-]/gu, " ")
  .replace(/\s+/g, " ")
  .trim();

export const stripTextbookLeadins = (value: string) => {
  let out = normalizeTextbookQuery(value);
  for (let i = 0; i < 3; i++) {
    const next = out.replace(TEXTBOOK_QUERY_LEADIN_RE, "").replace(/^(?:the|a|an)\s+/i, "").trim();
    if (next === out) break;
    out = next;
  }
  return out;
};

export const expandTextbookAlias = (token: string) => {
  const key = String(token || "").toLowerCase();
  if (key === "dpsp") return ["directive principles of state policy"];
  if (key === "fr") return ["fundamental rights"];
  if (key === "dna") return ["dna", "deoxyribonucleic acid"];
  if (key === "gdp") return ["gdp", "gross domestic product"];
  return [];
};

export const buildTextbookRetrievalBundle = (prompt: string): RetrievalQueryBundle => {
  const raw = normalizeTextbookQuery(prompt);
  const stripped = stripTextbookLeadins(raw);
  const lower = stripped.toLowerCase();
  const aspect = classifyEvidenceAspect(prompt);
  const words = lower.match(/[a-z][a-z-]{1,}|[a-z]{2,}\d{1,3}|\d{2,}|[a-z]{2,}/g) || [];
  const numeric = Array.from(new Set([
    ...(lower.match(TEXTBOOK_QUERY_YEAR_RE) || []),
    ...((lower.match(TEXTBOOK_QUERY_ARTICLE_RE)?.[1] ? [lower.match(TEXTBOOK_QUERY_ARTICLE_RE)![1]] : [])),
    ...(Array.from(lower.matchAll(TEXTBOOK_QUERY_NUMBERED_RE)).map((m) => m[1].toLowerCase()).filter(Boolean)),
  ]));
  const aliasTokens = Array.from(new Set(words.flatMap((w) => expandTextbookAlias(w))));
  const baseTokens = words.filter((w) => !TEXTBOOK_RANK_STOP.has(w));
  const substantiveBaseTokens = aspect === "causal"
    ? baseTokens.filter((w) => !CAUSAL_QUERY_GLUE_WORDS.has(w))
    : baseTokens;
  const combined = Array.from(new Set([...substantiveBaseTokens, ...numeric, ...aliasTokens.flatMap((x) => x.split(/\s+/g))].filter(Boolean)));
  const retrievalCore = aliasTokens[0] || (aspect === "causal" && substantiveBaseTokens.length ? substantiveBaseTokens.join(" ") : stripped);
  const retrievalQuery = aliasTokens.length ? `${retrievalCore}\n${aliasTokens.join("\n")}\n${stripped}` : retrievalCore;
  const eligible = combined.length > 0 || TEXTBOOK_SHORT_QUERY_ALLOW.has(lower) || /\d{2,}/.test(stripped);
  return {
    retrievalQuery,
    exactPhrase: retrievalCore.toLowerCase(),
    terms: combined,
    aliasTokens,
    numericTokens: numeric,
    eligible,
  };
};

export const TOC_LIKE_RE = /\b(contents|table of contents|chapter outline)\b/i;
export const EXERCISE_LIKE_RE = /\b(answer the following|choose the correct answer|evaluate yourself|fill in the blanks|match the following|exercise|mcq)\b/i;
export const OBJECTIVE_LIKE_RE = /\blearning objectives?\b|\bthe learner will be able to\b/i;
export const CONCEPT_MAP_RE = /\bconcept map\b/i;
export const GLOSSARY_INDEX_RE = /\bglossary\b|\bindex\b/i;
export const SUMMARY_LIKE_RE = /^\s*summary\b|\bsummary\b/i;
export const PROPOSITION_RE = /\b(is|are|was|were|means|refers to|defined as|denotes|consists of|comprises|includes|forms|occurs|happens|results in|leads to|causes|explains|shows|describes|relates to|is called|implies)\b/i;
export const CAUSAL_MARKERS_RE = /\b(because|due to|due to the|led to|leads to|resulted in|results in|caused|causes|therefore|as a result|triggered|stems from|originated from)\b/i;
export const DEFINITION_MARKERS_RE = /\b(is|are|was|were|means|refers to|defined as|denotes|consists of|comprises|includes|forms|is called)\b/i;
export const COMPARISON_MARKERS_RE = /\b(whereas|while|in contrast|compared to|versus|vs\.?|however)\b/i;
export const MECHANISM_MARKERS_RE = /\b(because|due to|therefore|as a result|through|by|causes|leads to|results in|occurs when|happens when)\b/i;
export const CLASSIFICATION_MARKERS_RE = /\b(classification|classifies|types of|kinds of|categories of|grouped into|divided into)\b/i;

export function normalizeEvidenceText(value: unknown) {
  return String(value || "").replace(/\s+/g, " ").trim().toLowerCase()
    // Same event, different wording (2026-12-08): questions say "First World War", Samacheer prints "World War I".
    // Applied to both question and passage, so either phrasing matches the other.
    .replace(/\b(?:second world war|world war (?:ii|2|two))\b/g, 'world war ii')
    .replace(/\b(?:first world war|world war (?:i|1|one))\b(?!i)/g, 'world war i');
}

export function classifyEvidenceAspect(prompt: string) {
  const text = normalizeEvidenceText(prompt);
  if (/\b(compare|comparison|difference|distinguish|versus|vs\.?|differentiate|contrast)\b/i.test(text)) return 'comparison';
  if (/\b(why|cause|causes|because|reason|reasons|lead to|led to)\b/i.test(text)) return 'causal';
  if (/\b(type|types|classification|kinds?|categories?)\b/i.test(text)) return 'classification';
  // Checked before 'mechanism': reproduced live 2026-09-03 on "What is
  // photosynthesis? Explain the process." — "process" alone tripped the
  // mechanism regex below, classifying a plain definition question as
  // 'mechanism'. Mechanism's marker regex (because/due to/therefore/occurs
  // when...) then correctly fails against ordinary descriptive textbook
  // prose, since that prose was never written to explain WHY something
  // happens, just WHAT it is — so every real candidate lost on aspectMatch
  // even though they were all good passages. "what is"/"define" is a much
  // more specific, deliberate signal than the generic mechanism trigger
  // words ("how", "process", "work", "occurs"), which routinely appear as a
  // vague trailing clause on what is really a definition question in natural
  // phrasing. A genuine mechanism question ("How does X work?", "What
  // process causes X to occur?") doesn't contain "what is"/"define"/"meaning
  // of" and is completely unaffected by this reordering.
  if (/\b(define|definition|what is|what are|meaning of)\b/i.test(text)) return 'definition';
  if (/\b(how|mechanism|process|work|occurs|occur)\b/i.test(text)) return 'mechanism';
  return 'explanation';
}

export const CAUSAL_QUERY_GLUE_WORDS = new Set([
  "why",
  "does",
  "do",
  "did",
  "occur",
  "occurs",
  "occurred",
  "happen",
  "happens",
  "happened",
  "happening",
  "cause",
  "causes",
  "caused",
  "reason",
  "reasons",
]);

export function groundingTermsForPrompt(prompt: string, bundle = buildTextbookRetrievalBundle(prompt)) {
  const aspect = classifyEvidenceAspect(prompt);
  const terms = aspect === "causal"
    ? bundle.terms.filter((term) => !CAUSAL_QUERY_GLUE_WORDS.has(normalizeEvidenceText(term)))
    : bundle.terms;
  return { aspect, terms };
}

// Marker near ANY occurrence of the term, not just the first (2026-12-08). Samacheer pages start with a running
// header that repeats the chapter title ("183 Microorganisms ..."), so the first occurrence is almost always the
// header and the definition sentence further down the page was never seen.
export function markerNearAnyOccurrence(re: RegExp, text: string, term: string, radius = 140) {
  if (!term) return re.test(windowAroundTerm(text, term, radius));
  const positions = findAllIndices(text, term);
  if (!positions.length) return re.test(windowAroundTerm(text, term, radius));
  return positions.some((idx) => re.test(text.slice(Math.max(0, idx - radius), Math.min(text.length, idx + term.length + radius))));
}

export function windowAroundTerm(text: string, term: string, radius = 140) {
  const idx = text.indexOf(term);
  if (idx < 0) return text.slice(0, Math.min(text.length, 280));
  const start = Math.max(0, idx - radius);
  const end = Math.min(text.length, idx + term.length + radius);
  return text.slice(start, end);
}

// Canonical form used ONLY for exact-phrase matching (never for term/coverage
// counting, which stays on the plain lowercased text). Query-side normalization
// elsewhere turns a possessive/contraction apostrophe into a dropped token
// ("Newton's" -> "Newton" + discarded "s"), while chunk content keeps the
// apostrophe verbatim ("Newton's second law") — so a straight substring check
// between the two never matches even for the exact section heading. Folding an
// apostrophe that sits BETWEEN two letters (possessive or contraction) into the
// surrounding word, identically on both sides of the comparison, fixes that
// without touching token boundaries between separate words. Generic across any
// possessive/contraction phrase — no topic-specific casing.
// Canonical form used ONLY for exact-phrase matching (never for term/coverage
// counting, which stays on the plain lowercased text). buildTextbookRetrievalBundle
// already turns an apostrophe into a bare SPACE when it builds exactPhrase
// ("Newton's" -> "Newton" + "s", i.e. "newton s"), and — for causal questions —
// already strips glue words ("why", "does", "occur"...) via its own
// causal-normalization before exactPhrase is formed. Both of those are correct
// and must be preserved, so this does NOT re-derive the phrase from the raw
// prompt; it only makes the CANDIDATE TEXT's apostrophe handling match the
// query's existing space-based treatment, so "Newton's second law" (content,
// real apostrophe, any glyph) and "newton s second law" (bundle.exactPhrase,
// already space-based) line up as the same string on both sides.
export function canonicalPhraseText(value: unknown): string {
  return String(value || "")
    .toLowerCase()
    // Treat straight and curly possessives identically. Unicode escapes keep
    // this source safe regardless of the editor or file encoding.
    .replace(/[’‘']s\b/g, "")
    .replace(/[’‘']/g, " ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// Word-boundary-aware phrase match: the canonical phrase must appear as a
// standalone token (or run of tokens), not as a substring inside an unrelated
// longer word. This is what lets a short exact phrase (an acronym like "gdp" or
// "fr") match safely without a minimum character-length floor — the boundary
// requirement, not phrase length, is what prevents false positives.
export function findWordBoundaryPhrase(canonicalText: string, canonicalPhrase: string): number {
  if (!canonicalPhrase) return -1;
  const escaped = canonicalPhrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = new RegExp(`(?:^|[^a-z0-9])(${escaped})(?:[^a-z0-9]|$)`, "i").exec(canonicalText);
  return match ? match.index + match[0].indexOf(match[1]) : -1;
}

export function scoreEvidenceChunk(prompt: string, chunk: GroundedTextbookChunk, preferredBoard = '', preferredClass: number | null = null, bundle = buildTextbookRetrievalBundle(prompt)) {
  const content = normalizeEvidenceText(chunk.content);
  const chunkType = String(chunk.chunk_type || '').toLowerCase();
  const subject = String(chunk.subject || '').toLowerCase();
  const { aspect, terms } = groundingTermsForPrompt(prompt, bundle);
  // Possessives in OCR/PDF text vary between straight and curly apostrophes.
  // Compare a canonical form so a passage headed "Newton's second law" earns
  // support for the learner's "Newton second law" request.
  const exactPhrase = canonicalPhraseText(bundle.exactPhrase);
  const canonicalContent = canonicalPhraseText(chunk.content);
  const numericTokens = bundle.numericTokens.map((n) => normalizeEvidenceText(n));
  const lead = content.slice(0, 360);

  let termHits = 0;
  for (const t of terms) if (t && content.includes(t)) termHits++;
  const coverage = terms.length ? termHits / terms.length : 0;
  let leadTermHits = 0;
  for (const t of terms) if (t && lead.includes(t)) leadTermHits++;
  const leadCoverage = terms.length ? leadTermHits / terms.length : 0;
  const phraseIndex = exactPhrase && exactPhrase.length >= 4
    ? findWordBoundaryPhrase(canonicalContent, exactPhrase)
    : -1;
  const phraseHit = phraseIndex >= 0 ? 1 : 0;
  const phraseLeadHit = phraseHit && phraseIndex <= 220 ? 1 : 0;
  const numericHit = numericTokens.some((n) => n && content.includes(n)) ? 1 : 0;
  const hasProposition = PROPOSITION_RE.test(content) && /[.!?]/.test(content) && content.split(/\s+/).length >= 10;
  const structure = {
    toc: TOC_LIKE_RE.test(content),
    exercise: EXERCISE_LIKE_RE.test(content),
    objectives: OBJECTIVE_LIKE_RE.test(content),
    conceptMap: CONCEPT_MAP_RE.test(content),
    glossaryIndex: GLOSSARY_INDEX_RE.test(content),
    summary: SUMMARY_LIKE_RE.test(content),
    lessonBody: /\b(explain|describes?|states?|means|refers to|results in|causes|produces|shows|occurs|relates to)\b/i.test(content),
  };
  const blockedStructure = structure.toc || structure.exercise || structure.objectives || structure.conceptMap || structure.glossaryIndex;
  const chunkTypeBoost = ({
    lesson_content: 0.18,
    chapter_content: 0.16,
    text: 0.14,
    summary: -0.05,
    activity: -0.08,
    bookback_exercise: -0.34,
    exercise: -0.28,
    quiz: -0.22,
  } as Record<string, number>)[chunkType] || 0;
  const lessonBodyBoost = structure.lessonBody ? 0.10 : 0;
  const propositionBoost = hasProposition ? 0.10 : 0;
  const phraseBoost = phraseHit ? 0.16 + (phraseLeadHit ? 0.06 : 0) : 0;
  const termBoost = Math.min(termHits, 4) * 0.04 + leadCoverage * 0.10 + coverage * 0.08 + (numericHit ? 0.05 : 0);
  const curriculumBoost = preferredBoard && String(chunk.board || '').toLowerCase() === preferredBoard.toLowerCase() ? 0.08 : 0;
  const classBoost = preferredClass && Number(chunk.class_level) === preferredClass ? 0.04 : 0;
  const subjectBoost = /history|social[- ]science|political[- ]science/.test(subject) && aspect !== 'definition' ? 0.03 : 0;
  const penalty =
    (structure.toc ? 0.34 : 0) +
    (structure.exercise ? 0.30 : 0) +
    (structure.objectives ? 0.26 : 0) +
    (structure.conceptMap ? 0.22 : 0) +
    (structure.glossaryIndex ? 0.22 : 0) +
    (structure.summary ? 0.10 : 0);
  const aspectMatch =
    aspect === 'comparison'
      ? COMPARISON_MARKERS_RE.test(content)
      : aspect === 'causal'
      ? (
          markerNearAnyOccurrence(CAUSAL_MARKERS_RE, content, terms[0] || exactPhrase || '') ||
          (structure.lessonBody && (phraseHit || coverage >= 0.30 || leadCoverage >= 0.22))
        )
      : aspect === 'mechanism'
      ? markerNearAnyOccurrence(MECHANISM_MARKERS_RE, content, terms[0] || exactPhrase || '')
      : aspect === 'classification'
      ? markerNearAnyOccurrence(CLASSIFICATION_MARKERS_RE, content, terms[0] || exactPhrase || '')
      : aspect === 'definition'
      ? markerNearAnyOccurrence(DEFINITION_MARKERS_RE, content, terms[0] || exactPhrase || '')
      : (phraseHit || coverage >= 0.30 || leadCoverage >= 0.22);
  const bodyLikeSupport =
    structure.lessonBody ||
    phraseLeadHit ||
    leadCoverage >= 0.35 ||
    (aspect === 'definition' && markerNearAnyOccurrence(DEFINITION_MARKERS_RE, content, terms[0] || exactPhrase || ''));
  // Distinguishing-anchor guard. Reproduced live 2026-09-03: a passage can
  // share enough generic vocabulary with the query to clear the coverage bar
  // above while actually being about a DIFFERENT specific subject — e.g. a
  // "Revolt" query about 1857 matched a Vellore Mutiny (1806) passage sharing
  // "revolt"/"causes"/"failure"; a "Chola administration" query matched a
  // Mauryan-administration passage that only namedrops "Cholas" once in an
  // unrelated dynasty list. Two low-risk, high-precision checks, deliberately
  // narrower than touching semanticWeight/lexicalScore/candidateWindow:
  // (1) a numeric anchor in the query (a year, article number) absent from
  // the whole passage is unambiguous evidence of a topic mismatch;
  // (2) a proper-noun subject anchor mentioned only once, and not near the
  // passage's own opening, is a namedrop, not what the passage is about.
  // Neither check fires when the query carries no such anchor, so a query
  // without one behaves exactly as before.
  // numericTokens (bundle.numericTokens) mixes two very different things:
  // genuine content-facts (a year, an Article number — things a real passage
  // about the topic would actually restate) and curriculum-location metadata
  // ("Class 6", "Chapter 3" — WHERE the topic lives, never restated inside
  // the passage's own body text). Caught by the offline test suite: a
  // genuine, on-topic Chola passage was wrongly rejected because it never
  // repeats "6" from "...Samacheer Class 6...". Only years/Article numbers
  // are re-derived here and used as the hard anchor gate; the merged
  // numericTokens keeps its existing (unrelated, unchanged) role in
  // termBoost/numericHit above.
  const contentFactAnchors = [
    ...(String(prompt || '').match(TEXTBOOK_QUERY_YEAR_RE) || []),
    ...(String(prompt || '').match(TEXTBOOK_QUERY_ARTICLE_RE)?.[1] ? [String(prompt || '').match(TEXTBOOK_QUERY_ARTICLE_RE)![1]] : []),
  ].map((n) => normalizeEvidenceText(n));
  const numericAnchorOk = contentFactAnchors.length === 0 || contentFactAnchors.some((n) => n && content.includes(n));
  // War names in the book's wording first, else "First" (of "First World War") became the anchor and every
  // causes passage of the Class 10 chapter failed it (2026-12-08).
  const properNounAnchor = (String(prompt || '').replace(/\b(?:first|second) world war\b/gi, 'World War').match(/\b[A-Z][a-z]{3,}\b/g) || [])
    .slice(1) // skip the sentence-initial word: usually an instruction verb (Explain/Describe/What)
    .map((w) => w.toLowerCase())
    // Curriculum-location words ("Class 8", "Samacheer", "Chapter 3") say WHERE the topic is, not what it is;
    // treating "Class" as a subject name rejected every correct passage (2026-12-08, Class 8 Microorganisms).
    .find((w) => !TEXTBOOK_RANK_STOP.has(w) && !/^(?:class|standard|std|samacheer|ncert|kalvi|chapter|unit|lesson|term|volume|book|textbook|science|maths|mathematics|history|geography|civics|economics|english|tamil)$/.test(w));
  const properNounOccurrences = properNounAnchor
    ? (content.match(new RegExp(properNounAnchor.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')) || []).length
    : 0;
  // A passage of the very lesson whose title the question names (set by the lesson-title route for story/poem/play
  // questions, 2026-12-11) need not repeat that title: the Eidgah story is about Hamid and says "Eidgah" once.
  const lessonTitleMatch = Boolean((chunk as any)?.__lessonTitleMatch);
  const properNounAnchorOk = lessonTitleMatch || !properNounAnchor || properNounOccurrences >= 2 || content.slice(0, 80).includes(properNounAnchor);
  const anchorOk = numericAnchorOk && properNounAnchorOk;
  const directEnough =
    !blockedStructure &&
    hasProposition &&
    aspectMatch &&
    bodyLikeSupport &&
    anchorOk &&
    (phraseHit || coverage >= 0.30 || leadCoverage >= 0.22 || numericHit);
  // A relaxed relevance bar, distinct from directEnough: keeps the two checks
  // that actually catch garbage or wrong-topic content (blockedStructure,
  // anchorOk) and the same topical-relevance requirement (the coverage OR),
  // but drops hasProposition/aspectMatch/bodyLikeSupport — those look for
  // SPECIFIC English phrasing patterns ("results in", "is defined as"...)
  // that real textbook prose routinely doesn't use even when it's the
  // completely right passage. A passage that clears this relaxed bar but not
  // directEnough is genuinely uncertain, not known-bad — worth asking an
  // actual reader (the LLM reranker) rather than discarding outright. Never
  // shown on its own; the caller must get an explicit reranker YES first.
  const nearMissEnough =
    !blockedStructure &&
    anchorOk &&
    (lessonTitleMatch || phraseHit || coverage >= 0.30 || leadCoverage >= 0.22 || numericHit);
  const score =
    termBoost +
    phraseBoost +
    curriculumBoost +
    classBoost +
    subjectBoost +
    lessonBodyBoost +
    propositionBoost -
    penalty +
    chunkTypeBoost;

  return {
    chunk,
    score,
    directEnough,
    nearMissEnough,
    blockedStructure,
    hasProposition,
    aspect,
  };
}

export function buildEvidenceSupportSignature(prompt: string, item: any, bundle: ReturnType<typeof buildTextbookRetrievalBundle>) {
  const content = normalizeEvidenceText(item.chunk?.content || '');
  const exactPhrase = normalizeEvidenceText(bundle.exactPhrase || '');
  const { terms } = groundingTermsForPrompt(prompt, bundle);
  const matchedTerms = Array.from(
    new Set((terms || [])
      .map((term: string) => normalizeEvidenceText(term))
      .filter((term: string) => term && content.includes(term))),
  ).sort();
  const matchedNumeric = Array.from(
    new Set((bundle.numericTokens || [])
      .map((term: string) => normalizeEvidenceText(term))
      .filter((term: string) => term && content.includes(term))),
  ).sort();
  const chunkType = String(item.chunk?.chunk_type || '').toLowerCase();
  const typeBucket = chunkType.startsWith('lesson') || chunkType === 'text' || chunkType === 'chapter_content'
    ? 'lesson'
    : chunkType || 'unknown';
  return [
    String(item.aspect || 'explanation'),
    exactPhrase && content.includes(exactPhrase) ? `phrase:${exactPhrase}` : '',
    matchedTerms.length ? `terms:${matchedTerms.join('|')}` : '',
    matchedNumeric.length ? `nums:${matchedNumeric.join('|')}` : '',
    typeBucket,
  ].filter(Boolean).join('||');
}

export function selectEvidenceChunksForDisplay(prompt: string, chunks: GroundedTextbookChunk[], preferredBoard = '', preferredClass: number | null = null) {
  if (!chunks.length) return [];
  const bundle = buildTextbookRetrievalBundle(prompt);
  const scored = chunks.map((chunk, index) => ({
    ...scoreEvidenceChunk(prompt, chunk, preferredBoard, preferredClass, bundle),
    index,
  }));
  const bestBySource = new Map<string, any>();
  for (const item of scored) {
    const key = String(item.chunk.source_id || item.chunk.id || `chunk:${item.index}`);
    const prev = bestBySource.get(key);
    if (!prev) {
      bestBySource.set(key, item);
      continue;
    }
    const keep =
      (item.directEnough && !prev.directEnough) ||
      (item.directEnough === prev.directEnough && item.score > prev.score) ||
      (item.directEnough === prev.directEnough && item.score === prev.score && item.index < prev.index);
    if (keep) bestBySource.set(key, item);
  }
  const bestGroups = [...bestBySource.values()].sort((a, b) => b.score - a.score || a.index - b.index);
  const directGroups = bestGroups.filter((item) => item.directEnough);
  // Evidence is a provenance claim, not a decorative recommendation. A
  // heuristically-confirmed passage (directEnough) is shown even if the
  // reranker can't run (fail-open, see rerankEvidenceCandidates in
  // index.ts). When NOTHING clears that bar, fall back to a small set of
  // relaxed-bar candidates instead of giving up outright — these are marked
  // __evidenceNeedsRerankConfirm and the caller must never show them without
  // an explicit reranker YES; if the reranker can't run, they stay hidden,
  // same as returning [] here would have. This never regresses the "no
  // source beats a wrong source" policy, it only gives real, funded
  // verification a chance to rescue a case the phrasing-pattern heuristic
  // alone would have thrown away.
  const usingNearMiss = !directGroups.length;
  const candidateGroups = usingNearMiss ? bestGroups.filter((item) => item.nearMissEnough) : directGroups;
  if (!candidateGroups.length) return [];
  const supportPool = candidateGroups.filter((item) => item.score >= (candidateGroups[0]?.score ?? item.score) - 0.08);
  const chosen: any[] = [];
  const seenSignatures = new Set<string>();
  for (const item of supportPool) {
    const signature = buildEvidenceSupportSignature(prompt, item, bundle);
    if (seenSignatures.has(signature)) continue;
    seenSignatures.add(signature);
    chosen.push(item);
    if (usingNearMiss && chosen.length >= 2) break; // keep the unverified pool small
  }
  const selectionReason = usingNearMiss ? 'selected_near_miss_unverified' : 'selected_direct_support';
  return chosen.map((item) => ({
    ...item.chunk,
    __evidenceSelectionReason: selectionReason,
    __evidenceSelectionScore: item.score,
    __evidenceSelectionDirect: item.directEnough,
    __evidenceSelectionBlocked: item.blockedStructure,
    __evidenceSelectionSignature: buildEvidenceSupportSignature(prompt, item, bundle),
    __evidenceNeedsRerankConfirm: usingNearMiss,
  }));
}

// A chunk can be genuinely the right source and still open with an
// unrelated lead-in (the tail of the previous sub-topic, a page header, an
// intro sentence for a different concept in the same paragraph block) —
// slicing blindly from character 0 then shows the reviewer/student text
// that doesn't obviously support the citation, even though the chunk itself
// is correct. When the query bundle is available, center the preview on
// wherever the matched concept actually sits in the chunk instead.
// All occurrences of `needle` in `haystack`, capped so a pathological
// case (a very common short stem in a very long chunk) can't loop unbounded.
function findAllIndices(haystack: string, needle: string): number[] {
  if (!needle) return [];
  const out: number[] = [];
  let from = 0;
  while (out.length < 20) {
    const idx = haystack.indexOf(needle, from);
    if (idx < 0) break;
    out.push(idx);
    from = idx + needle.length;
  }
  return out;
}

// Reproduced live 2026-09-03, the third layer of the same digestion-chunk
// case: a term can genuinely occur more than once in a chunk — once as a
// passing one-word aside ("Apart from the digestive system, the respiratory
// system..."), once in the actual substantive paragraph about it — and
// picking the FIRST occurrence (plain indexOf) has no way to tell them
// apart. This scores each occurrence by how many OTHER query terms appear
// nearby: the substantive passage naturally clusters several related terms
// together, a passing aside doesn't. Falls back to the first occurrence
// when there's only one, or when every occurrence scores identically (never
// worse than the old plain-indexOf behavior).
export function bestOccurrenceIndex(haystack: string, needle: string, allTerms: string[], radius = 150): number {
  const positions = findAllIndices(haystack, needle);
  if (!positions.length) return -1;
  if (positions.length === 1) return positions[0];
  let best = positions[0];
  let bestScore = -1;
  for (const pos of positions) {
    const windowStart = Math.max(0, pos - radius);
    const windowEnd = Math.min(haystack.length, pos + needle.length + radius);
    const windowText = haystack.slice(windowStart, windowEnd);
    let score = 0;
    for (const t of allTerms) {
      if (t && windowText.includes(String(t).toLowerCase())) score++;
    }
    if (score > bestScore) { bestScore = score; best = pos; }
  }
  return best;
}

export function evidenceExcerpt(content: unknown, bundle?: { exactPhrase?: string; terms?: string[]; numericTokens?: string[] }) {
  const clean = String(content || '').replace(/\s+/g, ' ').trim();
  const WINDOW = 420;
  if (clean.length <= WINDOW) return clean;

  const lower = clean.toLowerCase();
  let matchIdx = -1;
  if (bundle) {
    const exactPhrase = String(bundle.exactPhrase || '').trim();
    if (exactPhrase.length >= 4) matchIdx = lower.indexOf(exactPhrase);
    // Numeric anchors (a year, article number) next: reproduced live
    // 2026-09-03 on a combined-topic chunk that legitimately covers both the
    // Vellore Mutiny (1806) and the Revolt of 1857 in one block — a generic
    // term like "causes" matches near the TOP (the Vellore section) since it
    // appears in both, so the window stayed pinned to the wrong sub-topic even
    // though the real matched content (with "1857") sits later in the same
    // chunk. A numeric anchor is far more position-specific than a generic
    // word, so it must win the search before the generic term loop below.
    if (matchIdx < 0) {
      for (const token of bundle.numericTokens || []) {
        if (!token) continue;
        // A grade ("class 12", "standard 8") is not a locator inside the passage (2026-12-08): anchoring on "12"
        // centred the source-card excerpt on a "12th ... Book.indb" print footer instead of the Madhubani text.
        if (new RegExp(`\\b(?:class|standard|std)\\s*${String(token).replace(/[^0-9a-z]/gi, '')}\\b`, 'i').test(String(bundle.exactPhrase || ''))) continue;
        const idx = lower.indexOf(String(token).toLowerCase());
        if (idx >= 0) { matchIdx = idx; break; }
      }
    }
    if (matchIdx < 0) {
      // Reproduced live 2026-09-03: "What is the process of digestion?" tries
      // "process" before "digestion" (bundle.terms preserves query word
      // order), and "process" matches a generic throwaway sentence near the
      // top of a multi-topic summary chunk ("...these are collectively
      // called life processes...") — the window centered there and never
      // reached the real digestion content a few sentences later in the SAME
      // chunk, so a correct, on-topic, heuristically-CONFIRMED citation got
      // shown a window that reads as off-topic and lost the reranker's YES.
      // Longer terms are reliably more specific/rare than short ones
      // ("digestion" vs "process"), so search in that order instead of
      // strict query order — a purely local ordering change, doesn't touch
      // scoring or eligibility, only which position wins when several terms
      // all appear somewhere in the chunk.
      // Curriculum words ("communicative", "samacheer", "english", "class") locate the book, not the passage, and
      // match print footers ("12th Communicative English Book.indb"): never centre the excerpt on them (2026-12-08).
      // Subject names too: "history" centred a WW1 excerpt on the "01_History_Unit_1_EM.indd" print footer.
      const CURRICULUM_WORD = /^(?:class|standard|std|samacheer|ncert|cbse|communicative|english|tamil|textbook|book|unit|chapter|lesson|history|geography|civics|economics|science|social|maths|mathematics|physics|chemistry|biology|botany|zoology|\d+)$/i;
      // Vocational/elective book names too (2026-12-11): "What is GST? class 12 employability skills" centred on an
      // "Employability Skills 142" footer, so the reranker saw income-tax text and said NO to the GST passage. These are
      // dropped only while another term is left ("what is management" still centres on "management").
      const BOOK_WORD = /^(?:employability|skills|vocational|engineering|automobile|electrical|mechanical|civil|basic|general|nursing|statistics|accountancy|commerce|political|politics|microbiology|biochemistry|agriculture|agricultural|computer|applications|office|textiles|dress|designing|nutrition|dietetics|home|ethics|culture|advanced|language|volume|term)$/i;
      const topical = [...(bundle.terms || [])].filter((t) => !CURRICULUM_WORD.test(String(t || '')));
      const specific = topical.filter((t) => !BOOK_WORD.test(String(t || '')));
      const byLength = (specific.length ? specific : topical).sort((a, b) => (b?.length || 0) - (a?.length || 0));
      const allLowerTerms = byLength.map((t) => String(t || '').toLowerCase()).filter(Boolean);
      for (const term of byLength) {
        if (!term) continue;
        const lowerTerm = String(term).toLowerCase();
        // A term can occur more than once (a passing one-word aside vs. the
        // actual substantive paragraph) — pick the occurrence most densely
        // surrounded by other query terms, not just the first one found.
        const idx = bestOccurrenceIndex(lower, lowerTerm, allLowerTerms);
        if (idx >= 0) { matchIdx = idx; break; }
        // Reproduced live 2026-09-03 on the SAME digestion chunk: the query
        // said "digestion" but the content only ever uses "digestive" — no
        // exact match at all, so the loop fell through to "process" (a much
        // weaker, generic term matching an unrelated throwaway sentence)
        // instead of the real content that starts right where "digestive"
        // appears. Cheap, dependency-free stemming: a shared 6+ char prefix
        // ("digest") catches digestion/digestive/digested without a real
        // stemmer. Only for long-enough terms so this can't fire on short,
        // generic words and start over-matching unrelated content.
        if (lowerTerm.length >= 7) {
          const stem = lowerTerm.slice(0, 6);
          const stemIdx = bestOccurrenceIndex(lower, stem, allLowerTerms);
          if (stemIdx >= 0) { matchIdx = stemIdx; break; }
        }
      }
    }
  }

  // No locatable match, or the match is already near the top: the plain
  // lead slice already shows the relevant text, keep the original behavior.
  if (matchIdx < 0 || matchIdx <= 180) {
    const boundary = clean.lastIndexOf(' ', WINDOW);
    return `${clean.slice(0, boundary > 180 ? boundary : WINDOW).trim()}…`;
  }

  // Biased toward what follows the match, not split evenly: the text before
  // a matched term is often lead-in/transition ("...these are collectively
  // called life processes. The human digestive system consists of...") while
  // what follows is reliably the substantive content about the matched
  // concept itself. An even 50/50 split spent nearly half the budget on that
  // lead-in, diluting how "about the topic" the shown passage reads.
  const before = Math.floor(WINDOW * 0.25);
  let start = Math.max(0, matchIdx - before);
  let end = Math.min(clean.length, start + WINDOW);
  start = Math.max(0, end - WINDOW);
  // Snap both edges to word boundaries so the preview never opens or closes
  // mid-word.
  const startBoundary = clean.indexOf(' ', start);
  if (startBoundary >= 0 && startBoundary < start + 40) start = startBoundary + 1;
  const endBoundary = clean.lastIndexOf(' ', end);
  if (endBoundary > start) end = endBoundary;
  const prefix = start > 0 ? '…' : '';
  const suffix = end < clean.length ? '…' : '';
  return `${prefix}${clean.slice(start, end).trim()}${suffix}`;
}

// ---------------------------------------------------------------------------
// Reranking (pure helpers). The heuristic gate above (scoreEvidenceChunk /
// selectEvidenceChunksForDisplay) reads vocabulary overlap and a couple of
// hand-built anchor signals — it can still let through a candidate that
// shares words with a genuinely different subject in a shape neither anchor
// guard happens to catch (the Vellore/Chola bugs were only two such shapes).
// A cheap LLM classification call actually reads meaning instead of words.
// The network call itself lives in index.ts (needs fetch + an API key);
// these are the pure prompt-building/response-parsing pieces, testable the
// same offline way as everything else in this file.
// ---------------------------------------------------------------------------

export function buildRerankPrompt(prompt: string, candidates: GroundedTextbookChunk[]): string {
  const list = candidates
    // Book/chapter label when known (2026-12-08): a bare fragment was misjudged both ways.
    .map((c: any, i) => `[${i + 1}]${c.__sourceLabel ? ` (from: ${c.__sourceLabel})` : ''} ${String(c.content || '').replace(/\s+/g, ' ').trim().slice(0, 500)}`)
    .join('\n\n');
  return `Question: ${prompt}\n\nFor each numbered passage below, does it directly support answering the question above — is the question's actual topic/subject genuinely what this passage is about, not just sharing some words with it? Reply with ONLY one line per passage, exactly in the form "N: YES" or "N: NO" (nothing else, no explanation).\n\n${list}`;
}

// Parses lines like "1: YES" / "2: NO" (case-insensitive, tolerant of minor
// formatting) into a verdict per candidate index (1-based, matching the
// prompt's numbering). Returns null if the response didn't yield a verdict
// for every candidate — a partial/malformed response is treated as a parse
// failure by the caller (fail open), not as "unlisted = reject".
export function parseRerankVerdicts(responseText: string, candidateCount: number): boolean[] | null {
  const verdicts = new Map<number, boolean>();
  for (const line of String(responseText || '').split('\n')) {
    // The prompt numbers passages "[1]", and the model often echoes it: "[1]: YES". Without the optional brackets
    // every such reply was unparsed and its YES thrown away (found live 2026-12-08, "The Fun They Had").
    const m = line.match(/\[?(\d+)\]?\s*[:.\-)]?\s*(YES|NO)\b/i);
    if (m) verdicts.set(Number(m[1]), m[2].toUpperCase() === 'YES');
  }
  if (verdicts.size < candidateCount) return null;
  const result: boolean[] = [];
  for (let i = 1; i <= candidateCount; i++) {
    if (!verdicts.has(i)) return null;
    result.push(verdicts.get(i)!);
  }
  return result;
}

// Applies verdicts to the candidate list. A genuine, fully-parsed set of NO
// verdicts across every candidate legitimately empties the list — that's the
// same "no source beats a wrong source" policy selectEvidenceChunksForDisplay
// already applies, just with a smarter judge. Only a parse failure (null
// verdicts) should fail open to the original candidates; that's the caller's
// job, not this function's — keeping this pure and total.
export function applyRerankVerdicts(candidates: GroundedTextbookChunk[], verdicts: boolean[]): GroundedTextbookChunk[] {
  return candidates.filter((_, i) => verdicts[i] === true);
}

// ---------------------------------------------------------------------------
// Post-generation citation check (last line of defense). Everything above
// this point verifies the CANDIDATE against the QUESTION before generation.
// This instead verifies the CITATION against what the model actually wrote —
// a passage can be genuinely on-topic for the question and still not be what
// the final answer ended up saying (the model paraphrasing past it, drawing
// on general knowledge instead, or drifting mid-answer). A cheap lexical
// overlap check, no LLM call needed: a real citation naturally shares several
// distinctive content words with the answer it supports; one that shares
// almost none is a mismatch worth dropping rather than showing.
// ---------------------------------------------------------------------------
// Hard floor for a source card (2026-12-08): the excerpt shown must contain at least one real topic word of the
// question (5-letter prefix match, so "motivation"/"motivated" agree). Found live: "What is self motivation?
// employability skills" passed the heuristic and the reranker with a textile-industry passage that never mentions
// motivation. Curriculum/book words never count. Tamil-script questions are exempt (no Latin topic words to test).
const TOPIC_FLOOR_IGNORE = new Set(['what', 'which', 'explain', 'describe', 'define', 'meaning', 'mean', 'means', 'about', 'happens', 'summarise', 'summarize',
  'class', 'standard', 'samacheer', 'ncert', 'cbse', 'english', 'tamil', 'communicative', 'skills', 'skill', 'employability', 'science', 'social',
  'history', 'geography', 'economics', 'civics', 'mathematics', 'maths', 'physics', 'chemistry', 'biology', 'botany', 'zoology', 'chapter', 'unit',
  'lesson', 'textbook', 'book', 'poem', 'story', 'prose', 'from', 'with', 'their', 'there', 'these', 'those', 'that', 'this', 'into', 'give', 'short',
  'notes', 'note', 'answer', 'question', 'important', 'points', 'causes', 'cause', 'effects', 'difference', 'between', 'types', 'example', 'examples']);
export function passageMentionsQueryTopic(question: string, passage: string): boolean {
  const q = String(question || '');
  if (/[஀-௿]/.test(q)) return true;
  const words = (q.toLowerCase().match(/[a-z]{4,}/g) || []).filter((w) => !TOPIC_FLOOR_IGNORE.has(w) && !TEXTBOOK_RANK_STOP.has(w));
  if (!words.length) return true;
  const text = String(passage || '').toLowerCase();
  return words.some((w) => text.includes(w.slice(0, Math.min(5, w.length))));
}

export function answerSupportsCitation(answerText: string, excerptText: string, minSharedTerms = 2): boolean {
  // Tamil words count too (2026-12-06): with [a-z] only, a Tamil passage shared 0 words with any answer and its
  // source card was always dropped. Tamil words are compared by a ~60% prefix so case/plural suffixes still match.
  const distinctiveWords = (text: string) => {
    const t = normalizeEvidenceText(text);
    const latin = (t.match(/[a-z]{5,}/g) || []).filter((w) => !TEXTBOOK_RANK_STOP.has(w));
    const tamil = (t.match(/[஀-௿]{5,}/g) || []).map((w) => w.slice(0, Math.max(4, Math.ceil(w.length * 0.6))));
    return new Set([...latin, ...tamil]);
  };
  const excerptWords = distinctiveWords(excerptText);
  if (!excerptWords.size) return false;
  const answerWords = distinctiveWords(answerText);
  let shared = 0;
  for (const w of excerptWords) if (answerWords.has(w)) shared++;
  return shared >= Math.min(minSharedTerms, excerptWords.size);
}
