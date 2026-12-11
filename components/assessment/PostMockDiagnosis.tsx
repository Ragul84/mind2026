import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { LearnerIntelligenceService } from '@/utils/learnerIntelligenceService';
import type {
  LearnerConceptSummary,
  PostMockDiagnosis as Diagnosis,
  RecoveryTaskSummary,
} from '@/utils/learnerIntelligenceTypes';
import { PyqInsightsService, type PyqFrequencyBand } from '@/utils/pyqInsightsService';
import { supabase } from '@/utils/supabaseService';
import {
  buildPostMockTeachPacks,
  TEACH_PACK_EMPTY_COPY,
  type LearningObjectRefRow,
  type PostMockTeachPack,
} from '@/utils/postMockTeachPacks';

const PYQ_COPY: Record<PyqFrequencyBand, string> = {
  high: 'High PYQ frequency - Frequently tested historically',
  medium: 'Medium PYQ frequency - Appears regularly in available papers',
  low: 'Low PYQ frequency in available papers',
  unknown: 'PYQ frequency unknown for this concept',
};

export default function PostMockDiagnosis({ attemptId }: { attemptId: string }) {
  const router = useRouter();
  const [data, setData] = useState<Diagnosis | null>(null);
  const [loading, setLoading] = useState(true);
  const [exam, setExam] = useState<string | null>(null);
  const [pyq, setPyq] = useState<Record<string, PyqFrequencyBand>>({});
  const [teachPacks, setTeachPacks] = useState<PostMockTeachPack[]>([]);

  useEffect(() => {
    let alive = true;
    (async () => {
      const value = await LearnerIntelligenceService.getPostMockDiagnosis(attemptId);
      let examId: string | null = null;
      try {
        const { data: attempt } = await supabase
          .from('test_attempts')
          .select('series_id')
          .eq('id', attemptId)
          .maybeSingle();
        if (attempt?.series_id) {
          const { data: series } = await supabase
            .from('test_series')
            .select('exam')
            .eq('id', attempt.series_id)
            .maybeSingle();
          examId = series?.exam || null;
        }
      } catch {
        /* soft-fail */
      }

      const topIds = (value?.opportunities || []).slice(0, 3).map((o) => o.conceptId).filter(Boolean);
      let recoveryQueue: RecoveryTaskSummary[] = [];
      let masteryByConcept: Record<string, LearnerConceptSummary | undefined> = {};
      let learningObjectRefs: LearningObjectRefRow[] = [];

      try {
        recoveryQueue = await LearnerIntelligenceService.getRecoveryQueue(20);
      } catch {
        recoveryQueue = [];
      }

      try {
        const mastery = await LearnerIntelligenceService.getMasterySummary({ limit: 40 });
        masteryByConcept = Object.fromEntries(mastery.map((row) => [row.conceptId, row]));
      } catch {
        masteryByConcept = {};
      }

      if (topIds.length) {
        try {
          const { data: refs } = await supabase
            .from('learning_object_refs')
            .select('concept_id, object_type, object_id, label, verified')
            .in('concept_id', topIds)
            .eq('verified', true);
          learningObjectRefs = Array.isArray(refs) ? (refs as LearningObjectRefRow[]) : [];
        } catch {
          learningObjectRefs = [];
        }
      }

      const packs = value?.opportunities?.length
        ? buildPostMockTeachPacks({
            opportunities: value.opportunities,
            recoveryQueue,
            masteryByConcept,
            learningObjectRefs,
            limit: 3,
          })
        : [];

      const bands: Record<string, PyqFrequencyBand> = {};
      if (value?.opportunities?.length && examId) {
        const insights = await PyqInsightsService.getTopicInsights(examId, undefined, 200);
        for (const opp of value.opportunities) {
          const name = String(opp.conceptName || '').toLowerCase();
          const hit = insights.find(
            (r) =>
              name.includes(r.topic.toLowerCase()) ||
              r.topic.toLowerCase().includes(name) ||
              name.includes(r.subject.toLowerCase()),
          );
          bands[opp.conceptId] = hit?.band || 'unknown';
        }
      }
      if (alive) {
        setData(value);
        setExam(examId);
        setPyq(bands);
        setTeachPacks(packs);
        setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [attemptId]);

  const anyMappedTeach = useMemo(
    () => teachPacks.some((pack) => pack.hasMappedTeachMaterial),
    [teachPacks],
  );

  const openRecovery = (taskId: string, conceptId: string) => {
    void LearnerIntelligenceService.recordAction({
      eventId: `post_mock:${attemptId}:${conceptId}:accepted`,
      actionType: 'accepted',
      recommendationKind: 'recovery_quiz',
      objectType: 'RECOVERY_QUIZ',
      objectId: taskId,
      metadata: { surface: 'post_mock', attempt_id: attemptId, concept_id: conceptId },
    });
    router.push(`/recovery/${taskId}`);
  };

  const openPractice = (conceptName: string) => {
    router.push({ pathname: '/quiz-hub', params: { focusTopic: conceptName, exam: exam || '' } });
  };

  const openHref = (href: string) => {
    router.push(href as never);
  };

  const openTeach = (pack: PostMockTeachPack) => {
    if (pack.teach.kind === 'none' || pack.teach.kind === 'explain_miga') return;
    void LearnerIntelligenceService.recordAction({
      eventId: `post_mock:${attemptId}:${pack.conceptId}:teach`,
      actionType: 'accepted',
      recommendationKind: pack.teach.kind === 'textbook' ? 'textbook_review' : 'lesson_start',
      objectType: pack.teach.kind === 'textbook' ? 'TEXTBOOK_CHUNK' : 'LESSON',
      objectId: pack.conceptId,
      metadata: {
        surface: 'post_mock_teach',
        attempt_id: attemptId,
        teach_kind: pack.teach.kind,
        source_label: pack.teach.sourceLabel || null,
      },
    });
    if (pack.teach.href) openHref(pack.teach.href);
  };

  const openPracticeAction = (pack: PostMockTeachPack) => {
    void LearnerIntelligenceService.recordAction({
      eventId: `post_mock:${attemptId}:${pack.conceptId}:practice`,
      actionType: 'accepted',
      recommendationKind:
        pack.practice.kind === 'recovery'
          ? 'START_RECOVERY'
          : pack.practice.kind === 'adaptive_recovery'
            ? 'START_ADAPTIVE_RECOVERY'
            : 'START_PRACTICE',
      objectType: pack.practice.kind === 'recovery' ? 'RECOVERY_QUIZ' : 'adaptive_practice_session',
      objectId: pack.practice.recoveryTaskId || pack.conceptId,
      metadata: { surface: 'post_mock_teach', attempt_id: attemptId, practice_kind: pack.practice.kind },
    });
    openHref(pack.practice.href);
  };

  if (loading) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="small" color="#0F766E" />
        <Text style={styles.loadingText}>Finding evidence-backed opportunities.</Text>
      </View>
    );
  }
  if (!data || !data.opportunities.length) return null;

  return (
    <View style={styles.wrap}>
      <Text style={styles.kicker}>DIAGNOSE - NOT JUST RANK</Text>
      <Text style={styles.title}>What cost you marks - and what to do next</Text>
      <Text style={styles.moat}>
        Leading series stop at AIR + PDF. MindGains turns this attempt into a recovery plan from your evidence.
      </Text>
      {data.marksLostOnRepeatedConcepts > 0 ? (
        <View style={styles.fact}>
          <Ionicons name="repeat" size={16} color="#B45309" />
          <Text style={styles.factText}>
            {data.marksLostOnRepeatedConcepts} marks were lost on concepts with previous error history.
          </Text>
        </View>
      ) : null}
      {data.easyQuestionsMissed != null ? (
        <Text style={styles.gateText}>
          {data.easyQuestionsMissed} easier question{data.easyQuestionsMissed === 1 ? '' : 's'} missed where
          difficulty metadata was sufficiently complete.
        </Text>
      ) : null}

      {/* TEACH packs - Quiz Hub teal language */}
      {teachPacks.length ? (
        <View style={styles.teachSection}>
          <View style={styles.teachHeader}>
            <View style={styles.teachIcon}>
              <Ionicons name="school-outline" size={16} color="#0F766E" />
            </View>
            <View style={styles.teachHeaderCopy}>
              <Text style={styles.teachKicker}>TEACH - THEN RETEST</Text>
              <Text style={styles.teachTitle}>Best next teach for your top weak concepts</Text>
            </View>
          </View>
          <Text style={styles.teachMoat}>
            Honest actions only: mapped textbook/lesson when verified; otherwise practice/recovery (AI only via Debrief below)
            practice - not a fake chapter.
          </Text>
          {!anyMappedTeach ? <Text style={styles.softEmpty}>{TEACH_PACK_EMPTY_COPY}</Text> : null}
          <View style={styles.teachList}>
            {teachPacks.map((pack, index) => (
              <View key={pack.conceptId} style={styles.teachCard}>
                <View style={styles.teachCardTop}>
                  <View style={styles.rankPill}>
                    <Text style={styles.rankPillText}>{index + 1}</Text>
                  </View>
                  <View style={styles.teachCopy}>
                    <Text style={styles.teachName}>{pack.conceptName}</Text>
                    <Text style={styles.teachMeta}>
                      {pack.marksLost} marks lost - {pack.questionCount} question
                      {pack.questionCount === 1 ? '' : 's'}
                    </Text>
                    {pack.teach.sourceLabel ? (
                      <View style={styles.sourceRow}>
                        <Ionicons name="shield-checkmark-outline" size={12} color="#0F766E" />
                        <Text style={styles.sourceText} numberOfLines={1}>
                          {pack.teach.sourceLabel}
                        </Text>
                      </View>
                    ) : (
                      <Text style={styles.unmappedHint}>
                        No verified textbook/lesson mapped yet. Use practice/recovery below.
                      </Text>
                    )}
                  </View>
                </View>
                <View style={styles.teachActions}>
                  {pack.teach.kind === 'textbook' || pack.teach.kind === 'lesson' ? (
                      <TouchableOpacity style={styles.teachPrimary} onPress={() => openTeach(pack)} activeOpacity={0.85}>
                        <Ionicons
                          name={pack.teach.kind === 'textbook' ? 'book-outline' : 'school-outline'}
                          size={14}
                          color="#FFFFFF"
                        />
                        <Text style={styles.teachPrimaryText} numberOfLines={1}>
                          {pack.teach.label}
                        </Text>
                      </TouchableOpacity>
                    ) : (
                      <View style={styles.teachPrimaryDisabled}>
                        <Text style={styles.teachPrimaryDisabledText} numberOfLines={2}>
                          No mapped textbook/lesson - practice below
                        </Text>
                      </View>
                    )}
                  <TouchableOpacity
                    style={styles.teachSecondary}
                    onPress={() => openPracticeAction(pack)}
                    activeOpacity={0.85}
                  >
                    <Text style={styles.teachSecondaryText}>{pack.practice.label}</Text>
                    <Ionicons name="arrow-forward" size={13} color="#0F766E" />
                  </TouchableOpacity>
                </View>
              </View>
            ))}
          </View>
        </View>
      ) : null}

      <View style={styles.list}>
        {data.opportunities.map((item) => (
          <View key={item.conceptId} style={styles.card}>
            <View style={styles.cardTop}>
              <View style={styles.icon}>
                <Ionicons name="locate" size={17} color="#C2410C" />
              </View>
              <View style={styles.copy}>
                <Text style={styles.name}>{item.conceptName}</Text>
                <Text style={styles.reason}>{item.reason}</Text>
                <Text style={styles.pyq}>{PYQ_COPY[pyq[item.conceptId] || 'unknown']}</Text>
              </View>
            </View>
            <View style={styles.actions}>
              {item.recoveryTaskId ? (
                <TouchableOpacity style={styles.primary} onPress={() => openRecovery(item.recoveryTaskId!, item.conceptId)}>
                  <Text style={styles.primaryText}>Fix this</Text>
                  <Ionicons name="arrow-forward" size={14} color="#FFFFFF" />
                </TouchableOpacity>
              ) : (
                <TouchableOpacity style={styles.primary} onPress={() => openPractice(item.conceptName)}>
                  <Text style={styles.primaryText}>Practice</Text>
                  <Ionicons name="arrow-forward" size={14} color="#FFFFFF" />
                </TouchableOpacity>
              )}
              <TouchableOpacity style={styles.secondary} onPress={() => openPractice(item.conceptName)}>
                <Text style={styles.secondaryText}>Retest similar</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.secondary} onPress={() => router.push('/mastery')}>
                <Text style={styles.secondaryText}>Learning map</Text>
              </TouchableOpacity>
            </View>
            {!item.recoveryTaskId ? (
              <Text style={styles.unavailableText}>
                Targeted recovery unlocks when 3+ verified questions are mapped to this concept.
              </Text>
            ) : null}
          </View>
        ))}
      </View>
      <TouchableOpacity
        style={styles.migaDebrief}
        onPress={() =>
          router.push({
            pathname: '/(tabs)/mascot',
            params: {
              view: 'chat',
              migaPromptKey: `post-mock-${attemptId}`,
              migaPrompt: `Debrief my test attempt ${attemptId}. Focus on concepts that cost marks and how to recover.`,
            },
          })
        }
      >
        <View style={styles.migaIcon}>
          <Ionicons name="chatbubbles" size={18} color="#0F766E" />
        </View>
        <View style={styles.migaCopy}>
          <Text style={styles.migaTitle}>Debrief with Miga</Text>
          <Text style={styles.migaText}>Talk through mistakes - still grounded in your attempt evidence.</Text>
        </View>
        <Ionicons name="chevron-forward" size={16} color="#0F766E" />
      </TouchableOpacity>
      {data.timeLeakage?.length ? (
        <View style={styles.time}>
          <Ionicons name="timer-outline" size={16} color="#0369A1" />
          <Text style={styles.timeText}>
            {data.timeLeakage.map((row) => `${row.subject} ~${Math.round(row.percentSlower)}% slower`).join(' - ')}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: 14, padding: 14, borderRadius: 20, backgroundColor: '#FFF7ED', borderWidth: 1, borderColor: '#FED7AA' },
  loading: {
    marginTop: 12,
    padding: 14,
    borderRadius: 16,
    backgroundColor: '#F8FAFC',
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
  },
  loadingText: { fontFamily: 'Inter-Medium', fontSize: 12, color: '#64748B' },
  kicker: { fontFamily: 'Poppins-Bold', fontSize: 10, color: '#C2410C', letterSpacing: 0.6 },
  title: { marginTop: 4, fontFamily: 'Poppins-Bold', fontSize: 17, color: '#0F172A' },
  moat: { marginTop: 6, fontFamily: 'Inter-Medium', fontSize: 11, lineHeight: 16, color: '#9A3412' },
  fact: {
    marginTop: 10,
    padding: 10,
    borderRadius: 12,
    backgroundColor: '#FFEDD5',
    flexDirection: 'row',
    gap: 8,
    alignItems: 'flex-start',
  },
  factText: { flex: 1, fontFamily: 'Inter-Medium', fontSize: 11, lineHeight: 16, color: '#9A3412' },
  gateText: { marginTop: 8, fontFamily: 'Inter-Medium', fontSize: 10.5, color: '#78716C' },

  teachSection: {
    marginTop: 14,
    padding: 12,
    borderRadius: 18,
    backgroundColor: '#F0FDFA',
    borderWidth: 1,
    borderColor: '#BCEBE6',
    borderBottomWidth: 3,
    borderBottomColor: '#5EEAD4',
  },
  teachHeader: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  teachIcon: {
    width: 34,
    height: 34,
    borderRadius: 12,
    backgroundColor: '#CCFBF1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  teachHeaderCopy: { flex: 1 },
  teachKicker: { fontFamily: 'Poppins-Bold', fontSize: 9, letterSpacing: 0.8, color: '#0F766E' },
  teachTitle: { marginTop: 2, fontFamily: 'Poppins-Bold', fontSize: 14, color: '#0F172A' },
  teachMoat: { marginTop: 8, fontFamily: 'Inter-Medium', fontSize: 10.5, lineHeight: 15, color: '#64748B' },
  softEmpty: {
    marginTop: 8,
    padding: 10,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DCE5EE',
    fontFamily: 'Inter-Medium',
    fontSize: 10.5,
    lineHeight: 15,
    color: '#64748B',
  },
  teachList: { marginTop: 10, gap: 9 },
  teachCard: {
    padding: 12,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DCE5EE',
  },
  teachCardTop: { flexDirection: 'row', gap: 10 },
  rankPill: {
    width: 26,
    height: 26,
    borderRadius: 9,
    backgroundColor: '#CCFBF1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rankPillText: { fontFamily: 'Poppins-Bold', fontSize: 11, color: '#0F766E' },
  teachCopy: { flex: 1 },
  teachName: { fontFamily: 'Poppins-Bold', fontSize: 13, color: '#0F172A' },
  teachMeta: { marginTop: 2, fontFamily: 'Inter-SemiBold', fontSize: 10, color: '#64748B' },
  sourceRow: { marginTop: 6, flexDirection: 'row', gap: 5, alignItems: 'center' },
  sourceText: { flex: 1, fontFamily: 'Inter-SemiBold', fontSize: 9.5, color: '#0F766E' },
  unmappedHint: { marginTop: 6, fontFamily: 'Inter-Medium', fontSize: 9.5, lineHeight: 14, color: '#94A3B8' },
  teachActions: { flexDirection: 'row', gap: 8, marginTop: 11, flexWrap: 'wrap' },
  teachPrimary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 38,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: '#0F766E',
  },
  teachPrimaryDisabled: {
    flex: 1,
    minHeight: 40,
    borderRadius: 12,
    paddingHorizontal: 12,
    justifyContent: 'center',
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  teachPrimaryDisabledText: {
    fontFamily: 'Inter-Medium',
    fontSize: 11,
    color: '#64748B',
  },
  teachPrimaryText: { fontFamily: 'Poppins-Bold', fontSize: 11, color: '#FFFFFF' },
  teachSecondary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 38,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: '#F0FDFA',
    borderWidth: 1,
    borderColor: '#99F6E4',
  },
  teachSecondaryText: { fontFamily: 'Poppins-SemiBold', fontSize: 10.5, color: '#0F766E' },

  list: { marginTop: 12, gap: 10 },
  card: { padding: 12, borderRadius: 16, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#FDBA74' },
  cardTop: { flexDirection: 'row', gap: 10 },
  icon: { width: 34, height: 34, borderRadius: 11, backgroundColor: '#FFEDD5', alignItems: 'center', justifyContent: 'center' },
  copy: { flex: 1 },
  name: { fontFamily: 'Poppins-Bold', fontSize: 13.5, color: '#0F172A' },
  reason: { marginTop: 3, fontFamily: 'Inter-Medium', fontSize: 11, lineHeight: 16, color: '#64748B' },
  pyq: { marginTop: 6, fontFamily: 'Inter-SemiBold', fontSize: 10, color: '#0F766E' },
  actions: { flexDirection: 'row', gap: 8, marginTop: 12, flexWrap: 'wrap' },
  primary: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    minWidth: 104,
    height: 38,
    paddingHorizontal: 13,
    borderRadius: 12,
    backgroundColor: '#0F766E',
  },
  primaryText: { fontFamily: 'Poppins-Bold', fontSize: 11, color: '#FFFFFF' },
  secondary: {
    height: 38,
    paddingHorizontal: 13,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F1F5F9',
  },
  secondaryText: { fontFamily: 'Poppins-SemiBold', fontSize: 10.5, color: '#475569' },
  unavailableText: { marginTop: 8, fontFamily: 'Inter-Medium', fontSize: 9.5, lineHeight: 14, color: '#94A3B8' },
  migaDebrief: {
    marginTop: 11,
    minHeight: 62,
    padding: 11,
    borderRadius: 17,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    backgroundColor: '#F0FDFA',
    borderWidth: 1,
    borderColor: '#99F6E4',
  },
  migaIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#CCFBF1',
  },
  migaCopy: { flex: 1 },
  migaTitle: { fontFamily: 'Poppins-Bold', fontSize: 11.5, color: '#0F172A' },
  migaText: { marginTop: 1, fontFamily: 'Inter-Medium', fontSize: 9.5, lineHeight: 14, color: '#64748B' },
  time: { marginTop: 9, padding: 11, borderRadius: 13, flexDirection: 'row', gap: 8, backgroundColor: '#F0F9FF' },
  timeText: { flex: 1, fontFamily: 'Inter-Medium', fontSize: 10.5, lineHeight: 16, color: '#075985' },
});
