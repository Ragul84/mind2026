import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { MotiView, AnimatePresence } from 'moti';
import { loadQuestionDna, QuestionDna } from '@/utils/questionDna';

type Strand = 'tags' | 'history' | 'textbook' | 'mastery';

/** Expandable "Question DNA" for a verified PYQ. Shows only fields we hold evidence for. */
export default function QuestionDnaPanel({ pyqId }: { pyqId: string }) {
  const [open, setOpen] = useState(false);
  const [dna, setDna] = useState<QuestionDna | null | undefined>(undefined);
  const [strand, setStrand] = useState<Strand | null>('tags');

  useEffect(() => {
    if (!open || dna !== undefined) return;
    let alive = true;
    loadQuestionDna(pyqId).then((d) => { if (alive) setDna(d); }).catch(() => { if (alive) setDna(null); });
    return () => { alive = false; };
  }, [open, pyqId, dna]);

  const row = (key: Strand, title: string, value: string, body: React.ReactNode) => (
    <View style={styles.strand} key={key}>
      <TouchableOpacity style={styles.strandHead} onPress={() => setStrand(strand === key ? null : key)} accessibilityRole="button" accessibilityState={{ expanded: strand === key }}>
        <Text style={styles.strandTitle}>{title}</Text>
        <Text style={styles.strandValue} numberOfLines={1}>{value}</Text>
        <Ionicons name={strand === key ? 'chevron-up' : 'chevron-down'} size={14} color="#94A3B8" />
      </TouchableOpacity>
      {strand === key && <View style={styles.strandBody}>{body}</View>}
    </View>
  );

  return (
    <View style={styles.wrap}>
      <TouchableOpacity style={styles.toggle} activeOpacity={0.85} onPress={() => setOpen((o) => !o)} accessibilityLabel="Question DNA">
        <View style={styles.icon}><Ionicons name="git-network-outline" size={15} color="#0F766E" /></View>
        <Text style={styles.toggleText}>Question DNA</Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color="#0F766E" />
      </TouchableOpacity>
      <AnimatePresence>
        {open && (
          <MotiView from={{ opacity: 0, translateY: -4 }} animate={{ opacity: 1, translateY: 0 }} exit={{ opacity: 0 }} transition={{ type: 'timing', duration: 200 }}>
            {dna === undefined && <ActivityIndicator color="#00D4C7" style={{ marginVertical: 14 }} />}
            {dna === null && <Text style={styles.muted}>Question DNA is not available for this question.</Text>}
            {dna && (
              <View style={{ marginTop: 8 }}>
                {row('tags', 'Subject & topic', [dna.subject, dna.topic].filter(Boolean).join(' · ') || 'Not tagged',
                  <Text style={styles.body}>{dna.subject || 'No subject tag'}{dna.topic ? ` → ${dna.topic}` : ''}. Tags come from the verified PYQ record.</Text>)}
                {row('history', 'Historical appearances', dna.related.length ? `${dna.related.length} related PYQs` : dna.frequency ? dna.frequency.band.toUpperCase() : '—',
                  <View>
                    {dna.frequency && <Text style={styles.body}>{dna.frequency.topic}: {dna.frequency.question_count} official-key {dna.exam} questions across {dna.frequency.years.length} years. Context, not a prediction.</Text>}
                    {dna.related.map((r) => (
                      <View key={r.id} style={styles.related}><Text style={styles.relatedTag}>{r.exam} {r.year}</Text><Text style={styles.relatedQ} numberOfLines={2}>{r.question_text}</Text></View>
                    ))}
                    {!dna.frequency && !dna.related.length && <Text style={styles.muted}>No verified related PYQs carry this topic tag yet.</Text>}
                  </View>)}
                {row('textbook', 'Textbook source', dna.textbook ? `${dna.textbook.board.toUpperCase()} ${dna.textbook.class_level}` : 'Being verified',
                  dna.textbook
                    ? <View><Text style={styles.body}>{dna.textbook.board.toUpperCase()} Class {dna.textbook.class_level}{dna.textbook.book ? ` · ${dna.textbook.book}` : ''}</Text><Text style={[styles.body, { fontFamily: 'Poppins-SemiBold' }]}>{dna.textbook.chapter}</Text>{dna.textbook.evidence ? <Text style={styles.muted}>{dna.textbook.evidence}</Text> : null}<Text style={styles.muted}>Reviewed reference</Text></View>
                    : <Text style={styles.muted}>A textbook chapter appears here only after the link has been reviewed. Unchecked matches are never shown.</Text>)}
                {row('mastery', 'Your mastery', dna.mastery ? `${Math.round(dna.mastery.recentAccuracy * 100)}%` : 'Not enough practice',
                  dna.mastery
                    ? <Text style={styles.body}>{Math.round(dna.mastery.recentAccuracy * 100)}% accuracy over your last {dna.mastery.n} answers on {dna.topic}. {dna.mastery.reason}</Text>
                    : <Text style={styles.muted}>Answer at least 5 questions on this topic to see your accuracy here.</Text>)}
              </View>
            )}
          </MotiView>
        )}
      </AnimatePresence>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: 12 },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 9, backgroundColor: '#F0FDFC', borderRadius: 13, padding: 12, borderWidth: 1, borderColor: '#CCFBF1' },
  icon: { width: 26, height: 26, borderRadius: 8, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  toggleText: { flex: 1, fontFamily: 'Poppins-SemiBold', fontSize: 13.5, color: '#0F766E' },
  strand: { backgroundColor: '#FFFFFF', borderRadius: 12, borderWidth: 1, borderColor: '#E2E8F0', marginBottom: 7, overflow: 'hidden' },
  strandHead: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12 },
  strandTitle: { fontFamily: 'Poppins-SemiBold', fontSize: 13, color: '#0F172A' },
  strandValue: { flex: 1, textAlign: 'right', fontFamily: 'Poppins-Regular', fontSize: 12, color: '#475569' },
  strandBody: { paddingHorizontal: 12, paddingBottom: 12 },
  body: { fontFamily: 'Poppins-Regular', fontSize: 12.5, lineHeight: 19, color: '#334155' },
  muted: { fontFamily: 'Poppins-Regular', fontSize: 12, lineHeight: 18, color: '#94A3B8' },
  related: { marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: '#F1F5F9' },
  relatedTag: { fontFamily: 'Poppins-Bold', fontSize: 11, color: '#0F766E' },
  relatedQ: { fontFamily: 'Poppins-Regular', fontSize: 12, lineHeight: 17, color: '#334155', marginTop: 2 },
});
