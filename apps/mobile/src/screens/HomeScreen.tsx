import React from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { CustomerUserDto } from '../lib/apiClient.ts';

export interface SavedReportSummary {
  profileId: string;
  personName: string;
  sizingBlock: 'male' | 'female';
  alphaTop: string;
  jeansLabel: string;
  heightCm: number | null;
  confidencePct: number;
  recordedAt: string;
}

export interface HomeScreenProps {
  user: CustomerUserDto;
  reports: SavedReportSummary[];
  onCheckSize: () => void;
  onOpenReport: (profileId: string) => void;
  onOpenPlans: () => void;
  onOpenProfile: () => void;
  onOpenHistory: () => void;
}

export function HomeScreen({
  user,
  reports,
  onCheckSize,
  onOpenReport,
  onOpenPlans,
  onOpenProfile,
  onOpenHistory,
}: HomeScreenProps) {
  const firstName = user.fullName.split(' ')[0] || 'Member';
  const planName = user.subscription?.planName ?? 'Yearly';

  return (
    <SafeAreaView style={styles.root} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {/* Top Greeting + Avatar */}
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <Text style={styles.greeting}>Hello, {firstName}</Text>
            <Pressable style={styles.planPill} onPress={onOpenPlans}>
              <Text style={styles.planPillText}>{planName} · $0</Text>
            </Pressable>
          </View>
          <Pressable onPress={onOpenProfile} style={styles.avatarWrap}>
            {user.avatarUrl ? (
              <Image source={{ uri: user.avatarUrl }} style={styles.avatarImg} />
            ) : (
              <Text style={styles.avatarInitials}>
                {user.fullName
                  .split(' ')
                  .map((p) => p[0])
                  .join('')
                  .slice(0, 2)
                  .toUpperCase()}
              </Text>
            )}
          </Pressable>
        </View>

        {/* Primary CTA Card */}
        <View style={styles.heroCard}>
          <Text style={styles.heroTitle}>Check Your Size</Text>
          <Text style={styles.heroSub}>
            Enter name &amp; height, take or upload Front + Side photos, and get instant XS–XXL +
            regional size reports saved in your history.
          </Text>
          <Pressable style={styles.heroBtn} onPress={onCheckSize}>
            <Text style={styles.heroBtnText}>+ Check Size Now</Text>
          </Pressable>
        </View>

        {/* Quick Modules Grid */}
        <View style={styles.modulesRow}>
          <Pressable style={styles.moduleCard} onPress={onOpenHistory}>
            <Text style={styles.moduleCount}>{reports.length}</Text>
            <Text style={styles.moduleTitle}>Saved Reports</Text>
            <Text style={styles.moduleSub}>Grouped by name</Text>
          </Pressable>
          <Pressable style={styles.moduleCard} onPress={onOpenPlans}>
            <Text style={styles.moduleBadge}>$0</Text>
            <Text style={styles.moduleTitle}>Subscriptions</Text>
            <Text style={styles.moduleSub}>Monthly · 6m · Yearly</Text>
          </Pressable>
        </View>

        {/* Future Domain Roadmap Card */}
        <View style={styles.roadmapCard}>
          <View style={styles.roadmapHeader}>
            <Text style={styles.roadmapTitle}>Virtual Outfit Try-On</Text>
            <View style={styles.soonPill}>
              <Text style={styles.soonText}>Coming Soon</Text>
            </View>
          </View>
          <Text style={styles.roadmapSub}>
            Drag and drop shirts, dresses, jeans &amp; hoodies onto your saved body profile to
            preview look and fit before buying.
          </Text>
        </View>

        {/* Recent Saved Reports */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Recent Size Reports</Text>
          {reports.length > 0 && (
            <Pressable onPress={onOpenHistory}>
              <Text style={styles.seeAll}>See all</Text>
            </Pressable>
          )}
        </View>

        {reports.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyText}>
              No reports yet. Tap &quot;Check Size Now&quot; to generate your first measurement
              report.
            </Text>
          </View>
        ) : (
          reports.slice(0, 4).map((rep) => (
            <Pressable
              key={rep.profileId}
              style={styles.reportCard}
              onPress={() => onOpenReport(rep.profileId)}
            >
              <View style={{ flex: 1 }}>
                <Text style={styles.reportName}>{rep.personName}</Text>
                <Text style={styles.reportMeta}>
                  {rep.sizingBlock} · {rep.heightCm ? `${rep.heightCm} cm · ` : ''}
                  {new Date(rep.recordedAt).toLocaleDateString()}
                </Text>
              </View>
              <View style={styles.reportSizeBox}>
                <Text style={styles.reportAlpha}>{rep.alphaTop}</Text>
                <Text style={styles.reportSub}>{rep.jeansLabel}</Text>
              </View>
            </Pressable>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0F172A' },
  content: { paddingHorizontal: 18, paddingTop: 14, paddingBottom: 28, gap: 16 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  greeting: { color: '#F8FAFC', fontSize: 24, fontWeight: '800' },
  planPill: {
    alignSelf: 'flex-start',
    marginTop: 6,
    backgroundColor: '#052E16',
    borderWidth: 1,
    borderColor: '#22C55E',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  planPillText: { color: '#86EFAC', fontSize: 11, fontWeight: '700' },
  avatarWrap: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#2563EB',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: '#3B82F6',
  },
  avatarImg: { width: '100%', height: '100%' },
  avatarInitials: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
  heroCard: {
    backgroundColor: '#1E3A8A',
    borderRadius: 20,
    padding: 20,
    gap: 10,
    borderWidth: 1,
    borderColor: '#3B82F6',
  },
  heroTitle: { color: '#FFFFFF', fontSize: 22, fontWeight: '800' },
  heroSub: { color: '#DBEAFE', fontSize: 13, lineHeight: 19 },
  heroBtn: {
    backgroundColor: '#FFFFFF',
    borderRadius: 13,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 4,
  },
  heroBtnText: { color: '#1E3A8A', fontSize: 15, fontWeight: '800' },
  modulesRow: { flexDirection: 'row', gap: 12 },
  moduleCard: {
    flex: 1,
    backgroundColor: '#1E293B',
    borderRadius: 16,
    padding: 16,
    gap: 4,
    borderWidth: 1,
    borderColor: '#334155',
  },
  moduleCount: { color: '#60A5FA', fontSize: 26, fontWeight: '900' },
  moduleBadge: { color: '#4ADE80', fontSize: 26, fontWeight: '900' },
  moduleTitle: { color: '#F8FAFC', fontSize: 14, fontWeight: '700' },
  moduleSub: { color: '#94A3B8', fontSize: 12 },
  roadmapCard: {
    backgroundColor: '#1E293B',
    borderRadius: 16,
    padding: 16,
    gap: 8,
    borderWidth: 1,
    borderColor: '#475569',
    borderStyle: 'dashed',
  },
  roadmapHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  roadmapTitle: { color: '#F8FAFC', fontSize: 15, fontWeight: '700' },
  soonPill: {
    backgroundColor: '#312E81',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  soonText: { color: '#C7D2FE', fontSize: 11, fontWeight: '700' },
  roadmapSub: { color: '#94A3B8', fontSize: 12, lineHeight: 18 },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sectionTitle: { color: '#CBD5E1', fontSize: 13, fontWeight: '700', textTransform: 'uppercase' },
  seeAll: { color: '#60A5FA', fontSize: 12, fontWeight: '700' },
  emptyCard: {
    backgroundColor: '#1E293B',
    borderRadius: 14,
    padding: 16,
  },
  emptyText: { color: '#94A3B8', fontSize: 13, lineHeight: 19 },
  reportCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#1E293B',
    borderRadius: 14,
    padding: 14,
    gap: 10,
  },
  reportName: { color: '#F8FAFC', fontSize: 15, fontWeight: '700' },
  reportMeta: { color: '#94A3B8', fontSize: 12, marginTop: 2, textTransform: 'capitalize' },
  reportSizeBox: {
    backgroundColor: '#2563EB',
    borderRadius: 11,
    paddingHorizontal: 12,
    paddingVertical: 7,
    alignItems: 'center',
    minWidth: 66,
  },
  reportAlpha: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  reportSub: { color: '#DBEAFE', fontSize: 11, fontWeight: '600' },
});
