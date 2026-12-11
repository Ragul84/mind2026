/**
 * Pure sectional-timing helpers for mock exams (Assessment V2 Phase 1I).
 * Extracted for unit testing — no React deps.
 */

export interface SectionTimingSpec {
  id: string;
  name: string;
  /** Inclusive start index in the flat question list. */
  startIndex: number;
  /** Exclusive end index. */
  endIndex: number;
  /** Section duration in minutes (required when sectional timing is on). */
  durationMin: number;
}

export interface SectionalState {
  activeSectionIndex: number;
  /** Seconds remaining in the active section. */
  sectionSecondsLeft: number;
  /** Locked section indices (completed / timed out). */
  lockedSections: number[];
}

export function buildSectionTimingSpecs(
  sections: Array<{ id: string; name: string; durationMin?: number; questions: Array<{ index: number }> }>,
  fallbackDurationMin = 20,
): SectionTimingSpec[] {
  return sections.map((sec) => {
    const indices = (sec.questions || []).map((q) => q.index).sort((a, b) => a - b);
    const startIndex = indices.length ? indices[0] : 0;
    const endIndex = indices.length ? indices[indices.length - 1] + 1 : startIndex;
    return {
      id: sec.id,
      name: sec.name,
      startIndex,
      endIndex,
      durationMin: typeof sec.durationMin === 'number' && sec.durationMin > 0 ? sec.durationMin : fallbackDurationMin,
    };
  });
}

export function sectionIndexForQuestion(specs: SectionTimingSpec[], questionIndex: number): number {
  const idx = specs.findIndex((s) => questionIndex >= s.startIndex && questionIndex < s.endIndex);
  return idx >= 0 ? idx : 0;
}

export function isQuestionLocked(specs: SectionTimingSpec[], lockedSections: number[], questionIndex: number): boolean {
  const si = sectionIndexForQuestion(specs, questionIndex);
  return lockedSections.includes(si);
}

export function canNavigateTo(
  specs: SectionTimingSpec[],
  lockedSections: number[],
  activeSectionIndex: number,
  targetQuestionIndex: number,
): boolean {
  const targetSection = sectionIndexForQuestion(specs, targetQuestionIndex);
  if (lockedSections.includes(targetSection)) return false;
  // May only sit in the active (current) unlocked section
  return targetSection === activeSectionIndex;
}

export function advanceSection(
  specs: SectionTimingSpec[],
  activeSectionIndex: number,
  lockedSections: number[],
): { nextActive: number; locked: number[]; done: boolean; nextSeconds: number } {
  const locked = [...new Set([...lockedSections, activeSectionIndex])].sort((a, b) => a - b);
  const nextActive = activeSectionIndex + 1;
  if (nextActive >= specs.length) {
    return { nextActive: activeSectionIndex, locked, done: true, nextSeconds: 0 };
  }
  return {
    nextActive,
    locked,
    done: false,
    nextSeconds: Math.max(1, Math.round(specs[nextActive].durationMin * 60)),
  };
}

export function initialSectionalState(specs: SectionTimingSpec[]): SectionalState {
  const first = specs[0];
  return {
    activeSectionIndex: 0,
    sectionSecondsLeft: first ? Math.max(1, Math.round(first.durationMin * 60)) : 0,
    lockedSections: [],
  };
}
