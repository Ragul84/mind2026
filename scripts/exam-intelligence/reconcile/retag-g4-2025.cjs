// Proposed clean subject/topic tags for all of TNPSC Group 4 2025 (owner asked 2026-12-05). STAGED ONLY.
// Q1-100 is the General English part: subject is certain; topic by rule from the question wording (medium).
// Q101-200: each question read and tagged by hand (high unless marked). Labels reuse existing TNPSC names.
const fs = require('node:fs'); const path = require('node:path');
const pyqs = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '.cache', 'pyqs.json'), 'utf8')).filter((x) => x.source_id === 'tnpsc-group4-prelims-2025');
const prev = JSON.parse(fs.readFileSync(path.join(__dirname, 'staging-tnpsc-2025-tags.json'), 'utf8')).rows;
const n = (x) => +x.id.split('-q').pop();
const TN = 'Tamil Nadu Specific', H = 'History', P = 'Polity', EC = 'Economy', S = 'Science & Technology', G = 'Geography', CA = 'Current Affairs', A = 'Aptitude & Mental Ability';
const lit = [TN, 'Tamil Society & Sangam Literature'], tnf = [TN, 'Tamil Nadu in Freedom Struggle'], tnc = [TN, 'Tamil Nadu Culture & Heritage'], dsr = [TN, 'Dravidian & Self-Respect Movement'], tne = [TN, 'Tamil Nadu Economy & Development'];
const ar = [A, 'Arithmetic & Numerical Ability'], sp = [A, 'Series & Puzzles'], lr = [A, 'Logical Reasoning'], inm = [H, 'Indian National Movement'];
const M = {
  101: tne, 102: tne, 103: tne, 104: [...dsr, 'medium'], 105: [P, 'Rights Bodies, RTI & Governance'], 106: [CA, 'Government Schemes'],
  107: [EC, 'Agriculture & Rural Development'], 108: [EC, 'Fiscal Policy & Taxation'], 109: tne, 110: [EC, 'National Economy & Planning'],
  111: lit, 112: lit, 113: lit, 114: lit, 115: tnf, 116: [...inm, 'medium'], 117: dsr, 118: tnf, 119: tnf, 120: tnc, 121: tnc,
  122: [S, 'Zoology'], 123: [S, 'Botany'], 124: [S, 'Chemistry'], 125: [CA, 'National Current Affairs'], 126: [G, 'Population & Transport'],
  127: [P, 'Constitution & Preamble'], 128: [H, 'South Indian History'], 129: [H, 'Indian Culture & Heritage', 'medium'], 130: inm, 131: inm,
  132: [H, 'Ancient India & Indus Valley'], 133: [CA, 'Sports, Awards & Persons in News'], 134: [P, 'Rights Bodies, RTI & Governance', 'medium'],
  135: [P, 'Judiciary'], 136: [P, 'Union & State Government'], 137: [P, 'Union & State Government'], 138: [CA, 'Sports, Awards & Persons in News', 'medium'],
  139: [P, 'Union & State Government'], 140: ar, 141: ar, 142: ar, 143: ar, 144: ar, 145: ar, 146: ar, 147: ar, 148: ar, 149: sp, 150: sp, 151: lr, 152: sp,
  153: [CA, 'International Current Affairs'], 154: tne, 155: tne, 156: tne, 157: [P, 'Rights Bodies, RTI & Governance', 'medium'], 158: [EC, 'Banking & Monetary Policy'],
  159: [EC, 'Welfare Schemes'], 160: [EC, 'Agriculture & Rural Development'], 161: [EC, 'Agriculture & Rural Development', 'medium'], 162: [EC, 'National Economy & Planning'],
  163: lit, 164: lit, 165: [...dsr, 'medium'], 166: dsr, 167: tnc, 168: dsr, 169: tnf, 170: lit, 171: tnc, 172: [S, 'Health & Human Physiology'], 173: [S, 'Physics'],
  174: [CA, 'Government Schemes'], 175: [G, 'Population & Transport'], 176: [G, 'Agriculture & Rural Development', 'medium'], 177: [H, 'South Indian History'], 178: tnf,
  179: inm, 180: tnf, 181: inm, 182: [CA, 'National Current Affairs', 'medium'], 183: [P, 'Rights Bodies, RTI & Governance'], 184: [P, 'Elections'],
  185: [P, 'Local Government & Panchayat Raj'], 186: [P, 'Fundamental Rights & Duties'], 187: [P, 'Constitution & Preamble'], 188: [P, 'Constitution & Preamble'],
  189: ar, 190: ar, 191: ar, 192: ar, 193: ar, 194: ar, 195: ar, 196: lr, 197: lr, 198: lr, 199: sp, 200: ar,
};
const engTopic = (t) => /[஀-௿]/.test(t) ? 'Translation' : /^(Passage|Text|Scenario)|passage|following (paragraph|text)|inferred|NOT mentioned/i.test(t) ? 'Reading Comprehension'
  : /figure of speech|poem|poet|lines|seagull|Stevenson|author/i.test(t) ? 'Literature' : /synonym|antonym|meaning|stands for|plural|word|collocation|phrasal|term|letter/i.test(t) ? 'Vocabulary' : 'Grammar';
const rows = pyqs.sort((a, b) => n(a) - n(b)).map((x) => {
  const reviewed = prev.find((r) => r.id === x.id && r.subjectSource === 'manual_review_2026-12-05');
  let subject, topic, confidence, method;
  if (reviewed) [subject, topic, confidence, method] = [reviewed.subject, reviewed.topic, reviewed.confidence, 'manual_review (already applied)'];
  else if (n(x) <= 100) [subject, topic, confidence, method] = ['General English', engTopic(x.question_text), 'medium', 'part_A_rule'];
  else { const m = M[n(x)]; if (!m) throw new Error('no tag ' + x.id); [subject, topic, confidence, method] = [m[0], m[1], m[2] || 'high', 'manual_review']; }
  return { id: x.id, q: n(x), question: x.question_text.replace(/\s+/g, ' ').slice(0, 110), currentSubject: x.subject, currentTopic: x.topic || null, subject, topic, confidence, method, changes: x.subject !== subject };
});
fs.writeFileSync(path.join(__dirname, 'staging-tnpsc-g4-2025-retag.json'), JSON.stringify({ note: 'STAGED ONLY - full re-tag proposal for TNPSC Group 4 2025; not written to pyq_questions.', rows }, null, 1));
const c = {}; rows.forEach((r) => (c[r.subject] = (c[r.subject] || 0) + 1));
console.log({ total: rows.length, changesSubject: rows.filter((r) => r.changes).length, byConfidence: rows.reduce((o, r) => ((o[r.confidence] = (o[r.confidence] || 0) + 1), o), {}), bySubject: c });
