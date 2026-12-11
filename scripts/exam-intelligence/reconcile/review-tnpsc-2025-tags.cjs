// Manual review (2026-12-05) of the 64 TNPSC 2025 rows the tagger left as needs_review. STAGED ONLY.
// Each question was read in full; labels reuse the subject/topic names already used on TNPSC rows, except the
// General English topics (no English topics existed yet). confidence: high = unambiguous from the question itself.
const fs = require('node:fs'); const path = require('node:path');
const A = 'Aptitude & Mental Ability', AR = 'Arithmetic & Numerical Ability', SP = 'Series & Puzzles', LR = 'Logical Reasoning';
const E = 'General English';
const R = {
  'tnpsc-group1-prelims-2025': {
    100: [A, AR], 101: [A, AR], 95: [A, AR], 96: [A, AR], 97: [A, AR], 98: [A, AR], 99: [A, AR],
    187: [A, AR], 188: [A, AR], 189: [A, AR], 190: [A, AR], 191: [A, AR], 192: [A, AR], 193: [A, AR], 194: [A, AR], 195: [A, AR], 196: [A, AR], 198: [A, AR],
    102: [A, SP], 197: [A, SP], 199: [A, SP],
    103: [A, LR], 104: [A, LR], 105: [A, LR], 108: [A, LR], 200: [A, LR],
    17: ['History', 'Indian National Movement'],
    81: ['History', 'Tamil Nadu in Freedom Struggle'],
    59: ['Current Affairs', 'Government Schemes'],
    6: ['Science & Technology', 'Environment & Ecology'],
    89: ['Tamil Nadu Specific', 'Tamil Society & Sangam Literature', 'medium', 'English rendering of a Tamil literary text (country free of famine/plague/enemies)'],
    94: ['Tamil Nadu Specific', 'Tamil Society & Sangam Literature', 'medium', 'English rendering of a Tamil literary passage about poets and prizes'],
  },
  'tnpsc-group4-prelims-2025': {
    11: [E, 'Grammar'], 54: [E, 'Grammar'], 55: [E, 'Grammar'], 63: [E, 'Grammar'], 70: [E, 'Grammar'],
    13: [E, 'Vocabulary'], 14: [E, 'Vocabulary'], 16: [E, 'Vocabulary'], 18: [E, 'Vocabulary'], 20: [E, 'Vocabulary'], 30: [E, 'Vocabulary'], 44: [E, 'Vocabulary'], 49: [E, 'Vocabulary'], 80: [E, 'Vocabulary'],
    22: [E, 'Reading Comprehension'], 23: [E, 'Reading Comprehension'], 24: [E, 'Reading Comprehension'], 28: [E, 'Reading Comprehension'], 31: [E, 'Reading Comprehension'], 37: [E, 'Reading Comprehension'], 38: [E, 'Reading Comprehension'], 39: [E, 'Reading Comprehension'], 82: [E, 'Reading Comprehension'], 89: [E, 'Reading Comprehension'],
    40: [E, 'Translation'], 41: [E, 'Translation'],
    46: [E, 'Literature'], 47: [E, 'Literature'], 51: [E, 'Literature'], 100: [E, 'Literature'],
    48: [E, 'Reading Comprehension', 'low', 'General-science fact (largest planet) placed in the English part (Q1-100); owner to confirm part'],
    153: ['Current Affairs', 'International Current Affairs'],
  },
};
const f = path.join(__dirname, 'staging-tnpsc-2025-tags.json');
const doc = JSON.parse(fs.readFileSync(f, 'utf8'));
let n = 0; const miss = [];
for (const r of doc.rows) {
  if (r.status !== 'needs_review') continue;
  const [src, q] = [r.id.replace(/-q\d+$/, ''), +r.id.split('-q').pop()];
  const v = R[src]?.[q]; if (!v) { miss.push(r.id); continue; }
  Object.assign(r, { subject: v[0], subjectSource: 'manual_review_2026-12-05', topic: v[1], topicSource: 'manual_review_2026-12-05', confidence: v[2] || 'high', reviewNote: v[3] || null, status: 'reviewed_pending_owner_approval' });
  n++;
}
doc.note = 'STAGED ONLY - proposed tags, not written to pyq_questions. 64 needs_review rows manually reviewed 2026-12-05.';
fs.writeFileSync(f, JSON.stringify(doc, null, 1));
console.log({ reviewed: n, missing: miss });
