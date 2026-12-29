import React, { useEffect, useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ATHLETIC_BOTTOMS_CHARTS,
  JEANS_WAIST_CHARTS,
  TOPS_CHARTS,
} from '../../../../packages/sizing-engine/src/charts.ts';
import { computeSizing } from '../../../../packages/sizing-engine/src/engine.ts';
import { cmToInches, inchesToCm, roundHalfInch } from '../../../../packages/sizing-engine/src/units.ts';
import type {
  CaptureWarning,
  FitPreference,
  GarmentGroup,
  MeasurementKey,
  RawMetricInput,
  SizeRegion,
  SizingBlock,
  UnitPreference,
} from '../../../../packages/sizing-engine/src/types.ts';

const METRIC_LABELS: Record<MeasurementKey, string> = {
  height: 'Height',
  shoulder_width: 'Shoulder Width',
  chest_bust: 'Chest / Bust',
  waist: 'Waist',
  hip: 'Hip',
  sleeve: 'Sleeve',
  inseam: 'Inseam',
  outseam: 'Outseam',
  thigh: 'Thigh',
  neck_collar: 'Neck / Collar',
};

export interface ResultsDashboardScreenProps {
  profileName: string;
  sizingBlock: SizingBlock;
  rawMeasurements: RawMetricInput[];
  initialFitPref?: FitPreference;
  initialRegion?: SizeRegion;
  initialUnit?: UnitPreference;
  hasHeightAnchor: boolean;
  captureWarnings?: CaptureWarning[];
  initialManualCollarIn?: number | null;
  onCollarOverride?: (collarInches: number | null) => void;
  onNewScan?: () => void;
  onScanNewPerson?: () => void;
}

