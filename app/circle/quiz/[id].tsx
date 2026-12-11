import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import QuestionRenderer from "@/components/quiz/QuestionRenderer";
import { QuizEvaluation, QuizQuestionEnvelope, QuizQuestionResponse } from "@/utils/quizQuestionTypes";
import { CircleService, type CircleQuizResult } from "@/utils/circleService";
import { showBrandAlert } from "@/components/ui/BrandAlert";
import { V2026 } from "@/theme/v2026-tokens";

// Reused for both roles this one screen can be opened for: a teacher lands
// here to see the results leaderboard (mode=results); a student lands here
// to actually take a live quiz (mode=take), one question at a time, using
// the same QuestionRenderer every other quiz surface in the app uses.
export default function CircleQuizScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ id: string; mode?: string; title?: string; topicLabel?: string; questionCount?: string }>();
  const isResults = params.mode === "results";

  // ── Results (teacher) ─────────────────────────────────────────────────
  const [results, setResults] = useState<CircleQuizResult[] | null>(null);
  const [resultsBusy, setResultsBusy] = useState(true);
  const loadResults = useCallback(async () => {
    if (!params.id) return;
    setResultsBusy(true);
    try {
      setResults(await CircleService.quizResults(params.id));
    } catch (e: any) {
      showBrandAlert({ title: "Could not load results", message: e?.message || "Please try again.", icon: "alert-circle-outline" });
    } finally {
      setResultsBusy(false);
    }
  }, [params.id]);
  useEffect(() => {
    if (isResults) void loadResults();
  }, [isResults, loadResults]);

  // ── Taking the quiz (student) ─────────────────────────────────────────
  const [questions, setQuestions] = useState<QuizQuestionEnvelope[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [index, setIndex] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [finalScore, setFinalScore] = useState<number | null>(null);

  useEffect(() => {
    if (isResults || !params.id) return;
    (async () => {
      try {
        const qs = (await CircleService.quizQuestions(params.id)) as QuizQuestionEnvelope[];
        if (!qs.length) {
          setLoadError("This quiz has no questions to show.");
          return;
        }
        setQuestions(qs);
      } catch (e: any) {
        setLoadError(e?.message || "This quiz isn't ready yet.");
      }
    })();
  }, [isResults, params.id]);

  const current = questions?.[index] ?? null;
  const total = questions?.length ?? Number(params.questionCount || 0);

  const handleAnswer = async (evaluation: QuizEvaluation, _response: QuizQuestionResponse) => {
    const nextCorrect = correctCount + (evaluation.isCorrect ? 1 : 0);
    setCorrectCount(nextCorrect);
    const isLast = questions ? index === questions.length - 1 : false;
    if (!isLast) {
      setTimeout(() => setIndex((i) => i + 1), 550);
      return;
    }
    setSubmitting(true);
    const score = Math.round((nextCorrect / (questions?.length || 1)) * 100);
    try {
      await CircleService.submitQuizAttempt(params.id, nextCorrect, questions?.length || 1, score);
      setFinalScore(score);
    } catch (e: any) {
      showBrandAlert({ title: "Could not submit your score", message: e?.message || "Please try again.", icon: "alert-circle-outline" });
    } finally {
      setSubmitting(false);
    }
  };

  const ranked = useMemo(() => results ? [...results].sort((a, b) => b.score - a.score) : [], [results]);
  const top = ranked.slice(0, 3);
  const bottom = ranked.length > 3 ? [...ranked].slice(-3).reverse() : [];

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <StatusBar barStyle="dark-content" backgroundColor={V2026.colors.background} />
      <View style={styles.header}>
        <TouchableOpacity style={styles.back} onPress={() => router.back()}>
          <Ionicons name="chevron-back" size={22} color={V2026.colors.text} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.eyebrow}>{params.topicLabel || "CLASS QUIZ"}</Text>
          <Text style={styles.title} numberOfLines={1}>{params.title || "Quiz"}</Text>
        </View>
      </View>

      {isResults ? (
        resultsBusy ? (
          <View style={styles.center}><ActivityIndicator color={V2026.colors.primaryDeep} /></View>
        ) : !ranked.length ? (
          <View style={styles.center}>
            <Ionicons name="bar-chart-outline" size={32} color={V2026.colors.textFaint} />
            <Text style={styles.emptyText}>No one has taken this quiz yet.</Text>
          </View>
        ) : (
          <View style={styles.body}>
            <Text style={styles.sectionLabel}>TOP PERFORMERS</Text>
            <View style={styles.card}>
              {top.map((r, i) => (
                <ResultRow key={r.learner_user_id} rank={i + 1} r={r} isLast={i === top.length - 1} good />
              ))}
            </View>
            {bottom.length > 0 && (
              <>
                <Text style={[styles.sectionLabel, { marginTop: 22 }]}>NEEDS ATTENTION</Text>
                <View style={styles.card}>
                  {bottom.map((r, i) => (
                    <ResultRow key={r.learner_user_id} rank={ranked.length - bottom.length + i + 1} r={r} isLast={i === bottom.length - 1} good={false} />
                  ))}
                </View>
              </>
            )}
          </View>
        )
      ) : loadError ? (
        <View style={styles.center}>
          <Ionicons name="alert-circle-outline" size={32} color={V2026.colors.textFaint} />
          <Text style={styles.emptyText}>{loadError}</Text>
        </View>
      ) : finalScore != null ? (
        <View style={styles.center}>
          <View style={styles.scoreRing}>
            <Text style={styles.scoreRingText}>{finalScore}%</Text>
          </View>
          <Text style={styles.scoreSub}>{correctCount}/{questions?.length} correct</Text>
          <TouchableOpacity style={styles.doneBtn} onPress={() => router.back()}>
            <Text style={styles.doneBtnText}>Done</Text>
          </TouchableOpacity>
        </View>
      ) : !current ? (
        <View style={styles.center}><ActivityIndicator color={V2026.colors.primaryDeep} /></View>
      ) : (
        <View style={styles.body}>
          <View style={styles.progressRow}>
            <Text style={styles.progressText}>Question {index + 1} of {total}</Text>
          </View>
          <QuestionRenderer question={current} disabled={submitting} onSubmit={handleAnswer} />
        </View>
      )}
    </View>
  );
}

