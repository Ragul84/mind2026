import { supabase } from '@/utils/supabaseService';

export type CircleType = 'class' | 'family' | 'mentor';
export type LearningCircle = { id: string; name: string; circle_type: CircleType; join_code: string; my_role: string; member_count: number; is_owner: boolean };
export type CircleMember = { user_id: string; full_name: string; avatar_url?: string | null; role: string; primary_exam?: string | null; class_level?: number | null; total_xp: number; due_revision_count: number };
export type CircleAssignment = {
  id: string; title: string; instructions?: string | null; topic?: string | null; subject?: string | null;
  quiz_route?: string | null; due_at?: string | null; created_at: string; my_status: 'assigned' | 'started' | 'completed';
  my_score?: number | null; completed_count: number; assigned_count: number;
};
export type CircleLearnerSignal = {
  learner_user_id: string; full_name: string; role: string; primary_exam?: string | null; class_level?: number | null;
  total_xp: number; due_revision_count: number; active_weak_topic_count: number;
  assignment_completed_count: number; assignment_total_count: number; last_learning_at?: string | null;
};
export type CircleNotification = { id: string; circle_id?: string | null; kind: string; title: string; body: string; payload: Record<string, unknown>; read_at?: string | null; created_at: string };
export type CircleProgressLink = { learner_user_id: string; status: 'pending' | 'approved' | 'revoked'; requested_at: string; decided_at?: string | null };
export type CircleQuiz = {
  id: string; title: string; topic_label: string; question_count: number; starts_at: string;
  status: 'scheduled' | 'live' | 'completed';
  my_correct_count?: number | null; my_total_count?: number | null; my_score?: number | null;
  attempt_count: number; created_at: string;
};
export type CircleQuizResult = { learner_user_id: string; full_name: string; correct_count: number; total_count: number; score: number; completed_at: string };

