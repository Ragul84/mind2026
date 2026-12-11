import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '@/utils/supabaseService';
import { ProgressiveLearnerContextService } from '@/utils/progressiveLearnerContextService';
import { resolveStudyLabCandidates, type ResolvedStudyLabCandidate } from '@/utils/studyLabIntelligence';

export function StudyLabIntelligencePanel({
  labels,
  onStudyAll,
  onFocusNeeds,
  onBuildQuiz,
}: {
  labels: string[];
  onStudyAll: () => void;
  onFocusNeeds: (labels: string[]) => void;
  onBuildQuiz: () => void;
}) {
  const labelsKey = labels.join('\u001f');
  const stableLabels = useMemo(() => [...new Set(labelsKey.split('\u001f').map((value) => String(value || '').trim()).filter(Boolean))].slice(0, 20), [labelsKey]);
  const [resolved, setResolved] = useState<ResolvedStudyLabCandidate[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let alive = true;
    if (!stableLabels.length) { setResolved([]); return () => { alive = false; }; }
    setLoading(true);
    void Promise.all([
      ProgressiveLearnerContextService.get('study_lab', { limit: 8, preferCache: true }),
      supabase.rpc('resolve_study_lab_candidates', { p_labels: stableLabels }),
    ]).then(([context, mapping]) => {
      if (!alive) return;
      const candidates = (Array.isArray(mapping.data) ? mapping.data : stableLabels.map((label) => ({ label, mapping_status: 'unresolved', confidence: 0 }))).map((row: any) => ({
        label: String(row.canonical_label || row.label || ''),
        canonicalNodeId: row.canonical_node_id || null,
        mappingStatus: row.mapping_status === 'inferred' || row.mapping_status === 'verified' ? row.mapping_status : 'unresolved',
        confidence: Number(row.confidence || 0),
      }));
      setResolved(resolveStudyLabCandidates(candidates, context));
    }).finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [stableLabels]);

  const needs = resolved.filter((item) => item.status === 'needs_work');
  const strong = resolved.filter((item) => item.status === 'likely_strong');
  const mapped = resolved.filter((item) => item.mappingStatus !== 'unresolved');
  if (!stableLabels.length) return null;

  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <View style={styles.icon}><Ionicons name="git-network-outline" size={15} color="#0F766E" /></View>
        <View style={styles.copy}>
          <Text style={styles.eyebrow}>LEARNER-AWARE STUDY</Text>
          <Text style={styles.title}>{loading ? 'Checking syllabus overlap...' : mapped.length ? `${mapped.length} possible syllabus connection${mapped.length === 1 ? '' : 's'}` : 'Study this material as a new source'}</Text>
        </View>
        {loading ? <ActivityIndicator size="small" color="#0F766E" /> : null}
      </View>
      {!loading && mapped.length ? (
        <Text style={styles.summary}>
          {needs.length ? `${needs.length} area${needs.length === 1 ? '' : 's'} may need more practice. ` : ''}
          {strong.length ? `${strong.length} area${strong.length === 1 ? '' : 's'} has strong verified learner evidence. ` : ''}
          Candidate mappings remain inferred until editorially verified.
        </Text>
      ) : null}
      <View style={styles.actions}>
        <TouchableOpacity style={styles.primary} onPress={() => needs.length ? onFocusNeeds(needs.map((item) => item.label)) : onStudyAll()}><Text style={styles.primaryText}>{needs.length ? 'Focus on needs' : 'Study all'}</Text></TouchableOpacity>
        <TouchableOpacity style={styles.secondary} onPress={onBuildQuiz}><Ionicons name="help-circle-outline" size={14} color="#0F766E" /><Text style={styles.secondaryText}>Build quiz</Text></TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginTop: 13, padding: 14, borderRadius: 19, backgroundColor: '#F0FDFA', borderWidth: 1, borderColor: '#CCFBF1' },
  head: { flexDirection: 'row', alignItems: 'center', gap: 9 }, icon: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: '#CCFBF1' }, copy: { flex: 1 },
  eyebrow: { fontFamily: 'Poppins-Bold', fontSize: 8.5, letterSpacing: 0.9, color: '#0F766E' }, title: { marginTop: 1, fontFamily: 'Poppins-SemiBold', fontSize: 11.5, color: '#0F172A' },
  summary: { marginTop: 9, fontFamily: 'Inter-Medium', fontSize: 10.5, lineHeight: 16, color: '#475569' }, actions: { marginTop: 11, flexDirection: 'row', gap: 8 },
  primary: { minHeight: 38, paddingHorizontal: 13, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: '#0F766E' }, primaryText: { fontFamily: 'Poppins-Bold', fontSize: 10.5, color: '#FFFFFF' },
  secondary: { minHeight: 38, paddingHorizontal: 12, borderRadius: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#99F6E4' }, secondaryText: { fontFamily: 'Poppins-SemiBold', fontSize: 10.5, color: '#0F766E' },
});

export default StudyLabIntelligencePanel;
