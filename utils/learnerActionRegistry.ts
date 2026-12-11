import type { EvidenceTier, LearnerActionType, ValidatedLearnerAction } from './learnerEvidenceResolver';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SAFE_ID = /^[a-zA-Z0-9:_-]{1,240}$/;

export interface ActionCandidate {
  id?: unknown;
  type?: unknown;
  title?: unknown;
  reason?: unknown;
  estimatedMinutes?: unknown;
  evidenceTier?: unknown;
  target?: Record<string, unknown>;
}

const TYPES = new Set<LearnerActionType>([
  'START_RECOVERY', 'START_ADAPTIVE_RECOVERY', 'START_PRACTICE', 'OPEN_TEST', 'OPEN_PYQ', 'OPEN_SOURCE',
  'CONTINUE_LESSON', 'OPEN_STUDY_LAB', 'OPEN_MASTERY', 'OPEN_MISTAKES', 'START_QUICK_SPRINT',
]);

const safeText = (value: unknown, max: number) => String(value || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const safeId = (value: unknown) => {
  const text = safeText(value, 240);
  return SAFE_ID.test(text) || UUID.test(text) ? text : '';
};

export function validateLearnerAction(candidate: ActionCandidate): ValidatedLearnerAction | null {
  const type = safeText(candidate.type, 40) as LearnerActionType;
  if (!TYPES.has(type)) return null;
  const id = safeId(candidate.id) || `${type.toLowerCase()}:default`;
  const target = candidate.target || {};
  const evidenceTier = Math.max(0, Math.min(5, Number(candidate.evidenceTier) || 0)) as EvidenceTier;
  let route = '';
  const cleanTarget: ValidatedLearnerAction['target'] = {};

  if (type === 'START_RECOVERY') {
    const recoveryTaskId = safeId(target.recoveryTaskId);
    if (!UUID.test(recoveryTaskId) || evidenceTier < 4) return null;
    cleanTarget.recoveryTaskId = recoveryTaskId; route = `/recovery/${recoveryTaskId}`;
  } else if (type === 'START_ADAPTIVE_RECOVERY') {
    const conceptId = safeId(target.conceptId);
    if (!UUID.test(conceptId) || evidenceTier < 3) return null;
    cleanTarget.conceptId = conceptId;
    route = `/adaptive-recovery/${conceptId}`;
  } else if (type === 'OPEN_TEST') {
    const testId = safeId(target.testId);
    const attemptId = safeId(target.attemptId);
    if (attemptId && UUID.test(attemptId)) { cleanTarget.attemptId = attemptId; route = `/test-series/runner/${safeId(target.testId) || 'resume'}?attemptId=${attemptId}`; }
    else if (testId && UUID.test(testId)) { cleanTarget.testId = testId; route = `/test-series/test/${testId}`; }
    else return null;
  } else if (type === 'CONTINUE_LESSON') {
    const lessonId = safeId(target.lessonId); if (!lessonId) return null;
    cleanTarget.lessonId = lessonId; route = `/study/lesson-intro?lessonId=${encodeURIComponent(lessonId)}`;
  } else if (type === 'OPEN_STUDY_LAB') {
    const studyLabSessionId = safeId(target.studyLabSessionId);
    if (studyLabSessionId) cleanTarget.studyLabSessionId = studyLabSessionId;
    route = studyLabSessionId ? `/(tabs)/learn?sessionId=${encodeURIComponent(studyLabSessionId)}` : '/(tabs)/learn';
  } else if (type === 'START_PRACTICE') {
    const examId = safeId(target.examId); const subjectId = safeId(target.subjectId); const topicId = safeId(target.topicId);
    if (examId) cleanTarget.examId = examId; if (subjectId) cleanTarget.subjectId = subjectId; if (topicId) cleanTarget.topicId = topicId;
    const query = [examId && `exam=${encodeURIComponent(examId)}`, subjectId && `subject=${encodeURIComponent(subjectId)}`, topicId && `topic=${encodeURIComponent(topicId)}`].filter(Boolean).join('&');
    route = `/quiz-hub${query ? `?${query}` : ''}`;
  } else if (type === 'OPEN_PYQ') route = '/pyq';
  else if (type === 'OPEN_SOURCE') {
    const sourceId = safeId(target.sourceId); if (!sourceId) return null;
    cleanTarget.sourceId = sourceId; route = `/study/lesson-reader?sourceId=${encodeURIComponent(sourceId)}`;
  } else if (type === 'OPEN_MASTERY') route = '/mastery';
  else if (type === 'OPEN_MISTAKES') route = '/quiz/mistakes';
  else if (type === 'START_QUICK_SPRINT') {
    const examId = safeId(target.examId); const subjectId = safeId(target.subjectId); const topicId = safeId(target.topicId);
    if (examId) cleanTarget.examId = examId; if (subjectId) cleanTarget.subjectId = subjectId; if (topicId) cleanTarget.topicId = topicId;
    const query = [examId && `examId=${encodeURIComponent(examId)}`, subjectId && `subjectId=${encodeURIComponent(subjectId)}`, topicId && `topicId=${encodeURIComponent(topicId)}`].filter(Boolean).join('&');
    route = `/quiz/reader?mode=quick-sprint${query ? `&${query}` : ''}`;
  }

  if (!route) return null;
  return {
    id,
    type,
    title: safeText(candidate.title, 100) || 'Continue learning',
    reason: safeText(candidate.reason, 240) || 'Recommended from your current learning context.',
    estimatedMinutes: Number.isFinite(Number(candidate.estimatedMinutes)) ? Math.max(1, Math.min(180, Math.round(Number(candidate.estimatedMinutes)))) : null,
    evidenceTier,
    target: cleanTarget,
    route,
  };
}

export function validateLearnerActions(candidates: ActionCandidate[], max = 6) {
  const seen = new Set<string>();
  return (Array.isArray(candidates) ? candidates : []).map(validateLearnerAction).filter((action): action is ValidatedLearnerAction => {
    if (!action || seen.has(action.id)) return false;
    seen.add(action.id); return true;
  }).slice(0, Math.max(1, Math.min(10, max)));
}
