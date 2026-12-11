/**
 * Gate textbook citations — never invent NCERT/Samacheer badges without verified provenance.
 */

export type ProvenanceFields = {
  source_tier?: string | null;
  trust_status?: string | null;
  lesson_id?: string | null;
  chapter?: string | null;
  source?: string | null;
  source_type?: string | null;
};

/**
 * Verified enough to show a textbook citation badge.
 * Requires source_tier verified (or trust_status verified) AND (lesson_id or chapter).
 */
export function hasVerifiedTextbookProvenance(fields?: ProvenanceFields | null): boolean {
  if (!fields) return false;
  const tier = String(fields.source_tier || '').toLowerCase();
  const trust = String(fields.trust_status || '').toLowerCase();
  const verified = tier === 'verified' || trust === 'verified';
  if (!verified) return false;
  const lesson = String(fields.lesson_id || '').trim();
  const chapter = String(fields.chapter || '').trim();
  return !!(lesson || chapter);
}

export function buildVerifiedCitationLine(fields: ProvenanceFields): string | null {
  if (!hasVerifiedTextbookProvenance(fields)) return null;
  const parts: string[] = [];
  const src = String(fields.source || '').trim();
  if (src) parts.push(src);
  const chapter = String(fields.chapter || '').trim();
  if (chapter) parts.push(chapter);
  const lesson = String(fields.lesson_id || '').trim();
  if (lesson && !parts.includes(lesson)) parts.push(`lesson:${lesson}`);
  if (!parts.length) return null;
  return `Source: ${parts.join(' • ')}`;
}
