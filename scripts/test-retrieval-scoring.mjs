// Fast, offline, deterministic regression tests for the textbook retrieval
// scoring logic — no Deno, no network, no live LLM call. Imports the exact
// same module the edge function ships (retrieval-scoring.ts), so a pass
// here is a guarantee about what's actually deployed, not a parallel
// reimplementation that can drift from the real code.
//
// Run: node scripts/test-retrieval-scoring.mjs

import {
  buildTextbookRetrievalBundle,
  scoreEvidenceChunk,
  selectEvidenceChunksForDisplay,
  evidenceExcerpt,
  buildRerankPrompt,
  parseRerankVerdicts,
  applyRerankVerdicts,
  answerSupportsCitation,
  passageMentionsQueryTopic,
  bestOccurrenceIndex,
} from '../supabase/functions/miga_stream/retrieval-scoring.ts';

let pass = 0;
let fail = 0;

function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (ok) {
    pass++;
    console.log(`  ok   ${label}`);
  } else {
    fail++;
    console.log(`  FAIL ${label}`);
    console.log(`       expected: ${JSON.stringify(expected)}`);
    console.log(`       actual:   ${JSON.stringify(actual)}`);
  }
}

// Real fixture data pulled from textbook_chunks (samacheer-class-8-...-0054),
// the exact chunk behind the 2026-09-03 Vellore-Mutiny/Revolt-of-1857
// wrong-citation bug. Frozen here as a permanent regression case.
const VELLORE_1857_CHUNK = {
  id: 'samacheer-class-8-science-english-science-english-full-8th-social-20science-20-em-20-text-pdf:0054',
  source_id: 'samacheer-class-8-science-english-science-english-full-8th-social-20science-20-em-20-text-pdf',
  board: 'samacheer',
  class_level: 8,
  subject: 'social-science',
  chunk_type: 'lesson_content',
  content: "41 People’s Revolt Effects of the Vellore Revolt The new methods and uniform regulations were withdrawn. The family of Tipu as a precautionary measure was sent to Calcutta. William Cavendish Bentinck was removed from his service. Causes for the failure of the Revolt There was no proper leadership to guide the soldiers properly. The rebellion was also not well organised. Divide and Rule policy of the English, split the unity of the Indians. V .D. Savarkar calls the Vellore revolt of 1806 as the prelude to the first War of Indian Independence in 1857. The Revolt of 1857 The early uprisings did not succeed in threatening the British in India. It took the Revolt of 1857 to bring home to the Company and the British thought that their rule was not accepted to a large section of the population. The Revolt of 1857 was a product of the character and the policies of colonial rule. The cumulative effect of British expansionist policies, economic exploitation and administrative innovations over the years had adversely affected the positions of all rulers of Indian states. Causes of the Revolt The most important cause of revolt 1857 was a popular discontent of the British policy of economically exploiting India. This hurt all sections of society.",
};

const MAURYAN_CHUNK = {
  id: 'fixture:mauryan-chola-namedrop',
  source_id: 'fixture:mauryan-chola-namedrop',
  board: 'samacheer',
  class_level: 6,
  subject: 'science', // deliberately mistagged, matches the real Term-book bug
  chunk_type: 'lesson_content',
  content: 'script of the inscriptions At Sanchi Brahmi At Kandahar Greek and Aramaic At North Western part Kharoshthi The Rock Edicts II and XIII of Ashoka refer to the names of the three dynasties namely Pandyas, Cholas, the Keralaputras and the Sathyaputras. Mauryan Administration Centralized administration King  The king was the supreme and sovereign authority of the Mauryan Empire.  Council of ministers known as the Mantriparishad advised the king on matters of state, though the final decision rested with the monarch.',
};

const REAL_CHOLA_CHUNK = {
  id: 'fixture:real-chola',
  source_id: 'fixture:real-chola',
  board: 'samacheer',
  class_level: 6,
  subject: 'history',
  chunk_type: 'lesson_content',
  content: 'Chola Administration The Cholas had a highly organized administrative system, often called the most efficient in South Indian history. Central Administration King Supreme authority, helped by a council of ministers and officers. The kingdom was divided into mandalams, valanadus and villages, each administered by officials responsible for revenue collection and local justice under the crown.',
};

console.log('=== buildTextbookRetrievalBundle ===');
{
  const b = buildTextbookRetrievalBundle('Explain the causes of the Revolt of 1857 for TNPSC.');
  check('extracts 1857 as a numeric token', b.numericTokens.includes('1857'), true);
  check('is eligible for retrieval', b.eligible, true);
}
{
  const b = buildTextbookRetrievalBundle('Explain Chola administration and local self-government for Samacheer Class 6 history.');
  // "Class 6" legitimately produces a numericToken ("6") via
  // TEXTBOOK_QUERY_NUMBERED_RE — that field is shared/general-purpose.
  // What matters for the anchor guard specifically is that it does NOT
  // treat "6" as a year/article content-fact anchor (tested below via
  // scoreEvidenceChunk directly, since contentFactAnchors isn't exposed
  // on the bundle itself).
  check('numericTokens still includes the class-number match (unrelated, unchanged field)', b.numericTokens, ['6']);
}

