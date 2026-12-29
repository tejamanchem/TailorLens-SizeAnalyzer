import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export type PipelineStage =
  | 'photo_uploaded'
  | 'pose_extracted'
  | 'mesh_fitted'
  | 'sizing_computed';

export interface ProcessingStatusScreenProps {
  currentStage: PipelineStage;
  progressPct: number;
  photosDeletedAt: string | null;
  onViewResults: () => void;
}

const STAGES: Array<{ id: PipelineStage; title: string; subtitle: string }> = [
  { id: 'photo_uploaded', title: 'Encrypted Upload Verified', subtitle: 'EXIF metadata stripped' },
  { id: 'pose_extracted', title: '2D Pose & Silhouette Extracted', subtitle: 'Body landmarks locked' },
  { id: 'mesh_fitted', title: '3D Body Fit & Photo Purge', subtitle: 'Raw photos permanently deleted' },
  { id: 'sizing_computed', title: 'Category Recommendations Ready', subtitle: 'Ease & regional charts mapped' },
];

export function ProcessingStatusScreen({
  currentStage,
  progressPct,
  photosDeletedAt,
  onViewResults,
}: ProcessingStatusScreenProps) {
  const activeIdx = STAGES.findIndex((s) => s.id === currentStage);
  const done = currentStage === 'sizing_computed' || progressPct >= 100;

  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.container}>
        <View style={styles.pctBadge}>
          <Text style={styles.pctText}>{progressPct}%</Text>
        </View>
        <Text style={styles.title}>{done ? 'Fit Profile Ready' : 'Analyzing Measurements...'}</Text>
        <Text style={styles.subtitle}>
          {done
            ? 'Your body measurements and garment recommendations are ready.'
            : 'Processing securely via ephemeral CV workers.'}
        </Text>

        <View style={styles.barTrack}>
          <View style={[styles.barFill, { width: `${Math.min(100, progressPct)}%` }]} />
        </View>

        <View style={styles.list}>
          {STAGES.map((stage, idx) => {
            const complete = done || idx < activeIdx;
            const active = !done && idx === activeIdx;
            return (
              <View
                key={stage.id}
                style={[
                  styles.stepCard,
                  complete && styles.stepComplete,
                  active && styles.stepActive,
                ]}
              >
                <View style={[styles.dot, complete && styles.dotComplete, active && styles.dotActive]}>
                  <Text style={styles.dotLabel}>{complete ? '✓' : idx + 1}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.stepTitle}>{stage.title}</Text>
                  <Text style={styles.stepSub}>{stage.subtitle}</Text>
                </View>
              </View>
            );
          })}
        </View>

        {photosDeletedAt && (
          <View style={styles.deletedBanner}>
            <Text style={styles.deletedText}>
              Zero-retention verified: raw Front &amp; Side photos permanently deleted.
            </Text>
          </View>
        )}

        <Pressable
          style={[styles.primaryBtn, !done && styles.disabledBtn]}
          disabled={!done}
          onPress={onViewResults}
        >
          <Text style={styles.primaryBtnText}>View Size Recommendations</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0F172A' },
  container: { flex: 1, padding: 20, justifyContent: 'center', gap: 16 },
  pctBadge: {
    alignSelf: 'center',
    width: 68,
    height: 68,
    borderRadius: 22,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pctText: { color: '#60A5FA', fontSize: 18, fontWeight: '800' },
  title: { color: '#F8FAFC', fontSize: 22, fontWeight: '800', textAlign: 'center' },
  subtitle: { color: '#94A3B8', fontSize: 13, textAlign: 'center' },
  barTrack: { height: 8, borderRadius: 999, backgroundColor: '#1E293B', overflow: 'hidden' },
  barFill: { height: '100%', backgroundColor: '#2563EB', borderRadius: 999 },
  list: { gap: 10 },
  stepCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 14,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
    opacity: 0.6,
  },
  stepActive: { borderColor: '#3B82F6', opacity: 1 },
  stepComplete: { borderColor: '#22C55E', opacity: 1 },
  dot: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#334155',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotActive: { backgroundColor: '#2563EB' },
  dotComplete: { backgroundColor: '#22C55E' },
  dotLabel: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  stepTitle: { color: '#F8FAFC', fontSize: 14, fontWeight: '700' },
  stepSub: { color: '#94A3B8', fontSize: 12, marginTop: 2 },
  deletedBanner: {
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#052E16',
    borderWidth: 1,
    borderColor: '#22C55E',
  },
  deletedText: { color: '#BBF7D0', fontSize: 12, fontWeight: '600', textAlign: 'center' },
  primaryBtn: { backgroundColor: '#2563EB', borderRadius: 14, paddingVertical: 15, alignItems: 'center' },
  disabledBtn: { opacity: 0.45 },
  primaryBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
});
