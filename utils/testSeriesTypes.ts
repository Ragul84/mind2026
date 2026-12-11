/** Assessment V2 Phase 2 - Test Series domain contracts. */

export type SeriesStatus = 'draft' | 'published' | 'archived';
export type SeriesType = 'complete' | 'foundation' | 'sectional' | 'ca' | 'mixed';
export type TestCreationMode = 'frozen' | 'blueprint';
export type RankPolicy = 'first_attempt' | 'best_attempt';
export type TestType =
  | 'topic'
  | 'chapter'
  | 'subject'
  | 'sectional'
  | 'mini_mock'
  | 'full_mock'
  | 'pyq_paper'
  | 'current_affairs'
  | 'revision';

export const TEST_TYPE_LABELS: Record<TestType, string> = {
  topic: 'Topic Test',
  chapter: 'Chapter Test',
  subject: 'Subject Test',
  sectional: 'Sectional Test',
  mini_mock: 'Mini Mock',
  full_mock: 'Full Mock',
  pyq_paper: 'PYQ Paper',
  current_affairs: 'Current Affairs Test',
  revision: 'Revision Test',
};

export interface BlueprintSection {
  id: string;
  name: string;
  count: number;
  pools?: string[];
  durationMin?: number;
  subject?: string;
}

export interface TestBlueprintDef {
  slug: string;
  exam: string;
  title: string;
  question_count: number;
  duration_min: number;
  marks_per_question: number;
  negative_mark: number;
  sectional_timing?: boolean;
  sections: BlueprintSection[];
  subject_distribution?: Record<string, number>;
  topic_distribution?: Record<string, number>;
  difficulty_distribution?: Record<string, number>;
  format_distribution?: Record<string, number>;
  pyq_inspired_share?: number;
  current_affairs_share?: number;
  static_vs_current?: Record<string, number>;
  min_qa_status?: string;
  duplicate_family_limit?: number;
  historical_weighting?: boolean;
  expected_response_ms_by_subject?: Record<string, number>;
  provenance_requirements?: {
    require_explanations?: boolean;
    require_verified_source?: boolean;
    allowed_source_types?: string[];
  };
  exclusion_rules?: {
    question_ids?: string[];
    family_keys?: string[];
    source_types?: string[];
  };
  metadata?: Record<string, unknown>;
}

/** Private editorial snapshot. Never send this shape before submission. */
export interface FrozenQuestion {
  id: string;
  question: string;
  options: string[];
  answer_index: number;
  explanation?: string;
  subject?: string;
  topic?: string;
  difficulty?: string;
  format?: string;
  familyKey?: string;
  sectionId?: string;
  redis_key?: string;
  trust_status?: string;
  source_type?: string;
  source_tier?: string;
  source_refs?: { label?: string; url?: string; tier?: string }[];
  explanation_why?: string;
  explanation_trap?: string;
  textbook_citation?: string | null;
  concept_keys?: string[];
  concept_mapping_status?: 'verified' | 'inferred' | 'unresolved';
  [key: string]: unknown;
}

/** Live paper contract. Answer and explanation fields are intentionally absent. */
export interface TestPaperQuestion {
  id: string;
  question: string;
  options: string[];
  subject?: string;
  topic?: string;
  difficulty?: string;
  format?: string;
  familyKey?: string;
  sectionId?: string;
  redis_key?: string;
  trust_status?: string;
  source_type?: string;
  source_tier?: string;
  [key: string]: unknown;
}

export interface TestAnswerDetail {
  selected: number | null;
  marked?: boolean;
  response_ms?: number | null;
  changed_count?: number;
}

export interface MarkingRules {
  marks_per_question: number;
  negative_mark: number;
  max_marks: number;
  sectional_timing: boolean;
  sections: BlueprintSection[];
}

export interface SpeedBandCounts {
  fast_correct: number;
  slow_correct: number;
  fast_wrong: number;
  slow_wrong: number;
}

export interface DimensionScore {
  dimension?: string;
  key?: string;
  label?: string;
  attempted: number;
  correct: number;
  incorrect: number;
  skipped: number;
  accuracy: number;
  net_marks: number;
  avg_response_ms: number | null;
}

export interface TestAttemptSession {
  attempt_id: string;
  attempt_number: number;
  server_deadline_at: string;
  server_now?: string;
  is_rank_counting: boolean;
  version: number;
  resumed: boolean;
  status?: 'in_progress' | 'submitted' | 'auto_submitted';
  answers: Record<string, TestAnswerDetail>;
  current_question_index: number;
  marked_question_ids: string[];
  active_section_index?: number;
  section_deadline_at?: string | null;
  locked_section_ids?: string[];
  paper: TestPaperQuestion[];
  marking_rules: MarkingRules;
  test: {
    id: string;
    series_id: string;
    title: string;
    description?: string;
    instructions?: string;
    test_type: TestType;
    duration_min: number;
    question_count: number;
    rank_eligible: boolean;
    sectional_timing?: boolean;
    [key: string]: unknown;
  };
}

export interface TestRankResult {
  rank: number | null;
  percentile: number | null;
  total_participants: number;
  is_rank_counting: boolean;
}

export interface TestAttemptResultPayload {
  attempt: {
    id: string;
    attempt_number: number;
    status: 'submitted' | 'auto_submitted';
    net_score: number;
    max_marks: number;
    accuracy: number;
    percentage: number;
    duration_sec: number;
    attempted: number;
    correct: number;
    wrong: number;
    skipped: number;
    gross_marks: number;
    negative_marks: number;
    section_scores: DimensionScore[];
    subject_scores: DimensionScore[];
    topic_scores: DimensionScore[];
    speed_bands: SpeedBandCounts;
    submitted_at?: string;
    [key: string]: unknown;
  };
  test: TestAttemptSession['test'];
  rank: TestRankResult;
}

export interface TestReviewQuestion extends FrozenQuestion {
  position?: number;
  selected_index: number | null;
  correct_index: number;
  is_correct: boolean | null;
  is_skipped: boolean;
  response_ms: number | null;
  changed_count: number;
  marked_for_review: boolean;
  marks_awarded: number;
  speed_band?: keyof SpeedBandCounts | null;
}
