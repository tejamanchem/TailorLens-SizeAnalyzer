import React from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { HistoryPointDto, ProfileDto } from '../lib/apiClient.ts';

export interface ProfilesHistoryScreenProps {
  profiles: ProfileDto[];
  activeProfileId: string;
  historyPoints: HistoryPointDto[];
  onSelectProfile: (profileId: string) => void;
  onDeleteProfile?: (profileId: string) => void;
  onAddProfile: () => void;
  onStartScan: (profileId: string) => void;
}

export function ProfilesHistoryScreen({
  profiles,
  activeProfileId,
  historyPoints,
  onSelectProfile,
  onDeleteProfile,
  onAddProfile,
  onStartScan,
}: ProfilesHistoryScreenProps) {
  const activeProfile = profiles.find((p) => p.id === activeProfileId);
  const unit = activeProfile?.preferredUnit ?? 'in';

  return (
    <SafeAreaView style={styles.root} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <View>
            <Text style={styles.title}>Profiles &amp; History</Text>
            <Text style={styles.subtitle}>Metrics stored only · Zero photos retained</Text>
          </View>
          <Pressable style={styles.addBtn} onPress={onAddProfile}>
            <Text style={styles.addBtnText}>+ Add</Text>
          </Pressable>
        </View>

        <View style={styles.profileRow}>
          {profiles.map((prof) => {
            const active = prof.id === activeProfileId;
            return (
              <Pressable
                key={prof.id}
                onPress={() => onSelectProfile(prof.id)}
                style={[styles.profileCard, active && styles.profileCardActive]}
              >
                <Text style={styles.profileName}>{prof.displayName}</Text>
                <Text style={styles.profileMeta}>
                  {prof.relationship} · {prof.sizingBlock}
                  {prof.heightAnchorCm ? ` · ${prof.heightAnchorCm} cm` : ''}
                </Text>
                {onDeleteProfile && profiles.length > 1 && (
                  <Pressable
                    onPress={() => onDeleteProfile(prof.id)}
                    style={{ marginTop: 8 }}
                  >
                    <Text style={{ color: '#F87171', fontSize: 12, fontWeight: '600' }}>
                      Remove
                    </Text>
                  </Pressable>
                )}
              </Pressable>
            );
          })}
        </View>

        {activeProfile && (
          <Pressable
            style={styles.scanBtn}
            onPress={() => onStartScan(activeProfile.id)}
          >
            <Text style={styles.scanBtnText}>New Scan for {activeProfile.displayName}</Text>
          </Pressable>
        )}

        <Text style={styles.sectionLabel}>Measurement Drift Records</Text>
        <View style={styles.list}>
          {historyPoints.length === 0 ? (
            <Text style={styles.emptyText}>No measurements recorded yet for this profile.</Text>
          ) : (
            historyPoints.map((pt, idx) => (
              <View key={`${pt.scanId}-${pt.key}-${idx}`} style={styles.historyRow}>
                <View>
                  <Text style={styles.historyKey}>{pt.key.replace('_', ' ')}</Text>
                  <Text style={styles.historyDate}>
                    {new Date(pt.recordedAt).toLocaleDateString()}
                  </Text>
                </View>
                <Text style={styles.historyVal}>
                  {unit === 'in' ? `${pt.valueIn.toFixed(1)}"` : `${pt.valueCm.toFixed(1)} cm`}
                </Text>
              </View>
            ))
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0F172A' },
  content: { paddingHorizontal: 18, paddingTop: 14, paddingBottom: 28, gap: 14 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { color: '#F8FAFC', fontSize: 22, fontWeight: '800' },
  subtitle: { color: '#4ADE80', fontSize: 12, marginTop: 2 },
  addBtn: { backgroundColor: '#1E293B', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10 },
  addBtnText: { color: '#F8FAFC', fontSize: 13, fontWeight: '700' },
  profileRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  profileCard: {
    width: '48%',
    backgroundColor: '#1E293B',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#334155',
  },
  profileCardActive: { borderColor: '#3B82F6' },
  profileName: { color: '#F8FAFC', fontSize: 15, fontWeight: '700' },
  profileMeta: { color: '#94A3B8', fontSize: 12, marginTop: 2, textTransform: 'capitalize' },
  scanBtn: { backgroundColor: '#2563EB', borderRadius: 12, paddingVertical: 14, alignItems: 'center' },
  scanBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  sectionLabel: { color: '#94A3B8', fontSize: 12, fontWeight: '700', textTransform: 'uppercase' },
  list: { gap: 8 },
  emptyText: { color: '#64748B', fontSize: 13 },
  historyRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#1E293B',
    borderRadius: 12,
    padding: 12,
  },
  historyKey: { color: '#F8FAFC', fontSize: 14, fontWeight: '600', textTransform: 'capitalize' },
  historyDate: { color: '#94A3B8', fontSize: 12, marginTop: 2 },
  historyVal: { color: '#60A5FA', fontSize: 15, fontWeight: '800' },
});
