// Explain-every-wrong-answer (Phase 2). A self-contained inline card that turns
// a question + its correct answer into a grounded, cited micro-lesson streamed
// from MIGA (miga_stream, study mode). Drops into any reader — no chat-UI changes.
//
// Cached per question (pyq_questions.ai_explanation): the same static PYQ always
// produces the same explanation, so only the first tap across the whole app ever
// calls MIGA — every tap after that (this student or any other) reads the saved
// text instantly, for free. Only the cache-miss path is usage-gated.
import React, { useRef, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native';
import { MotiView } from 'moti';
import { Ionicons } from '@expo/vector-icons';
import { mascotApi } from '@/services/mascotApi';
import { useAuthContext } from '@/components/AuthProvider';
import { supabase } from '@/utils/supabaseService';
import { AIUsageService } from '@/services/aiUsageService';
import { HapticService } from '@/utils/hapticService';
import { LearnerIntelligenceService } from '@/utils/learnerIntelligenceService';
import { ProgressiveLearnerContextService } from '@/utils/progressiveLearnerContextService';
import {
  formatMigaLearnerContextRpcForPrompt,
  formatProgressiveClaimsForMigaPrompt,
  mergeMigaLearnerPromptFragments,
} from '@/utils/migaLearnerContextPrompt';

type Props = {
  /** pyq_questions.id — the cache key. Omit only for non-PYQ callers (no caching then). */
  questionId?: string;
  question: string;
  options: string[];
  correctText: string;
  userPickText?: string;
  /** Optional exam/subject context to sharpen retrieval. */
  context?: string;
  conceptId?: string;
  conceptName?: string;
  verifiedExplanation?: string;
  verifiedSourceLabel?: string;
};

// Strip fenced/JSON blocks and heavy markdown so plain <Text> reads cleanly.
function clean(s: string): string {
  return s
    .replace(/```[\s\S]*?```/g, '')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export default function ExplainWithMiga({ questionId, question, options, correctText, userPickText, context, conceptId, conceptName, verifiedExplanation, verifiedSourceLabel }: Props) {
  const { user } = useAuthContext();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [text, setText] = useState('');
  const [error, setError] = useState(false);
  const [limitMsg, setLimitMsg] = useState<string | null>(null);
  const startedRef = useRef(false);

  const generate = async () => {
    // Prefer Phase-4 progressive claims (same brain as Home NBA). Concept-scoped
    // get_miga_learner_context is additive weak/due evidence only — never raw MASTERED JSON.
    const [progressive, rpcContext] = user?.id
      ? await Promise.all([
          ProgressiveLearnerContextService.get('miga_chat', { limit: 5, preferCache: true }).catch(() => null),
          conceptId
            ? LearnerIntelligenceService.getMigaLearnerContext(conceptId)
            : Promise.resolve(null),
        ])
      : [null, null];
    const safeLearnerContext = mergeMigaLearnerPromptFragments(
      formatProgressiveClaimsForMigaPrompt(progressive),
      formatMigaLearnerContextRpcForPrompt(rpcContext),
      3500,
    );
    const prompt =
      `Explain the correct answer to this multiple-choice question as a short, clear micro-lesson. ` +
      `Say why the correct option is right, and briefly why a tempting wrong option is wrong. Keep it to 3-5 sentences.` +
      ` Do not invent learner history, weaknesses, citations, textbook grounding, or MASTERED / mastery claims.` +
      (context ? `\nContext: ${context}` : '') +
      (conceptName ? `\nCanonical concept: ${conceptName}` : '') +
      (verifiedExplanation ? `\nVerified explanation: ${verifiedExplanation}` : '') +
      (verifiedSourceLabel ? `\nVerified textbook source: ${verifiedSourceLabel}` : '') +
      (safeLearnerContext ? `\n${safeLearnerContext}` : '') +
      `\n\nQuestion: ${question}\nOptions:\n` +
      options.map((o, i) => `${String.fromCharCode(65 + i)}. ${o}`).join('\n') +
      `\nCorrect answer: ${correctText}` +
      (userPickText ? `\nStudent chose: ${userPickText}` : '');

    let acc = '';
    mascotApi.streamChat(
      user?.id || 'anon',
      [{ role: 'user', content: prompt }],
      'study',
      (tok) => { acc += tok; setText(clean(acc)); if (loading) setLoading(false); },
      (full) => {
        const finalText = clean(full || acc);
        setText(finalText);
        setLoading(false);
        // Cache for every future request of this same question — fire-and-forget.
        if (questionId && finalText) {
          supabase.from('pyq_questions').update({ ai_explanation: finalText }).eq('id', questionId)
            .then(({ error: writeErr }) => { if (writeErr) console.warn('[ExplainWithMiga] cache write failed', writeErr); });
        }
      },
      () => { setError(true); setLoading(false); },
      { languageCode: 'en-IN', languageLabel: 'English' },
    );
  };

  const run = async () => {
    HapticService.selection();
    setOpen(true);
    if (startedRef.current) return;
    startedRef.current = true;
    setLoading(true);
    setError(false);
    setLimitMsg(null);

    // Cache-first: a real cached explanation never touches MIGA or the usage gate.
    if (questionId) {
      try {
        const { data } = await supabase
          .from('pyq_questions')
          .select('ai_explanation')
          .eq('id', questionId)
          .single();
        const cached = data?.ai_explanation?.trim();
        if (cached) {
          setText(clean(cached));
          setLoading(false);
          return;
        }
      } catch { /* fall through to live generation */ }
    }

    // Cache miss: gate the live call like every other MIGA-message feature.
    try {
      const usage = await AIUsageService.check('miga_message');
      if (usage.limit > 0 && !usage.allowed) {
        setLimitMsg(`You've used today's ${usage.limit} free MIGA explanations. Upgrade to Pro for more.`);
        setLoading(false);
        return;
      }
    } catch { /* fail-open */ }

    AIUsageService.consume('miga_message').catch(() => {});
    void generate();
  };

  if (!open) {
    return (
      <TouchableOpacity style={styles.trigger} activeOpacity={0.85} onPress={run}>
        <Ionicons name="sparkles" size={15} color="#0F766E" />
        <Text style={styles.triggerText}>Explain with MIGA</Text>
      </TouchableOpacity>
    );
  }

  return (
    <MotiView from={{ opacity: 0, translateY: 8 }} animate={{ opacity: 1, translateY: 0 }} transition={{ type: 'timing', duration: 220 }} style={styles.card}>
      <View style={styles.header}>
        <View style={styles.migaBadge}><Ionicons name="sparkles" size={12} color="#FFFFFF" /></View>
        <Text style={styles.headerText}>MIGA explains</Text>
      </View>
      {limitMsg ? (
        <Text style={styles.errorText}>{limitMsg}</Text>
      ) : loading && !text ? (
        <View style={styles.loadingRow}><ActivityIndicator size="small" color="#00AFA5" /><Text style={styles.loadingText}>Reading your textbook…</Text></View>
      ) : error ? (
        <Text style={styles.errorText}>Could not load an explanation right now. Try again in a moment.</Text>
      ) : (
        <Text style={styles.body}>{text}{loading ? ' ▍' : ''}</Text>
      )}
      {verifiedSourceLabel ? <View style={styles.footer}>
        <Ionicons name="shield-checkmark" size={11} color="#0F766E" />
        <Text style={styles.footerText}>{verifiedSourceLabel}</Text>
      </View> : null}
    </MotiView>
  );
}

const styles = StyleSheet.create({
  trigger: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, marginTop: 12, height: 44, borderRadius: 13, backgroundColor: '#F0FDFC', borderWidth: 1, borderColor: '#CCFBF1' },
  triggerText: { fontSize: 13.5, fontFamily: 'Poppins-Bold', color: '#0F766E' },

  card: { marginTop: 12, backgroundColor: '#F4F7FA', borderRadius: 14, padding: 14, borderLeftWidth: 3, borderLeftColor: '#00D4C7' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  migaBadge: { width: 22, height: 22, borderRadius: 11, backgroundColor: '#00AFA5', alignItems: 'center', justifyContent: 'center' },
  headerText: { fontSize: 12.5, fontFamily: 'Poppins-Bold', color: '#0F766E' },
  loadingRow: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingVertical: 4 },
  loadingText: { fontSize: 13, fontFamily: 'Inter-Medium', color: '#64748B' },
  body: { fontSize: 13.5, fontFamily: 'Inter-Medium', color: '#334155', lineHeight: 20 },
  errorText: { fontSize: 13, fontFamily: 'Inter-Medium', color: '#94A3B8', lineHeight: 19 },
  footer: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 10 },
  footerText: { fontSize: 10.5, fontFamily: 'Poppins-SemiBold', color: '#0F766E' },
});
