/**
 * Parse and format quiz stems so Assertion/Reason, numbered statements,
 * and i)/ii)/iii) blocks render with readable line breaks.
 */

export type StemBlock =
  | { kind: 'lead'; text: string }
  | { kind: 'assertion'; text: string }
  | { kind: 'reason'; text: string }
  | { kind: 'statement'; index: string; text: string }
  | { kind: 'paragraph'; text: string };

const ASSERT_RE = /\bAssertion\s*(?:\(A\))?\s*[:.\-–—]\s*/i;
const REASON_RE = /\bReason\s*(?:\(R\))?\s*[:.\-–—]\s*/i;

function cleanSpace(s: string) {
  return String(s || '')
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .trim();
}

export function extractAssertionReason(raw: string): {
  lead?: string;
  assertion?: string;
  reason?: string;
} | null {
  const text = cleanSpace(raw);
  if (!text) return null;
  const a = ASSERT_RE.exec(text);
  if (!a) return null;
  const afterA = text.slice(a.index + a[0].length);
  const rInAfter = REASON_RE.exec(afterA);
  const lead = cleanSpace(text.slice(0, a.index));
  if (!rInAfter) {
    return { lead: lead || undefined, assertion: cleanSpace(afterA) || undefined };
  }
  return {
    lead: lead || undefined,
    assertion: cleanSpace(afterA.slice(0, rInAfter.index)) || undefined,
    reason: cleanSpace(afterA.slice(rInAfter.index + rInAfter[0].length)) || undefined,
  };
}

const MARKER_RE = /(?:^|[\n\r]|\s{2,}|\.\s)(\(?[ivx]+\)|[ivx]+\)|\(?[1-9]\d?\)|[1-9]\d?\.|(?:Statement\s+[1-9]\d?))\s+/gi;

export function extractNumberedStatements(raw: string): {
  lead: string;
  statements: { index: string; text: string }[];
  tail?: string;
} | null {
  const text = cleanSpace(raw);
  if (!text) return null;

  const cue =
    /consider(?:\s+the)?\s+following|following\s+statements|which\s+of\s+the\s+statements|analys[ea]\s+the\s+following|given\s+below|regarding[\s\S]{0,100}statements?/i.test(
      text,
    );

  const found: { index: string; markerStart: number; contentStart: number }[] = [];
  MARKER_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = MARKER_RE.exec(text)) !== null) {
    const rawIdx = m[1];
    const index = rawIdx
      .replace(/^Statement\s+/i, '')
      .replace(/[()]/g, '')
      .replace(/\.$/, '');
    found.push({
      index,
      markerStart: m.index + m[0].length - m[1].length - 1,
      contentStart: m.index + m[0].length,
    });
  }

  // Prefer markers that look like a list (at least 2)
  if (found.length < 2) {
    // Fallback: glued "1. ... 2. ... 3. ..."
    const glued = [
      ...text.matchAll(/(?:^|\s)([1-9]\d?)\.\s+/g),
    ].map((mm) => ({
      index: mm[1],
      markerStart: mm.index! + (mm[0].startsWith(' ') ? 1 : 0),
      contentStart: mm.index! + mm[0].length,
    }));
    if (glued.length >= 2) {
      found.length = 0;
      found.push(...glued);
    } else {
      return null;
    }
  }

  if (!cue) {
    // Without cue require numeric 1.2.3. style with >=2
    const numeric = found.every((f) => /^\d+$/.test(f.index));
    if (!numeric && found.length < 3) return null;
  }

  const lead = cleanSpace(text.slice(0, found[0].markerStart));
  const statements: { index: string; text: string }[] = [];
  let tail: string | undefined;
  for (let i = 0; i < found.length; i++) {
    const end = i + 1 < found.length ? found[i + 1].markerStart : text.length;
    let body = cleanSpace(text.slice(found[i].contentStart, end));
    const whichIdx = body.search(/\bWhich of the (?:statements|following)\b/i);
    if (whichIdx >= 0) {
      tail = cleanSpace(body.slice(whichIdx));
      body = cleanSpace(body.slice(0, whichIdx));
    }
    if (body) statements.push({ index: found[i].index, text: body });
  }
  if (statements.length < 2) return null;
  return { lead, statements, tail };
}

export function buildStemBlocks(input: {
  question?: string;
  assertion?: string;
  reason?: string;
  statements?: string[];
}): StemBlock[] {
  const blocks: StemBlock[] = [];
  let q = cleanSpace(input.question || '');
  let assertion = input.assertion ? cleanSpace(input.assertion) : undefined;
  let reason = input.reason ? cleanSpace(input.reason) : undefined;

  if ((!assertion || !reason) && q) {
    const parsed = extractAssertionReason(q);
    if (parsed?.assertion) {
      assertion = assertion || parsed.assertion;
      reason = reason || parsed.reason;
      q = parsed.lead || '';
    }
  }

  if (assertion) {
    if (q && !/^assertion\b/i.test(q)) blocks.push({ kind: 'lead', text: q });
    blocks.push({ kind: 'assertion', text: assertion });
    if (reason) blocks.push({ kind: 'reason', text: reason });
    else blocks.push({ kind: 'paragraph', text: '(Reason not provided in this question.)' });
    return blocks;
  }

  if (Array.isArray(input.statements) && input.statements.length > 0) {
    if (q) blocks.push({ kind: 'lead', text: q });
    input.statements.forEach((s, i) => {
      blocks.push({ kind: 'statement', index: String(i + 1), text: cleanSpace(s) });
    });
    return blocks;
  }

  const numbered = extractNumberedStatements(q);
  if (numbered) {
    if (numbered.lead) blocks.push({ kind: 'lead', text: numbered.lead });
    for (const s of numbered.statements) {
      blocks.push({ kind: 'statement', index: s.index, text: s.text });
    }
    if (numbered.tail) blocks.push({ kind: 'paragraph', text: numbered.tail });
    return blocks;
  }

  if (q) blocks.push({ kind: 'paragraph', text: q });
  return blocks;
}

export function enrichQuestionStemFields<T extends {
  question?: string;
  assertion?: string;
  reason?: string;
  statements?: string[];
  question_type?: string;
}>(q: T): T {
  const text = cleanSpace(q.question || '');
  if (!q.assertion || !q.reason) {
    const ar = extractAssertionReason(text);
    if (ar?.assertion) {
      q.assertion = q.assertion || ar.assertion;
      if (ar.reason) q.reason = q.reason || ar.reason;
      q.question = ar.lead || (q.assertion && q.reason ? 'Choose the correct option for Assertion and Reason.' : q.question);
      if (q.assertion && q.reason) q.question_type = q.question_type || 'assertion_reason';
    }
  }
  if (!q.statements?.length) {
    const numbered = extractNumberedStatements(text);
    if (numbered && numbered.statements.length >= 2) {
      q.statements = numbered.statements.map((s) => s.text);
      q.question = [numbered.lead, numbered.tail].filter(Boolean).join(' ').trim() || q.question;
      q.question_type = q.question_type || 'multi_statement';
    }
  }
  return q;
}
