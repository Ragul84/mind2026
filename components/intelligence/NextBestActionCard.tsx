import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Text, TouchableOpacity, View, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import PressableScale from '@/components/ui/PressableScale';
import { ProgressiveLearnerContextService } from '@/utils/progressiveLearnerContextService';
import { LearnerIntelligenceService } from '@/utils/learnerIntelligenceService';
import type { ProgressiveLearnerContext, ValidatedLearnerAction } from '@/utils/learnerEvidenceResolver';

/** Home / Quiz Hub "what to fix next" — progressive context only (not getNextActions). */
export function NextBestActionCard({ surface = 'home' }: { surface?: 'home' | 'quiz_hub' }) {
  const router = useRouter();
  const [context, setContext] = useState<ProgressiveLearnerContext | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [showWhy, setShowWhy] = useState(false);

  useEffect(() => {
    let alive = true;
    void ProgressiveLearnerContextService.get(surface, { limit: 5, preferCache: true }).then((value) => {
      if (!alive) return;
      setContext(value);
      if (value.primaryAction) {
        void LearnerIntelligenceService.recordAction({
          eventId: `phase4:${surface}:${value.primaryAction.id}:${value.generatedAt.slice(0, 10)}:shown`,
          actionType: 'recommended',
          recommendationKind: value.primaryAction.type,
          objectId: value.primaryAction.id,
          metadata: { surface, evidence_tier: value.primaryAction.evidenceTier },
        });
      }
    });
    return () => { alive = false; };
  }, [surface]);

  const act = (action: ValidatedLearnerAction) => {
    void LearnerIntelligenceService.recordAction({
      eventId: `phase4:${surface}:${action.id}:${Date.now()}:accepted`,
      actionType: 'accepted',
      recommendationKind: action.type,
      objectId: action.id,
      metadata: { surface, evidence_tier: action.evidenceTier },
    });
    router.push(action.route as any);
  };

  const action = context?.primaryAction;
  if (dismissed) return null;

  if (!context) {
    return (
      <View style={styles.skeletonContainer}>
        <ActivityIndicator color="#0F766E" size="small" />
        <Text style={styles.skeletonText}>Loading recommendation…</Text>
      </View>
    );
  }

  if (!action) {
    return (
      <View style={styles.coldStartCard}>
        <View style={styles.eyebrowRow}>
          <Ionicons name="sparkles" size={12} color="#5EEAD4" />
          <Text style={styles.eyebrowText}>MIGA</Text>
        </View>
        <Text style={styles.coldStartText}>
          {context.pedagogy?.rationale || 'Still learning how you study — keep going and recommendations will show up here.'}
        </Text>
      </View>
    );
  }
  const completedToday = context.today.questionsAttempted + context.today.lessonsCompleted + context.today.recoveriesCompleted;

  return (
    <PressableScale
      style={styles.cardWrap}
      onPress={() => act(action)}
      accessibilityLabel={`Recommendation: ${action.title}. Tap to start.`}
    >
      <LinearGradient
        colors={['#073C3A', '#0F766E']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.card}
      >
        {/* Left Side: Eyebrow + Action Title */}
        <View style={styles.infoCol}>
          <View style={styles.eyebrowRow}>
            <Ionicons name="sparkles" size={12} color="#5EEAD4" />
            <Text style={styles.eyebrowText}>MIGA RECOMMENDS</Text>
          </View>
          <Text style={styles.title} numberOfLines={1}>
            {action.title}
          </Text>
          <TouchableOpacity onPress={(event) => { event.stopPropagation(); setShowWhy((value) => !value); }} accessibilityLabel="Explain this recommendation">
            <Text style={styles.whyLabel}>{showWhy ? action.reason : 'Why this?'}</Text>
          </TouchableOpacity>
          {completedToday > 0 ? <Text style={styles.todayLabel}>{context.today.questionsAttempted} questions / {context.today.lessonsCompleted} lessons / {context.today.recoveriesCompleted} recoveries today</Text> : null}
        </View>

        {/* Right Side: Close Button & Icon-Only Arrow Button */}
        <View style={styles.actionCol}>
          <TouchableOpacity
            onPress={(e) => {
              e.stopPropagation();
              setDismissed(true);
              void LearnerIntelligenceService.recordAction({
                eventId: `phase4:${surface}:${action.id}:${new Date().toISOString().slice(0, 10)}:dismissed`,
                actionType: 'dismissed', recommendationKind: action.type, objectId: action.id,
                metadata: { surface, evidence_tier: action.evidenceTier },
              });
            }}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            style={styles.dismissBtn}
            accessibilityLabel="Dismiss recommendation"
          >
            <Ionicons name="close" size={16} color="#99F6E4" />
          </TouchableOpacity>

          <LinearGradient
            colors={['#CCFBF1', '#99F6E4']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.iconBtn}
          >
            <Ionicons name="arrow-forward" size={16} color="#042F2E" />
          </LinearGradient>
        </View>
      </LinearGradient>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  cardWrap: {
    marginTop: 14,
    borderRadius: 18,
  },
  card: {
    borderRadius: 18,
    paddingVertical: 13,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1.5,
    borderColor: 'rgba(45, 212, 191, 0.3)',
    elevation: 0,
    shadowOpacity: 0,
  },
  infoCol: {
    flex: 1,
    marginRight: 12,
  },
  eyebrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  eyebrowText: {
    fontFamily: 'Poppins-Bold',
    fontSize: 9.5,
    letterSpacing: 1.1,
    color: '#5EEAD4',
  },
  title: {
    marginTop: 4,
    fontFamily: 'Poppins-Bold',
    fontSize: 14.5,
    color: '#FFFFFF',
  },
  whyLabel: { marginTop: 2, fontFamily: 'Inter-Medium', fontSize: 9.5, lineHeight: 14, color: '#CCFBF1' },
  todayLabel: { marginTop: 3, fontFamily: 'Inter-Medium', fontSize: 8.5, color: '#99F6E4' },
  actionCol: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  dismissBtn: {
    padding: 2,
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  skeletonContainer: {
    marginTop: 14,
    height: 60,
    borderRadius: 18,
    backgroundColor: '#F1F5F9',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 16,
  },
  skeletonText: {
    fontFamily: 'Inter-Medium',
    fontSize: 11,
    color: '#64748B',
  },
  coldStartCard: {
    marginTop: 14,
    borderRadius: 18,
    paddingVertical: 13,
    paddingHorizontal: 16,
    backgroundColor: '#0F2E2C',
    borderWidth: 1.5,
    borderColor: 'rgba(45, 212, 191, 0.18)',
  },
  coldStartText: {
    marginTop: 5,
    fontFamily: 'Inter-Medium',
    fontSize: 12,
    lineHeight: 17,
    color: '#99F6E4',
  },
});

export default NextBestActionCard;
