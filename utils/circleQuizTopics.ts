// Flattens the same static exam -> subject -> topic tree Quiz Hub already
// uses into one searchable list, and ranks matches with plain string scoring
// — no AI call, no network round trip. Every entry here is a real, existing
// Quiz Hub topic; picking one and pulling questions for it goes through the
// exact same Redis key Quiz Hub itself would use (see buildRedisKey below),
// so a Circle quiz never draws from a pool that doesn't actually exist.
import {
  DEFAULT_EXAMS,
  DEFAULT_SUBJECTS,
  DEFAULT_TOPICS,
  POPULATED_KEYS,
  type QuizExam,
  type QuizSubject,
  type QuizTopic,
} from './redisService';

export type CircleQuizTopicOption = {
  exam: QuizExam;
  subject: QuizSubject;
  topic: QuizTopic;
  /** "Topic — Subject · Exam", for the suggestion row. */
  label: string;
  searchText: string;
};

let cachedIndex: CircleQuizTopicOption[] | null = null;

export function getCircleQuizTopicIndex(): CircleQuizTopicOption[] {
  if (cachedIndex) return cachedIndex;
  const items: CircleQuizTopicOption[] = [];
  for (const exam of DEFAULT_EXAMS) {
    const subjects = DEFAULT_SUBJECTS[exam.id] || [];
    for (const subject of subjects) {
      if (!POPULATED_KEYS.has(subject.redisKey)) continue;
      const topics = DEFAULT_TOPICS[`${exam.id}:${subject.id}`] || [];
      for (const topic of topics) {
        const label = `${topic.name} — ${subject.name} · ${exam.name}`;
        items.push({
          exam,
          subject,
          topic,
          label,
          searchText: label.toLowerCase(),
        });
      }
    }
  }
  cachedIndex = items;
  return items;
}

// Same key-construction logic as app/quiz-hub/index.tsx's handleSelectTopic —
// keep these in sync; a Circle quiz must pull from the identical pool a
// student would reach by browsing Quiz Hub themselves.
export function buildCircleQuizRedisKey(opt: CircleQuizTopicOption): string {
  const { exam, subject, topic } = opt;
  const isSchoolExam = exam.id === 'ncert' || exam.id === 'samacheer';
  const subjectKey = isSchoolExam
    ? (topic.redisKey ?? topic.id)
    : (topic.redisKey ?? subject.redisKey ?? topic.id);
  const isFullRedisKey = String(subjectKey).startsWith('quiz:subject:');
  return isSchoolExam
    ? (isFullRedisKey ? subjectKey : `${subjectKey}:${exam.id}:${subject.id}`)
    : (isFullRedisKey ? subjectKey : `${subjectKey}:${exam.id}:${topic.id}`);
}

// Not-strict, not-AI ranking: exact prefix on the topic name scores highest,
// a word-boundary match next, a plain substring anywhere last. Typos beyond
// a missed/extra letter won't match — that's a deliberate simplicity
// trade-off, not fuzzy edit-distance matching.
export function searchCircleQuizTopics(query: string, limit = 8): CircleQuizTopicOption[] {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];
  const index = getCircleQuizTopicIndex();
  const scored: { item: CircleQuizTopicOption; score: number }[] = [];
  for (const item of index) {
    const name = item.topic.name.toLowerCase();
    let score = -1;
    if (name.startsWith(q)) score = 3;
    else if (new RegExp(`\\b${q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(name)) score = 2;
    else if (item.searchText.includes(q)) score = 1;
    if (score > 0) scored.push({ item, score });
  }
  scored.sort((a, b) => b.score - a.score || a.item.topic.name.length - b.item.topic.name.length);
  return scored.slice(0, limit).map((s) => s.item);
}