export function ResultsDashboardScreen({
  profileName,
  sizingBlock,
  rawMeasurements,
  initialFitPref = 'regular',
  initialRegion = 'IN',
  initialUnit = 'in',
  hasHeightAnchor,
  captureWarnings = [],
  initialManualCollarIn = null,
  onCollarOverride,
  onNewScan,
  onScanNewPerson,
}: ResultsDashboardScreenProps) {
  const [fitPref, setFitPref] = useState<FitPreference>(initialFitPref);
  const [region, setRegion] = useState<SizeRegion>(initialRegion);
  const [unit, setUnit] = useState<UnitPreference>(initialUnit);
  const [tab, setTab] = useState<GarmentGroup>('tops');
  const [manualCollarIn, setManualCollarIn] = useState<number | null>(initialManualCollarIn);
  const [showFullChart, setShowFullChart] = useState<boolean>(true);

  useEffect(() => {
    setManualCollarIn(initialManualCollarIn);
  }, [initialManualCollarIn, profileName]);

  useEffect(() => {
    setFitPref(initialFitPref);
    setRegion(initialRegion);
    setUnit(initialUnit);
  }, [initialFitPref, initialRegion, initialUnit, profileName]);

  const result = useMemo(
    () =>
      computeSizing({
        sizingBlock,
        fitPref,
        region,
        measurements: rawMeasurements,
        hasHeightAnchor,
        captureWarnings,
        manualCollarOverrideCm: manualCollarIn != null ? inchesToCm(manualCollarIn, 2) : null,
      }),
    [sizingBlock, fitPref, region, rawMeasurements, hasHeightAnchor, captureWarnings, manualCollarIn],
  );

  const activeRecommendations = useMemo(
    () => result.recommendations.filter((r) => r.group === tab),
    [result.recommendations, tab],
  );

  const primaryAlphaForChart = useMemo(() => {
    if (tab === 'tops') {
      return result.recommendations.find((r) => r.categoryId === 'tshirt')?.alphaEquivalent;
    }
    if (tab === 'bottoms') {
      return result.recommendations.find((r) => r.categoryId === 'track_pants')?.alphaEquivalent;
    }
    return result.recommendations.find((r) => r.categoryId === 'collar_neck')?.alphaEquivalent;
  }, [result.recommendations, tab]);

  const referenceChart = useMemo(() => {
    if (tab === 'bottoms') return ATHLETIC_BOTTOMS_CHARTS[sizingBlock];
    return TOPS_CHARTS[sizingBlock];
  }, [tab, sizingBlock]);

  const collarRec = result.recommendations.find((r) => r.categoryId === 'collar_neck');
  const currentCollarIn = roundHalfInch(
    manualCollarIn ?? collarRec?.extras?.collarInches ?? 15.5,
  );

  const adjustCollar = (deltaIn: number) => {
    const next = Math.max(13, Math.min(19, roundHalfInch(currentCollarIn + deltaIn)));
    setManualCollarIn(next);
    onCollarOverride?.(next);
  };

  const resetCollar = () => {
    setManualCollarIn(null);
    onCollarOverride?.(null);
  };

  const badgeColor =
    result.overallConfidenceBand === 'high'
      ? '#22C55E'
      : result.overallConfidenceBand === 'medium'
        ? '#F59E0B'
        : '#EF4444';

  const summaryTopAlpha =
    result.recommendations.find((r) => r.categoryId === 'tshirt')?.alphaEquivalent ?? '-';
  const summaryJeans =
    result.recommendations.find((r) => r.categoryId === 'jeans_trousers')?.sizeLabel ?? '-';

  return (
    <SafeAreaView style={styles.root} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.headerRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>{profileName}&apos;s Fit Profile</Text>
            <Text style={styles.subtitle}>
              Top: {summaryTopAlpha} · Bottom: {summaryJeans} · {sizingBlock}
            </Text>
          </View>
          <View style={[styles.confBadge, { borderColor: badgeColor }]}>
            <View style={[styles.confDot, { backgroundColor: badgeColor }]} />
            <Text style={[styles.confText, { color: badgeColor }]}>
              {result.overallConfidenceBand.toUpperCase()} · {Math.round(result.overallConfidencePct)}%
            </Text>
          </View>
        </View>

        {/* Fit Preference Segmented Control */}
        <View style={styles.segmentWrap}>
          {(['slim', 'regular', 'relaxed'] as const).map((f) => (
            <Pressable
              key={f}
              onPress={() => setFitPref(f)}
              style={[styles.segmentBtn, fitPref === f && styles.segmentActive]}
            >
              <Text style={[styles.segmentText, fitPref === f && styles.segmentTextActive]}>
                {f[0]!.toUpperCase() + f.slice(1)}
              </Text>
            </Pressable>
          ))}
        </View>

        {/* Region & Unit Controls */}
        <View style={styles.filterRow}>
          <View style={styles.regionRow}>
            {(['IN', 'US', 'UK', 'EU', 'ALPHA'] as const).map((r) => (
              <Pressable
                key={r}
                onPress={() => setRegion(r)}
                style={[styles.regionChip, region === r && styles.regionChipActive]}
              >
                <Text style={[styles.regionText, region === r && styles.regionTextActive]}>
                  {r}
                </Text>
              </Pressable>
            ))}
          </View>
          <Pressable
            onPress={() => setUnit((u) => (u === 'in' ? 'cm' : 'in'))}
            style={styles.unitToggle}
          >
            <Text style={styles.unitToggleText}>{unit === 'in' ? 'IN / cm' : 'CM / in'}</Text>
          </Pressable>
        </View>

        {/* Edge-case Warning Banners */}
        {result.edgeCaseWarnings.length > 0 && (
          <View style={styles.warningCard}>
            <Text style={styles.warningTitle}>Size Boundary Notice</Text>
            {result.edgeCaseWarnings.slice(0, 2).map((w) => (
              <Text key={w} style={styles.warningText}>
                • {w}
              </Text>
            ))}
          </View>
        )}

        {/* Category Tabs */}
        <View style={styles.tabs}>
          {([
            ['tops', 'Tops'],
            ['bottoms', 'Bottoms'],
            ['collar', 'Collar / Neck'],
          ] as const).map(([id, label]) => (
            <Pressable
              key={id}
              onPress={() => setTab(id)}
              style={[styles.tab, tab === id && styles.tabActive]}
            >
              <Text style={[styles.tabText, tab === id && styles.tabTextActive]}>{label}</Text>
            </Pressable>
          ))}
        </View>

        {/* Category Recommendations — Always show Alpha (XS-XXL) + Region Size */}
        <View style={styles.recList}>
          {activeRecommendations.map((rec) => (
            <View key={rec.categoryId} style={styles.recCard}>
              <View style={{ flex: 1 }}>
                <Text style={styles.recName}>{rec.displayName}</Text>
                <Text style={styles.recMeta}>{rec.explanation}</Text>
                {rec.isBetweenSizes && rec.secondaryCandidate && (
                  <Text style={styles.betweenText}>
                    Between {rec.sizeLabel} and {rec.secondaryCandidate}
                  </Text>
                )}
              </View>
              <View style={styles.sizePill}>
                <Text style={styles.sizePillAlpha}>{rec.alphaEquivalent}</Text>
                {rec.sizeLabel !== rec.alphaEquivalent && (
                  <Text style={styles.sizePillSub}>{rec.sizeLabel}</Text>
                )}
              </View>
            </View>
          ))}

          {tab === 'collar' && (
            <View style={styles.overrideCard}>
              <Text style={styles.cardTitle}>Quick Manual Tape-Measure Override</Text>
              <Text style={styles.recMeta}>
                Source: {manualCollarIn != null ? 'Manual override' : 'Estimated'}
              </Text>
              <View style={styles.stepperRow}>
                <Pressable style={styles.stepBtn} onPress={() => adjustCollar(-0.5)}>
                  <Text style={styles.stepBtnText}>-0.5&quot;</Text>
                </Pressable>
                <Text style={styles.collarReadout}>{currentCollarIn.toFixed(1)}&quot;</Text>
                <Pressable style={styles.stepBtn} onPress={() => adjustCollar(0.5)}>
                  <Text style={styles.stepBtnText}>+0.5&quot;</Text>
                </Pressable>
              </View>
              {manualCollarIn != null && (
                <Pressable onPress={resetCollar}>
                  <Text style={styles.resetLink}>Reset to Estimate</Text>
                </Pressable>
              )}
            </View>
          )}
        </View>

        {/* Full Size Chart Matrix (XS / S / M / L / XL / XXL) */}
        <Pressable
          style={styles.chartHeader}
          onPress={() => setShowFullChart((prev) => !prev)}
        >
          <Text style={styles.sectionLabel}>
            All Sizes ({sizingBlock} · XS – XXL)
          </Text>
          <Text style={styles.chartToggleText}>{showFullChart ? 'Hide' : 'Show'}</Text>
        </Pressable>

        {showFullChart && (
          <View style={styles.chartCard}>
            <View style={styles.chartRowHead}>
              <Text style={[styles.chartHeadText, { width: 46 }]}>Size</Text>
              <Text style={[styles.chartHeadText, { flex: 1 }]}>
                {tab === 'bottoms' ? 'Hip Range' : 'Chest / Bust Range'}
              </Text>
              <Text style={[styles.chartHeadText, { width: 78, textAlign: 'right' }]}>
                {region}
              </Text>
            </View>
            {referenceChart.map((band) => {
              const matched = band.alpha === primaryAlphaForChart;
              const rangeText =
                unit === 'in'
                  ? `${cmToInches(band.minCm, 1)}" – ${cmToInches(band.maxCm, 1)}"`
                  : `${band.minCm} – ${band.maxCm} cm`;
              return (
                <View
                  key={band.alpha}
                  style={[styles.chartRow, matched && styles.chartRowMatched]}
                >
                  <Text
                    style={[
                      styles.chartCellAlpha,
                      { width: 46 },
                      matched && styles.chartCellMatched,
                    ]}
                  >
                    {band.alpha}
                  </Text>
                  <Text
                    style={[
                      styles.chartCell,
                      { flex: 1 },
                      matched && styles.chartCellMatched,
                    ]}
                  >
                    {rangeText}
                  </Text>
                  <Text
                    style={[
                      styles.chartCell,
                      { width: 78, textAlign: 'right' },
                      matched && styles.chartCellMatched,
                    ]}
                  >
                    {band.regions[region]}
                    {matched ? ' ✓' : ''}
                  </Text>
                </View>
              );
            })}
            {tab === 'bottoms' && (
              <Text style={styles.chartFootnote}>
                Jeans/trousers use true waist sizes ({JEANS_WAIST_CHARTS[sizingBlock].map((b) => `${b.alpha}:${b.regions.IN}`).join(' · ')}).
              </Text>
            )}
          </View>
        )}

        {/* Dual-unit Body Measurements Grid */}
        <Text style={styles.sectionLabel}>Estimated Body Measurements (in &amp; cm)</Text>
        <View style={styles.grid}>
          {result.measurements.map((m) => (
            <View key={m.key} style={styles.metricTile}>
              <Text style={styles.metricLabel}>{METRIC_LABELS[m.key]}</Text>
              <Text style={styles.metricPrimary}>
                {unit === 'in' ? `${m.valueIn.toFixed(1)}"` : `${m.valueCm.toFixed(1)} cm`}
              </Text>
              <Text style={styles.metricSecondary}>
                {unit === 'in' ? `${m.valueCm.toFixed(1)} cm` : `${m.valueIn.toFixed(1)}"`} · ±
                {unit === 'in' ? `${m.stdDevIn.toFixed(1)}"` : `${m.stdDevCm.toFixed(1)} cm`}
              </Text>
            </View>
          ))}
        </View>

        <View style={styles.actionRow}>
          {onNewScan && (
            <Pressable style={[styles.primaryBtn, { flex: 1 }]} onPress={onNewScan}>
              <Text style={styles.primaryBtnText}>Re-scan {profileName}</Text>
            </Pressable>
          )}
          {onScanNewPerson && (
            <Pressable style={[styles.secondaryBtn, { flex: 1 }]} onPress={onScanNewPerson}>
              <Text style={styles.secondaryBtnText}>Different Person</Text>
            </Pressable>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0F172A' },
  content: { paddingHorizontal: 18, paddingTop: 14, paddingBottom: 28, gap: 14 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  title: { color: '#F8FAFC', fontSize: 21, fontWeight: '800' },
  subtitle: { color: '#94A3B8', fontSize: 12, marginTop: 2, textTransform: 'capitalize' },
  confBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    backgroundColor: '#1E293B',
  },
  confDot: { width: 8, height: 8, borderRadius: 4 },
  confText: { fontSize: 11, fontWeight: '700' },
  segmentWrap: {
    flexDirection: 'row',
    backgroundColor: '#1E293B',
    borderRadius: 12,
    padding: 4,
    gap: 4,
  },
  segmentBtn: { flex: 1, paddingVertical: 9, borderRadius: 9, alignItems: 'center' },
  segmentActive: { backgroundColor: '#2563EB' },
  segmentText: { color: '#94A3B8', fontSize: 13, fontWeight: '600' },
  segmentTextActive: { color: '#FFFFFF' },
  filterRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  regionRow: { flexDirection: 'row', gap: 5, flexWrap: 'wrap' },
  regionChip: {
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
  },
  regionChipActive: { borderColor: '#60A5FA', backgroundColor: '#172554' },
  regionText: { color: '#94A3B8', fontSize: 11, fontWeight: '700' },
  regionTextActive: { color: '#BFDBFE' },
  unitToggle: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#1E293B',
  },
  unitToggleText: { color: '#E2E8F0', fontSize: 11, fontWeight: '700' },
  warningCard: {
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#F59E0B',
    backgroundColor: '#1E293B',
    gap: 4,
  },
  warningTitle: { color: '#FDE68A', fontSize: 13, fontWeight: '700' },
  warningText: { color: '#FDE68A', fontSize: 12 },
  tabs: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: '#334155' },
  tab: { flex: 1, paddingVertical: 10, alignItems: 'center', borderBottomWidth: 2, borderBottomColor: 'transparent' },
  tabActive: { borderBottomColor: '#3B82F6' },
  tabText: { color: '#94A3B8', fontSize: 13, fontWeight: '600' },
  tabTextActive: { color: '#F8FAFC' },
  recList: { gap: 10 },
  recCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    padding: 14,
    borderRadius: 14,
    backgroundColor: '#1E293B',
  },
  recName: { color: '#F8FAFC', fontSize: 14, fontWeight: '700' },
  recMeta: { color: '#94A3B8', fontSize: 12, marginTop: 2, lineHeight: 16 },
  betweenText: { color: '#FBBF24', fontSize: 12, fontWeight: '600', marginTop: 4 },
  sizePill: {
    backgroundColor: '#2563EB',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
    minWidth: 74,
    alignItems: 'center',
  },
  sizePillAlpha: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
  sizePillSub: { color: '#DBEAFE', fontSize: 11, fontWeight: '600', marginTop: 1 },
  overrideCard: { backgroundColor: '#1E293B', borderRadius: 14, padding: 14, gap: 10, alignItems: 'center' },
  cardTitle: { color: '#F8FAFC', fontSize: 14, fontWeight: '700' },
  stepperRow: { flexDirection: 'row', alignItems: 'center', gap: 20 },
  stepBtn: { backgroundColor: '#0F172A', borderRadius: 10, paddingHorizontal: 14, paddingVertical: 8 },
  stepBtnText: { color: '#E2E8F0', fontSize: 13, fontWeight: '700' },
  collarReadout: { color: '#F8FAFC', fontSize: 22, fontWeight: '800' },
  resetLink: { color: '#60A5FA', fontSize: 12, fontWeight: '600' },
  chartHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  chartToggleText: { color: '#60A5FA', fontSize: 12, fontWeight: '700' },
  chartCard: {
    backgroundColor: '#1E293B',
    borderRadius: 14,
    padding: 12,
    gap: 4,
  },
  chartRowHead: {
    flexDirection: 'row',
    paddingBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#334155',
  },
  chartHeadText: { color: '#94A3B8', fontSize: 11, fontWeight: '700', textTransform: 'uppercase' },
  chartRow: {
    flexDirection: 'row',
    paddingVertical: 7,
    paddingHorizontal: 6,
    borderRadius: 8,
  },
  chartRowMatched: { backgroundColor: '#172554', borderWidth: 1, borderColor: '#3B82F6' },
  chartCellAlpha: { color: '#F8FAFC', fontSize: 13, fontWeight: '800' },
  chartCell: { color: '#CBD5E1', fontSize: 12, fontWeight: '500' },
  chartCellMatched: { color: '#93C5FD', fontWeight: '700' },
  chartFootnote: { color: '#64748B', fontSize: 11, paddingTop: 6, lineHeight: 15 },
  sectionLabel: { color: '#94A3B8', fontSize: 12, fontWeight: '700', textTransform: 'uppercase', marginTop: 4 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  metricTile: { width: '48%', backgroundColor: '#1E293B', borderRadius: 12, padding: 12, gap: 2 },
  metricLabel: { color: '#94A3B8', fontSize: 12 },
  metricPrimary: { color: '#F8FAFC', fontSize: 16, fontWeight: '800' },
  metricSecondary: { color: '#64748B', fontSize: 11 },
  actionRow: { flexDirection: 'row', gap: 10, marginTop: 6 },
  primaryBtn: { backgroundColor: '#2563EB', borderRadius: 14, paddingVertical: 14, alignItems: 'center' },
  primaryBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  secondaryBtn: {
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#475569',
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
  },
  secondaryBtnText: { color: '#F8FAFC', fontSize: 14, fontWeight: '700' },
});
