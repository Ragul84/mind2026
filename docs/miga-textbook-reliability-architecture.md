# MIGA textbook reliability architecture

## Goal

Every textbook-labelled answer must be traceable to the exact board, class,
subject, and passage used. A request that cannot satisfy that contract must not
show a textbook source label.

## Request contract

The router extracts an immutable request scope before retrieval:

- `board`: explicit NCERT/Samacheer wins over profile defaults.
- `classLevel`: an explicit class is a hard filter, not a ranking bonus.
- `subject`: explicit subject is a hard filter when the corpus contains one.
- `language`: explicit request wins, then linked preference, then prompt language.

## Retrieval pipeline

1. Exact heading / canonical-topic lookup inside the requested scope.
2. Lexical retrieval inside the same scope.
3. Semantic retrieval inside the same scope.
4. Merge and rank only candidates that pass board/class/subject constraints.
5. Evidence validator rejects TOC, exercise, glossary, malformed extraction, and
   content that does not substantively overlap the question.
6. If no candidate passes, answer normally without a textbook label.

## Answer pipeline

1. Generate a compact answer using only validated evidence when grounded.
2. Output validator rejects blank output, provider reasoning, raw LaTex, malformed
   Unicode, prompt leakage, and unsupported source claims.
3. On validation failure, retry once with a compact non-streaming completion.
4. If retry fails, return a visible regenerate state, never a blank answer.
5. Emit evidence only after the final answer passes support validation.

## Regression gate

The live suite is sequential and captures actual SSE `evidence` events, not a
separate approximate retrieval preview. Each fixture asserts:

- answer is non-empty;
- no raw LaTex or malformed Unicode;
- requested board/class is honoured when evidence is emitted;
- expected topic terms appear in both answer and evidence;
- no unsupported source card is emitted.

The 10-fixture baseline spans NCERT school, Samacheer school, UPSC polity,
science, history, biology, geography, and mathematics. Deployment is blocked if
any hard assertion fails.