export const CircleService = {
  async getMine(): Promise<LearningCircle[]> {
    const { data, error } = await supabase.rpc('get_my_learning_circles');
    if (error) throw error;
    return (data || []) as LearningCircle[];
  },
  async create(name: string, type: CircleType, ownerRole: 'student' | 'parent' | 'mentor' = 'student') {
    const { data, error } = await supabase.rpc('create_learning_circle', { p_name: name, p_circle_type: type, p_owner_role: ownerRole });
    if (error) throw error;
    return data as Pick<LearningCircle, 'id' | 'name' | 'circle_type' | 'join_code'> & { role: string };
  },
  async join(code: string, role: 'student' | 'parent' | 'mentor' = 'student') {
    const { data, error } = await supabase.rpc('join_learning_circle', { p_join_code: code, p_role: role });
    if (error) throw error;
    return data;
  },
  async members(circleId: string): Promise<CircleMember[]> {
    const { data, error } = await supabase.rpc('get_learning_circle_members', { p_circle_id: circleId });
    if (error) throw error;
    return (data || []) as CircleMember[];
  },
  async leave(circleId: string) {
    const { error } = await supabase.rpc('leave_learning_circle', { p_circle_id: circleId });
    if (error) throw error;
  },
  async dashboard(circleId: string): Promise<CircleLearnerSignal[]> {
    const { data, error } = await supabase.rpc('get_learning_circle_dashboard', { p_circle_id: circleId });
    if (error) throw error;
    return (data || []) as CircleLearnerSignal[];
  },
  async assignments(circleId: string): Promise<CircleAssignment[]> {
    const { data, error } = await supabase.rpc('get_learning_circle_assignments', { p_circle_id: circleId });
    if (error) throw error;
    return (data || []) as CircleAssignment[];
  },
  async createAssignment(input: { circleId: string; title: string; instructions?: string; topic?: string; subject?: string; quizRoute?: string; dueAt?: string | null }) {
    const { data, error } = await supabase.rpc('create_learning_circle_assignment', {
      p_circle_id: input.circleId, p_title: input.title, p_instructions: input.instructions || null,
      p_topic: input.topic || null, p_subject: input.subject || null, p_quiz_route: input.quizRoute || null,
      p_due_at: input.dueAt || null,
    });
    if (error) throw error;
    return data;
  },
  async updateAssignmentProgress(assignmentId: string, status: 'started' | 'completed', score?: number | null) {
    const { error } = await supabase.rpc('update_learning_circle_assignment_progress', { p_assignment_id: assignmentId, p_status: status, p_score: score ?? null });
    if (error) throw error;
  },
  async requestProgressLink(circleId: string, learnerUserId: string) {
    const { error } = await supabase.rpc('request_learning_circle_progress_link', { p_circle_id: circleId, p_learner_user_id: learnerUserId });
    if (error) throw error;
  },
  async respondToProgressLink(linkId: string, approve: boolean) {
    const { error } = await supabase.rpc('respond_learning_circle_progress_link', { p_link_id: linkId, p_approve: approve });
    if (error) throw error;
  },
  async notifications(limit = 30): Promise<CircleNotification[]> {
    const { data, error } = await supabase.rpc('get_my_learning_circle_notifications', { p_limit: limit });
    if (error) throw error;
    return (data || []) as CircleNotification[];
  },
  async markNotificationRead(notificationId: string) {
    const { error } = await supabase.rpc('mark_learning_circle_notification_read', { p_notification_id: notificationId });
    if (error) throw error;
  },
  async rename(circleId: string, name: string) {
    const { error } = await supabase.rpc('rename_learning_circle', { p_circle_id: circleId, p_name: name });
    if (error) throw error;
  },
  async rotateCode(circleId: string): Promise<string> {
    const { data, error } = await supabase.rpc('rotate_learning_circle_code', { p_circle_id: circleId });
    if (error) throw error;
    return data as string;
  },
  async removeMember(circleId: string, memberUserId: string) {
    const { error } = await supabase.rpc('remove_learning_circle_member', { p_circle_id: circleId, p_member_user_id: memberUserId });
    if (error) throw error;
  },
  async myProgressLinks(circleId: string): Promise<CircleProgressLink[]> {
    const { data, error } = await supabase.rpc('get_my_circle_progress_links', { p_circle_id: circleId });
    if (error) throw error;
    return (data || []) as CircleProgressLink[];
  },
  async createQuiz(input: { circleId: string; title: string; topicLabel: string; questions: unknown[]; questionCount: number; startsAt: string }) {
    const { data, error } = await supabase.rpc('create_learning_circle_quiz', {
      p_circle_id: input.circleId, p_title: input.title, p_topic_label: input.topicLabel,
      p_questions: input.questions, p_question_count: input.questionCount, p_starts_at: input.startsAt,
    });
    if (error) throw error;
    return data;
  },
  async quizzes(circleId: string): Promise<CircleQuiz[]> {
    const { data, error } = await supabase.rpc('get_learning_circle_quizzes', { p_circle_id: circleId });
    if (error) throw error;
    return (data || []) as CircleQuiz[];
  },
  async quizQuestions(quizId: string): Promise<any[]> {
    const { data, error } = await supabase.rpc('get_learning_circle_quiz_questions', { p_quiz_id: quizId });
    if (error) throw error;
    return (data || []) as any[];
  },
  async submitQuizAttempt(quizId: string, correctCount: number, totalCount: number, score: number) {
    const { error } = await supabase.rpc('submit_learning_circle_quiz_attempt', {
      p_quiz_id: quizId, p_correct_count: correctCount, p_total_count: totalCount, p_score: score,
    });
    if (error) throw error;
  },
  async quizResults(quizId: string): Promise<CircleQuizResult[]> {
    const { data, error } = await supabase.rpc('get_learning_circle_quiz_results', { p_quiz_id: quizId });
    if (error) throw error;
    return (data || []) as CircleQuizResult[];
  },
};
