/**
 * CommonJS mirror of utils/mockSectionalTiming.ts for node:test.
 */
function buildSectionTimingSpecs(sections, fallbackDurationMin = 20) {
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

function sectionIndexForQuestion(specs, questionIndex) {
  const idx = specs.findIndex((s) => questionIndex >= s.startIndex && questionIndex < s.endIndex);
  return idx >= 0 ? idx : 0;
}

function isQuestionLocked(specs, lockedSections, questionIndex) {
  const si = sectionIndexForQuestion(specs, questionIndex);
  return lockedSections.includes(si);
}

function canNavigateTo(specs, lockedSections, activeSectionIndex, targetQuestionIndex) {
  const targetSection = sectionIndexForQuestion(specs, targetQuestionIndex);
  if (lockedSections.includes(targetSection)) return false;
  return targetSection === activeSectionIndex;
}

function advanceSection(specs, activeSectionIndex, lockedSections) {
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

function initialSectionalState(specs) {
  const first = specs[0];
  return {
    activeSectionIndex: 0,
    sectionSecondsLeft: first ? Math.max(1, Math.round(first.durationMin * 60)) : 0,
    lockedSections: [],
  };
}

module.exports = {
  buildSectionTimingSpecs,
  sectionIndexForQuestion,
  isQuestionLocked,
  canNavigateTo,
  advanceSection,
  initialSectionalState,
};