console.log('\n=== scoreEvidenceChunk: the two reproduced wrong-citation bugs must now be REJECTED ===');
{
  const s = scoreEvidenceChunk('Explain the causes of the Revolt of 1857 for TNPSC.', VELLORE_1857_CHUNK);
  check('Vellore-only chunk section does NOT get flagged (chunk genuinely contains real 1857 content too)', s.directEnough, true);
  // This chunk legitimately contains BOTH events — directEnough should be
  // true here (it's a real source), the bug was in the EXCERPT window
  // (tested below), not chunk selection, for this specific fixture.
}
{
  const s = scoreEvidenceChunk('Explain Chola administration and local self-government for Samacheer Class 6 history.', MAURYAN_CHUNK);
  check('Mauryan chunk (Cholas namedropped once) is REJECTED as direct support', s.directEnough, false);
}
{
  const s = scoreEvidenceChunk('Explain Chola administration and local self-government for Samacheer Class 6 history.', REAL_CHOLA_CHUNK);
  check('genuine Chola chunk is ACCEPTED as direct support', s.directEnough, true);
}

console.log('\n=== selectEvidenceChunksForDisplay: end-to-end selection ===');
{
  const chosen = selectEvidenceChunksForDisplay(
    'Explain Chola administration and local self-government for Samacheer Class 6 history.',
    [MAURYAN_CHUNK, REAL_CHOLA_CHUNK],
  );
  check('selects only the real Chola chunk, not the Mauryan one', chosen.map((c) => c.id), [REAL_CHOLA_CHUNK.id]);
}
{
  const chosen = selectEvidenceChunksForDisplay(
    'Explain Chola administration and local self-government for Samacheer Class 6 history.',
    [MAURYAN_CHUNK],
  );
  check('shows NO source when only the wrong-topic chunk is available (honest empty, not a fake citation)', chosen.length, 0);
}

console.log('\n=== evidenceExcerpt: window must center on the real matched sub-topic, not char 0 ===');
{
  const bundle = buildTextbookRetrievalBundle('Explain the causes of the Revolt of 1857 for TNPSC.');
  const excerpt = evidenceExcerpt(VELLORE_1857_CHUNK.content, bundle);
  check('excerpt mentions "1857"', excerpt.toLowerCase().includes('1857'), true);
  check('excerpt does NOT open with the unrelated Vellore lead-in (old bug)', excerpt.startsWith('41 People'), false);
}
{
  // Control: a short chunk (<420 chars) returns verbatim, untouched.
  const short = 'A short passage under the window size.';
  check('short content returned verbatim', evidenceExcerpt(short, undefined), short);
}

console.log('\n=== reranker (pure helpers) ===');
{
  const prompt = buildRerankPrompt('Explain Chola administration.', [MAURYAN_CHUNK, REAL_CHOLA_CHUNK]);
  check('prompt numbers each candidate', prompt.includes('[1]') && prompt.includes('[2]'), true);
  check('prompt includes the question', prompt.includes('Chola administration'), true);
}
{
  const v = parseRerankVerdicts('1: NO\n2: YES', 2);
  check('parses clean YES/NO lines', v, [false, true]);
}
{
  const v = parseRerankVerdicts('Sure, here is my answer:\n1) NO\n2) yes please', 2);
  check('tolerant of punctuation/casing variants', v, [false, true]);
}
{
  const v = parseRerankVerdicts('1: YES', 2);
  check('returns null on a short/partial response (fail-open signal)', v, null);
}
{
  const v = parseRerankVerdicts('garbage response with no verdicts', 2);
  check('returns null on a malformed response (fail-open signal)', v, null);
}
{
  const kept = applyRerankVerdicts([MAURYAN_CHUNK, REAL_CHOLA_CHUNK], [false, true]);
  check('keeps only YES-verdict candidates', kept.map((c) => c.id), [REAL_CHOLA_CHUNK.id]);
}
{
  const kept = applyRerankVerdicts([MAURYAN_CHUNK, REAL_CHOLA_CHUNK], [false, false]);
  check('a genuine all-NO verdict legitimately empties the list', kept, []);
}

console.log('\n=== answerSupportsCitation (post-generation check) ===');
{
  const answer = 'Fundamental Rights are basic human rights guaranteed under Part III (Articles 12-35) of the Indian Constitution, enforceable in courts.';
  const excerpt = 'Part III of the Constitution guarantees Fundamental Rights, enforceable through the courts under Articles 32 and 226.';
  check('a genuinely supported answer passes', answerSupportsCitation(answer, excerpt), true);
}
{
  const answer = 'Photosynthesis converts light energy into chemical energy, producing glucose and releasing oxygen.';
  const excerpt = 'The Chola king was the supreme authority, assisted by a council of ministers and provincial officials.';
  check('a totally unrelated citation is rejected', answerSupportsCitation(answer, excerpt), false);
}
{
  check('empty excerpt is never supported', answerSupportsCitation('some answer text here', ''), false);
}