function ResultRow({ rank, r, isLast, good }: { rank: number; r: CircleQuizResult; isLast: boolean; good: boolean }) {
  return (
    <View style={[styles.resultRow, isLast && styles.last]}>
      <View style={[styles.rankBadge, good ? styles.rankBadgeGood : styles.rankBadgeWarn]}>
        <Text style={[styles.rankBadgeText, good ? styles.rankBadgeTextGood : styles.rankBadgeTextWarn]}>{rank}</Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.memberName}>{r.full_name}</Text>
        <Text style={styles.muted}>{r.correct_count}/{r.total_count} correct</Text>
      </View>
      <Text style={styles.scoreText}>{Math.round(r.score)}%</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: V2026.colors.background },
  header: {
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  back: {
    width: 38,
    height: 38,
    borderRadius: V2026.radius.sm,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: V2026.colors.surface,
    ...V2026.shadows.milky,
  },
  eyebrow: {
    fontFamily: "Poppins-Bold",
    fontSize: 9.5,
    letterSpacing: 1.2,
    color: V2026.colors.primaryDeep,
  },
  title: {
    fontFamily: "Poppins-Bold",
    fontSize: 17,
    color: V2026.colors.text,
    marginTop: 1,
  },
  body: { flex: 1, paddingHorizontal: 18 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 10, paddingHorizontal: 30 },
  emptyText: { fontFamily: "Inter-Regular", fontSize: 13, color: V2026.colors.textMuted, textAlign: "center", lineHeight: 19 },
  sectionLabel: {
    fontFamily: "Poppins-Bold",
    fontSize: 10.5,
    letterSpacing: 1.3,
    color: V2026.colors.textMuted,
    marginLeft: 4,
    marginBottom: 10,
  },
  card: {
    backgroundColor: V2026.colors.surface,
    borderRadius: V2026.radius.lg,
    overflow: "hidden",
    ...V2026.shadows.milky,
  },
  last: { borderBottomWidth: 0 },
  resultRow: {
    padding: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: V2026.colors.border,
  },
  rankBadge: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center" },
  rankBadgeGood: { backgroundColor: "rgba(0,212,199,0.14)" },
  rankBadgeWarn: { backgroundColor: "#FEF3C7" },
  rankBadgeText: { fontFamily: "Poppins-Bold", fontSize: 12.5 },
  rankBadgeTextGood: { color: V2026.colors.primaryDeep },
  rankBadgeTextWarn: { color: "#B45309" },
  memberName: { fontFamily: "Poppins-SemiBold", fontSize: 13, color: V2026.colors.text },
  muted: { fontFamily: "Inter-Regular", fontSize: 10.5, color: V2026.colors.textMuted, marginTop: 2 },
  scoreText: { fontFamily: "Poppins-Bold", fontSize: 15, color: V2026.colors.text, fontVariant: ["tabular-nums"] },
  progressRow: { paddingVertical: 12 },
  progressText: { fontFamily: "Poppins-SemiBold", fontSize: 12, color: V2026.colors.textMuted },
  scoreRing: {
    width: 120,
    height: 120,
    borderRadius: 60,
    borderWidth: 6,
    borderColor: V2026.colors.primary,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 6,
  },
  scoreRingText: { fontFamily: "Poppins-Bold", fontSize: 28, color: V2026.colors.text },
  scoreSub: { fontFamily: "Inter-Medium", fontSize: 13, color: V2026.colors.textMuted },
  doneBtn: {
    marginTop: 20,
    height: 49,
    paddingHorizontal: 34,
    borderRadius: V2026.radius.full,
    backgroundColor: V2026.colors.primary,
    alignItems: "center",
    justifyContent: "center",
    ...V2026.shadows.primary,
  },
  doneBtnText: { fontFamily: "Poppins-SemiBold", fontSize: 14, color: V2026.colors.surface },
});
