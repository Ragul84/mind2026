/**
 * node --test __tests__/assessment-v2/mockSectionalTiming.test.js
 */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');

// Inline minimal copy of logic so tests don't need TS transpile —
// keep in sync with utils/mockSectionalTiming.ts (also mirrored under scripts/lib).
const {
  buildSectionTimingSpecs,
  sectionIndexForQuestion,
  canNavigateTo,
  advanceSection,
  initialSectionalState,
  isQuestionLocked,
} = require(path.join(__dirname, '../../scripts/lib/mock-sectional-timing.cjs'));

describe('mockSectionalTiming', () => {
  const sections = [
    { id: 'english', name: 'English', durationMin: 20, questions: [{ index: 0 }, { index: 1 }, { index: 2 }] },
    { id: 'reasoning', name: 'Reasoning', durationMin: 20, questions: [{ index: 3 }, { index: 4 }] },
    { id: 'quant', name: 'Quant', durationMin: 20, questions: [{ index: 5 }, { index: 6 }, { index: 7 }] },
  ];

  it('builds contiguous specs', () => {
    const specs = buildSectionTimingSpecs(sections);
    assert.equal(specs.length, 3);
    assert.equal(specs[0].startIndex, 0);
    assert.equal(specs[0].endIndex, 3);
    assert.equal(specs[1].startIndex, 3);
    assert.equal(specs[2].endIndex, 8);
    assert.equal(specs[0].durationMin, 20);
  });

  it('maps question to section', () => {
    const specs = buildSectionTimingSpecs(sections);
    assert.equal(sectionIndexForQuestion(specs, 0), 0);
    assert.equal(sectionIndexForQuestion(specs, 3), 1);
    assert.equal(sectionIndexForQuestion(specs, 7), 2);
  });

  it('locks prior sections and blocks navigation back', () => {
    const specs = buildSectionTimingSpecs(sections);
    const locked = [0];
    assert.equal(isQuestionLocked(specs, locked, 1), true);
    assert.equal(canNavigateTo(specs, locked, 1, 0), false);
    assert.equal(canNavigateTo(specs, locked, 1, 4), true);
    assert.equal(canNavigateTo(specs, locked, 1, 6), false); // future section
  });

  it('auto-advances and finishes after last section', () => {
    const specs = buildSectionTimingSpecs(sections);
    const a = advanceSection(specs, 0, []);
    assert.equal(a.done, false);
    assert.equal(a.nextActive, 1);
    assert.deepEqual(a.locked, [0]);
    assert.equal(a.nextSeconds, 20 * 60);

    const b = advanceSection(specs, 2, [0, 1]);
    assert.equal(b.done, true);
    assert.ok(b.locked.includes(2));
  });

  it('initial state uses first section duration', () => {
    const specs = buildSectionTimingSpecs(sections);
    const s = initialSectionalState(specs);
    assert.equal(s.activeSectionIndex, 0);
    assert.equal(s.sectionSecondsLeft, 1200);
    assert.deepEqual(s.lockedSections, []);
  });
});