console.log('\n=== nearMissEnough (relaxed recall bar) ===');
{
  // Reproduced live 2026-09-03: a completely legitimate, on-topic passage
  // written in ordinary descriptive prose (no "because"/"results in"/"is
  // defined as"...) fails directEnough entirely — even the loosest
  // proposition check misses "takes place" — while genuinely being the
  // right answer to a mechanism-aspect question. This is the actual root
  // cause of most "no citation on a textbook-standard topic" cases: the
  // phrasing-pattern heuristic, not a lack of good candidates.
  const digestionChunk = {
    id: 'fixture:digestion-descriptive',
    content: 'Digestion in humans takes place mostly in the small intestine. Food passes from the stomach into the small intestine where enzymes from the pancreas and liver break down proteins, fats and carbohydrates into simple molecules the body can absorb.',
  };
  const s = scoreEvidenceChunk('How does digestion work in humans?', digestionChunk);
  check('ordinary descriptive prose fails the strict phrasing gate', s.directEnough, false);
  check('...but passes the relaxed relevance bar', s.nearMissEnough, true);
}
{
  // Control: the wrong-topic fixtures from the anchor-guard tests above
  // must fail BOTH bars — nearMissEnough must never become a backdoor
  // around the anchor guard that fixed the Vellore/Mauryan bugs.
  const s = scoreEvidenceChunk('Explain Chola administration and local self-government for Samacheer Class 6 history.', MAURYAN_CHUNK);
  check('a wrong-topic namedrop still fails the relaxed bar too (anchor guard still applies)', s.nearMissEnough, false);
}
{
  const chosen = selectEvidenceChunksForDisplay('How does digestion work in humans?', [
    { ...{
      id: 'fixture:digestion-descriptive',
      content: 'Digestion in humans takes place mostly in the small intestine. Food passes from the stomach into the small intestine where enzymes from the pancreas and liver break down proteins, fats and carbohydrates into simple molecules the body can absorb.',
    } },
  ]);
  check('selectEvidenceChunksForDisplay falls back to a near-miss candidate instead of empty', chosen.length, 1);
  check('...and marks it as needing rerank confirmation', chosen[0]?.__evidenceNeedsRerankConfirm, true);
}
{
  const chosen = selectEvidenceChunksForDisplay('Explain Chola administration and local self-government for Samacheer Class 6 history.', [MAURYAN_CHUNK]);
  check('a wrong-topic-only pool still returns empty, not a near-miss fallback', chosen.length, 0);
}

console.log('\n=== bestOccurrenceIndex (pick the substantive mention, not the first one) ===');
{
  // Reproduced live 2026-09-03, third layer of the digestion-chunk case: the
  // term occurs twice — once as a passing aside, once in the real paragraph
  // clustered with other query terms. The passing aside comes FIRST
  // (lower index), so plain indexOf always picks the wrong one.
  const text = 'apart from the digestive system there are other systems in the body. in a nutshell the human digestive system consists of an alimentary canal mouth oesophagus stomach small intestine large intestine and anus';
  const terms = ['digestive', 'alimentary', 'canal', 'mouth', 'stomach', 'intestine'];
  const idx = bestOccurrenceIndex(text, 'digestive', terms);
  const secondOccurrence = text.indexOf('digestive', text.indexOf('digestive') + 1);
  check('picks the substantive (term-dense) occurrence, not the first', idx, secondOccurrence);
}
{
  const text = 'the word appears only once here in this passage';
  check('single occurrence returns that position (no regression for the common case)', bestOccurrenceIndex(text, 'word', ['word']), text.indexOf('word'));
}
{
  check('no occurrence returns -1', bestOccurrenceIndex('nothing relevant here', 'missing', ['missing']), -1);
}

console.log('\n=== parseRerankVerdicts: bracketed echo of the prompt numbering ===');
{
  check('"[1]: YES" parses', parseRerankVerdicts('[1]: YES', 1), [true]);
  check('"[1] NO / [2] YES" parses', parseRerankVerdicts('[1] NO\n[2] YES', 2), [false, true]);
  check('"1: YES" still parses', parseRerankVerdicts('1: YES', 1), [true]);
  check('missing verdict still fails', parseRerankVerdicts('[1]: YES', 2), null);
}

console.log('\n=== passageMentionsQueryTopic: a card must name the question topic ===');
{
  check('textile passage rejected for self motivation', passageMentionsQueryTopic('What is self motivation? employability skills', 'Textile Industry: The textile industry occupies unique position in the Indian economy'), false);
  check('motivated passage accepted for motivation', passageMentionsQueryTopic('What is self motivation?', 'A self-motivated person sets goals'), true);
  check('Madhubani passage accepted', passageMentionsQueryTopic('What is Madhubani painting? class 12 communicative english samacheer', 'Over time, Madhubani paintings became a part of festivities'), true);
  check('Tamil question exempt', passageMentionsQueryTopic('முதல் உலகப்போரின் காரணங்கள் யாவை?', 'anything'), true);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
