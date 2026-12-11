import React, { useCallback, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { showBrandAlert } from '@/components/ui/BrandAlert';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuthContext } from '@/components/AuthProvider';
import {
  QuizMistakeEntry,
  QuizMistakeNotebook,
  resolveMistakeMasteryLinks,
  type MistakeMasteryLink,
} from '@/utils/quizMistakeNotebook';
import { LearnerIntelligenceService } from '@/utils/learnerIntelligenceService';
import type { RecoveryTaskSummary } from '@/utils/learnerIntelligenceTypes';

const optionLetter = (idx: number) => (idx >= 0 ? String.fromCharCode(65 + idx) : '-');

export default function MistakeNotebookScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user } = useAuthContext();
  const [loading, setLoading] = useState(true);
  const [mistakes, setMistakes] = useState<QuizMistakeEntry[]>([]);
  const [links, setLinks] = useState<Map<string, MistakeMasteryLink>>(new Map());
  const [recoveryPreview, setRecoveryPreview] = useState<RecoveryTaskSummary[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const notebook = await QuizMistakeNotebook.getNotebook(user?.id);
      setMistakes(notebook);
      const [resolved, queue] = await Promise.all([
        resolveMistakeMasteryLinks(notebook.map((m) => m.id)),
        LearnerIntelligenceService.getRecoveryQueue(5).catch(() => [] as RecoveryTaskSummary[]),
      ]);
      setLinks(resolved);
      setRecoveryPreview(queue.filter((t) => t.status !== 'completed' && t.status !== 'dismissed').slice(0, 3));
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const clearNotebook = () => {
    showBrandAlert({
      title: 'Clear notebook?',
      message: 'This removes saved wrong-answer practice from this device. Mastery / recovery on the server is unchanged.',
      icon: 'trash-outline',
      buttons: [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear',
          style: 'destructive',
          onPress: async () => {
            await QuizMistakeNotebook.clearNotebook(user?.id);
            setMistakes([]);
            setLinks(new Map());
          },
        },
      ],
    });
  };

  return (
    <View style={styles.root}>
      <LinearGradient colors={['#FFFFFF', '#F8FAFC', '#EEF2FF']} style={StyleSheet.absoluteFillObject} />
      <View style={[styles.header, { paddingTop: insets.top + 10 }]}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()} activeOpacity={0.85}>
          <Ionicons name="chevron-back" size={22} color="#0F172A" />
        </TouchableOpacity>
        <View style={styles.headerCopy}>
          <Text style={styles.kicker}>DEVICE NOTEBOOK</Text>
          <Text style={styles.title}>Mistake Notebook</Text>
        </View>
        {mistakes.length > 0 && (
          <TouchableOpacity style={styles.clearBtn} onPress={clearNotebook} activeOpacity={0.85}>
            <Ionicons name="trash-outline" size={17} color="#FB7185" />
          </TouchableOpacity>
        )}
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color="#00D4C7" />
          <Text style={styles.loadingText}>Loading your weak questions...</Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <View style={styles.summaryCard}>
            <View>
              <Text style={styles.summaryValue}>{mistakes.length}</Text>
              <Text style={styles.summaryLabel}>Device-saved mistakes</Text>
            </View>
            <TouchableOpacity style={styles.summaryIcon} onPress={() => router.push('/mastery' as any)} activeOpacity={0.85}>
              <Ionicons name="school" size={24} color="#00D4C7" />
            </TouchableOpacity>
          </View>

          {recoveryPreview.length > 0 && (
            <View style={styles.brainCard}>
              <Text style={styles.brainKicker}>MASTERY FIX QUEUE</Text>
              <Text style={styles.brainTitle}>What to fix next (server truth)</Text>
              {recoveryPreview.map((task) => (
                <TouchableOpacity
                  key={task.id}
                  style={styles.brainRow}
                  activeOpacity={0.85}
                  onPress={() => router.push(`/recovery/${task.id}` as any)}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={styles.brainName}>{task.concept?.name || 'Concept'}</Text>
                    <Text style={styles.brainMeta} numberOfLines={1}>
                      {task.status === 'retest_due' ? 'Retention due' : task.reason || 'Recovery queued'}
                    </Text>
                  </View>
                  <Text style={styles.brainCta}>{task.status === 'retest_due' ? 'Check' : 'Fix'}</Text>
                </TouchableOpacity>
              ))}
            </View>
          )}

          {mistakes.length === 0 ? (
            <View style={styles.emptyCard}>
              <Ionicons name="checkmark-circle" size={44} color="#10B981" />
              <Text style={styles.emptyTitle}>No saved mistakes yet</Text>
              <Text style={styles.emptyText}>Finish Quick Sprint or topic quizzes. Wrong answers will collect here automatically.</Text>
            </View>
          ) : (
            mistakes.map((item, index) => {
              const selectedText = item.selected_index >= 0 ? item.options[item.selected_index] : 'Timed out';
              const correctText = item.options[item.correct_index] || '';
              const qid = String(item.id || '').trim();
              const link = qid ? links.get(qid) : undefined;
              const deviceOnly = !link || link.deviceOnly;
              return (
                <View key={`${item.id || item.question}-${index}`} style={styles.card}>
                  <View style={styles.cardTop}>
                    <Text style={styles.sourceText}>{item.sourceTitle || 'Quiz mistake'}</Text>
                    <Text style={styles.attempts}>{item.attempts || 1}x missed</Text>
                  </View>
                  {deviceOnly ? (
                    <View style={styles.badgeDevice}>
                      <Text style={styles.badgeDeviceText}>device-only · not in mastery yet</Text>
                    </View>
                  ) : (
                    <View style={styles.badgeMastery}>
                      <Text style={styles.badgeMasteryText}>
                        {link?.conceptName ? `Mapped · ${link.conceptName}` : 'In mastery'}
                      </Text>
                    </View>
                  )}
                  <Text style={styles.question}>{item.question}</Text>
                  <View style={styles.answerRow}>
                    <Text style={styles.wrongText}>You: {optionLetter(item.selected_index)}. {selectedText}</Text>
                    <Text style={styles.correctText}>Correct: {optionLetter(item.correct_index)}. {correctText}</Text>
                  </View>
                  <View style={styles.explainBox}>
                    <Text style={styles.explainText}>
                      {item.explanation || `Revise why option ${optionLetter(item.correct_index)} is correct.`}
                    </Text>
                  </View>
                  {!deviceOnly && link?.route ? (
                    <TouchableOpacity
                      style={styles.fixBtn}
                      activeOpacity={0.85}
                      onPress={() => router.push(link.route as any)}
                    >
                      <Text style={styles.fixBtnText}>
                        {link.recoveryTaskId ? 'Open recovery' : 'Open mastery fix'}
                      </Text>
                      <Ionicons name="arrow-forward" size={14} color="#0F766E" />
                    </TouchableOpacity>
                  ) : null}
                </View>
              );
            })
          )}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F8FAFC' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  loadingText: { marginTop: 12, fontFamily: 'Inter-Medium', color: '#64748B' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 18, paddingBottom: 14 },
  backBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  clearBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#FFF1F2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCopy: { flex: 1 },
  kicker: { fontSize: 10, fontFamily: 'Poppins-Bold', color: '#00AFA3', letterSpacing: 1.1 },
  title: { fontSize: 22, fontFamily: 'Poppins-Bold', color: '#0F172A' },
  content: { padding: 18, paddingBottom: 42, gap: 14 },
  summaryCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 18,
    borderRadius: 24,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  summaryValue: { fontSize: 30, fontFamily: 'Poppins-Bold', color: '#0F172A' },
  summaryLabel: { fontSize: 13, fontFamily: 'Inter-SemiBold', color: '#64748B' },
  summaryIcon: {
    width: 52,
    height: 52,
    borderRadius: 18,
    backgroundColor: '#E0FDFB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  brainCard: {
    padding: 16,
    borderRadius: 20,
    backgroundColor: '#F0FDFC',
    borderWidth: 1.5,
    borderColor: '#99F6E4',
    gap: 8,
  },
  brainKicker: { fontSize: 10, fontFamily: 'Poppins-Bold', color: '#0F766E', letterSpacing: 1 },
  brainTitle: { fontSize: 15, fontFamily: 'Poppins-Bold', color: '#0B2540', marginBottom: 4 },
  brainRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 11,
    borderWidth: 1,
    borderColor: '#CCFBF1',
  },
  brainName: { fontSize: 13, fontFamily: 'Poppins-SemiBold', color: '#0F172A' },
  brainMeta: { fontSize: 11, fontFamily: 'Inter-Medium', color: '#64748B', marginTop: 1 },
  brainCta: { fontSize: 12, fontFamily: 'Poppins-Bold', color: '#0F766E' },
  emptyCard: {
    alignItems: 'center',
    padding: 24,
    borderRadius: 24,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  emptyTitle: { marginTop: 10, fontSize: 18, fontFamily: 'Poppins-Bold', color: '#0F172A' },
  emptyText: { marginTop: 4, fontSize: 13, lineHeight: 19, fontFamily: 'Inter-Medium', color: '#64748B', textAlign: 'center' },
  card: {
    padding: 15,
    borderRadius: 22,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.22)',
  },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 8 },
  sourceText: { flex: 1, fontSize: 11, fontFamily: 'Poppins-Bold', color: '#00AFA3', textTransform: 'uppercase' },
  attempts: { fontSize: 11, fontFamily: 'Inter-Bold', color: '#FB7185' },
  badgeDevice: {
    alignSelf: 'flex-start',
    backgroundColor: '#F1F5F9',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    marginBottom: 8,
  },
  badgeDeviceText: { fontSize: 10, fontFamily: 'Poppins-Bold', color: '#64748B' },
  badgeMastery: {
    alignSelf: 'flex-start',
    backgroundColor: '#ECFDF5',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    marginBottom: 8,
  },
  badgeMasteryText: { fontSize: 10, fontFamily: 'Poppins-Bold', color: '#047857' },
  question: { fontSize: 15, lineHeight: 22, fontFamily: 'Poppins-Bold', color: '#0F172A' },
  answerRow: { gap: 5, marginTop: 12 },
  wrongText: { fontSize: 12, lineHeight: 18, fontFamily: 'Inter-SemiBold', color: '#BE123C' },
  correctText: { fontSize: 12, lineHeight: 18, fontFamily: 'Inter-SemiBold', color: '#047857' },
  explainBox: { marginTop: 12, padding: 12, borderRadius: 15, backgroundColor: '#F8FAFC' },
  explainText: { fontSize: 12, lineHeight: 19, fontFamily: 'Inter-Medium', color: '#475569' },
  fixBtn: {
    marginTop: 12,
    height: 40,
    borderRadius: 12,
    backgroundColor: '#F0FDFC',
    borderWidth: 1,
    borderColor: '#CCFBF1',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  fixBtnText: { fontSize: 13, fontFamily: 'Poppins-Bold', color: '#0F766E' },
});
