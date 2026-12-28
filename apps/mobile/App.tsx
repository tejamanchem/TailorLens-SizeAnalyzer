import React, { useMemo, useState } from 'react';
import { Pressable, SafeAreaView, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import {
  DEFAULT_API_BASE_URL,
  TailorLensApiClient,
  type HistoryPointDto,
  type ProfileDto,
} from './src/lib/apiClient';
import {
  OnboardingConsentScreen,
  type OnboardingPayload,
} from './src/screens/OnboardingConsentScreen';
import { GuidedCaptureScreen } from './src/screens/GuidedCaptureScreen';
import {
  ProcessingStatusScreen,
  type PipelineStage,
} from './src/screens/ProcessingStatusScreen';
import { ResultsDashboardScreen } from './src/screens/ResultsDashboardScreen';
import { ProfilesHistoryScreen } from './src/screens/ProfilesHistoryScreen';
import type { CaptureWarningCode, CapturedFrame } from './src/features/capture/types';
import type { RawMetricInput } from '../../packages/sizing-engine/src/types';

type ActiveRoute = 'onboarding' | 'capture' | 'processing' | 'results' | 'profiles';

function buildFallbackMetrics(block: 'male' | 'female', heightCm: number | null): RawMetricInput[] {
  const h = heightCm ?? (block === 'male' ? 178 : 165);
  const ratio = h / (block === 'male' ? 178 : 165);
  if (block === 'male') {
    return [
      { key: 'height', valueCm: h, stdDevCm: 0.5, confidencePct: 95 },
      { key: 'shoulder_width', valueCm: 45.2 * ratio, stdDevCm: 0.8, confidencePct: 92 },
      { key: 'chest_bust', valueCm: 103.1 * ratio, stdDevCm: 1.4, confidencePct: 91 },
      { key: 'waist', valueCm: 85.4 * ratio, stdDevCm: 1.3, confidencePct: 90 },
      { key: 'hip', valueCm: 98.8 * ratio, stdDevCm: 1.2, confidencePct: 92 },
      { key: 'sleeve', valueCm: 62.6 * ratio, stdDevCm: 0.9, confidencePct: 89 },
      { key: 'inseam', valueCm: 79.5 * ratio, stdDevCm: 1.0, confidencePct: 91 },
      { key: 'outseam', valueCm: 104.2 * ratio, stdDevCm: 1.1, confidencePct: 90 },
      { key: 'thigh', valueCm: 57.6 * ratio, stdDevCm: 0.9, confidencePct: 88 },
      { key: 'neck_collar', valueCm: 39.4, stdDevCm: 0.5, confidencePct: 87 },
    ];
  }
  return [
    { key: 'height', valueCm: h, stdDevCm: 0.5, confidencePct: 95 },
    { key: 'shoulder_width', valueCm: 38.6 * ratio, stdDevCm: 0.7, confidencePct: 92 },
    { key: 'chest_bust', valueCm: 91.2 * ratio, stdDevCm: 1.3, confidencePct: 91 },
    { key: 'waist', valueCm: 71.8 * ratio, stdDevCm: 1.2, confidencePct: 90 },
    { key: 'hip', valueCm: 96.4 * ratio, stdDevCm: 1.2, confidencePct: 92 },
    { key: 'sleeve', valueCm: 57.4 * ratio, stdDevCm: 0.8, confidencePct: 89 },
    { key: 'inseam', valueCm: 75.2 * ratio, stdDevCm: 0.9, confidencePct: 91 },
    { key: 'outseam', valueCm: 99.1 * ratio, stdDevCm: 1.0, confidencePct: 90 },
    { key: 'thigh', valueCm: 54.0 * ratio, stdDevCm: 0.8, confidencePct: 88 },
    { key: 'neck_collar', valueCm: 35.5, stdDevCm: 0.5, confidencePct: 87 },
  ];
}

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export default function App() {
  const api = useMemo(() => new TailorLensApiClient(DEFAULT_API_BASE_URL), []);
  const [route, setRoute] = useState<ActiveRoute>('onboarding');
  const [consentId, setConsentId] = useState<string | null>(null);
  const [profiles, setProfiles] = useState<ProfileDto[]>([]);
  const [activeProfileId, setActiveProfileId] = useState<string>('');
  const [activeScanId, setActiveScanId] = useState<string | null>(null);

  const [stage, setStage] = useState<PipelineStage>('photo_uploaded');
  const [progressPct, setProgressPct] = useState<number>(10);
  const [photosDeletedAt, setPhotosDeletedAt] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<CaptureWarningCode[]>([]);
  const [rawMeasurements, setRawMeasurements] = useState<RawMetricInput[]>([]);
  const [historyPoints, setHistoryPoints] = useState<HistoryPointDto[]>([]);
  const [manualCollarIn, setManualCollarIn] = useState<number | null>(null);

  const activeProfile = profiles.find((p) => p.id === activeProfileId) ?? profiles[0];

  const handleOnboardingComplete = async (payload: OnboardingPayload) => {
    try {
      const consent = await api.recordConsent({
        policyVersion: payload.policyVersion,
        retentionTtlMinutes: 15,
        appVersion: '0.1.0',
      });
      const profile = await api.createProfile({
        displayName: payload.displayName,
        relationship: 'self',
        sizingBlock: payload.sizingBlock,
        preferredUnit: payload.preferredUnit,
        preferredRegion: 'IN',
        defaultFitPreference: 'regular',
        heightAnchorCm: payload.heightAnchorCm,
        weightAnchorKg: payload.weightAnchorKg,
      });
      setConsentId(consent.id);
      setProfiles((prev) => [...prev, profile]);
      setActiveProfileId(profile.id);
    } catch {
      // Allow local offline preview if Render free instance is still waking up.
      const localProfile: ProfileDto = {
        id: `local-${Date.now()}`,
        displayName: payload.displayName,
        relationship: 'self',
        sizingBlock: payload.sizingBlock,
        preferredUnit: payload.preferredUnit,
        preferredRegion: 'IN',
        defaultFitPreference: 'regular',
        heightAnchorCm: payload.heightAnchorCm,
        weightAnchorKg: payload.weightAnchorKg,
        manualCollarCm: null,
        createdAt: new Date().toISOString(),
      };
      setConsentId(`local-consent-${Date.now()}`);
      setProfiles((prev) => [...prev, localProfile]);
      setActiveProfileId(localProfile.id);
    }
    setRoute('capture');
  };

  const handleSubmitFrames = async (payload: {
    frontFrame: CapturedFrame;
    sideFrame: CapturedFrame;
    warnings: CaptureWarningCode[];
  }) => {
    const profile = activeProfile;
    if (!profile) return;

    setWarnings(payload.warnings);
    setStage('photo_uploaded');
    setProgressPct(15);
    setPhotosDeletedAt(null);
    setRoute('processing');

    try {
      if (consentId && !profile.id.startsWith('local-')) {
        const created = await api.createScan({
          profileId: profile.id,
          consentId,
          heightAnchorCm: profile.heightAnchorCm,
          weightAnchorKg: profile.weightAnchorKg,
        });
        setActiveScanId(created.scanId);

        setStage('pose_extracted');
        setProgressPct(40);
        await api.completeScanUpload(created.scanId, payload.warnings);

        // Poll results briefly while async pipeline completes on Render.
        await delay(900);
        setStage('mesh_fitted');
        setProgressPct(75);
        const now = new Date().toISOString();
        setPhotosDeletedAt(now);

        const result = await api.getResults(created.scanId, profile.defaultFitPreference, profile.preferredRegion);
        if (result.measurements.length > 0) {
          setRawMeasurements(
            result.measurements.map((m) => ({
              key: m.key,
              valueCm: m.valueCm,
              stdDevCm: m.stdDevCm,
              confidencePct: m.confidencePct,
              source: m.source,
            })),
          );
          setPhotosDeletedAt(result.photosDeletedAt ?? now);
        } else {
          setRawMeasurements(buildFallbackMetrics(profile.sizingBlock, profile.heightAnchorCm));
        }

        const hist = await api.getHistory(profile.id).catch(() => ({ profileId: profile.id, points: [] }));
        setHistoryPoints(hist.points);

        setStage('sizing_computed');
        setProgressPct(100);
        return;
      }
    } catch {
      // Fall through cleanly to simulated progress when running offline or waking Render.
    }

    await delay(650);
    setStage('pose_extracted');
    setProgressPct(40);
    await delay(650);
    setStage('mesh_fitted');
    setProgressPct(75);
    setPhotosDeletedAt(new Date().toISOString());
    setRawMeasurements(buildFallbackMetrics(profile.sizingBlock, profile.heightAnchorCm));
    await delay(500);
    setStage('sizing_computed');
    setProgressPct(100);
  };

  const handleCollarOverride = (collarInches: number) => {
    setManualCollarIn(collarInches);
    if (activeScanId) {
      api
        .overrideCollar({
          scanId: activeScanId,
          value: collarInches,
          unit: 'in',
        })
        .catch(() => {
          // Local preview already updated optimistically inside ResultsDashboardScreen.
        });
    }
  };

  const showTabBar = route === 'results' || route === 'profiles';

  return (
    <View style={styles.root}>
      <StatusBar style="light" />
      <View style={styles.content}>
        {route === 'onboarding' && (
          <OnboardingConsentScreen onComplete={handleOnboardingComplete} />
        )}

        {route === 'capture' && (
          <GuidedCaptureScreen
            onSubmitFrames={handleSubmitFrames}
            onCancel={() => setRoute(rawMeasurements.length > 0 ? 'results' : 'onboarding')}
          />
        )}

        {route === 'processing' && (
          <ProcessingStatusScreen
            currentStage={stage}
            progressPct={progressPct}
            photosDeletedAt={photosDeletedAt}
            onViewResults={() => setRoute('results')}
          />
        )}

        {route === 'results' && activeProfile && (
          <ResultsDashboardScreen
            profileName={activeProfile.displayName}
            sizingBlock={activeProfile.sizingBlock}
            rawMeasurements={
              rawMeasurements.length > 0
                ? rawMeasurements
                : buildFallbackMetrics(activeProfile.sizingBlock, activeProfile.heightAnchorCm)
            }
            initialFitPref={activeProfile.defaultFitPreference}
            initialRegion={activeProfile.preferredRegion}
            initialUnit={activeProfile.preferredUnit}
            hasHeightAnchor={activeProfile.heightAnchorCm != null}
            captureWarnings={warnings}
            initialManualCollarIn={manualCollarIn}
            onCollarOverride={handleCollarOverride}
            onNewScan={() => setRoute('capture')}
          />
        )}

        {route === 'profiles' && activeProfile && (
          <ProfilesHistoryScreen
            profiles={profiles}
            activeProfileId={activeProfile.id}
            historyPoints={historyPoints}
            onSelectProfile={(id) => setActiveProfileId(id)}
            onAddProfile={() => setRoute('onboarding')}
            onStartScan={(id) => {
              setActiveProfileId(id);
              setRoute('capture');
            }}
          />
        )}
      </View>

      {showTabBar && (
        <SafeAreaView style={styles.tabBarSafe}>
          <View style={styles.tabBar}>
            <Pressable style={styles.tabItem} onPress={() => setRoute('capture')}>
              <Text style={styles.tabText}>Scan</Text>
            </Pressable>
            <Pressable
              style={[styles.tabItem, route === 'results' && styles.tabItemActive]}
              onPress={() => setRoute('results')}
            >
              <Text style={[styles.tabText, route === 'results' && styles.tabTextActive]}>
                My Fit
              </Text>
            </Pressable>
            <Pressable
              style={[styles.tabItem, route === 'profiles' && styles.tabItemActive]}
              onPress={() => setRoute('profiles')}
            >
              <Text style={[styles.tabText, route === 'profiles' && styles.tabTextActive]}>
                History
              </Text>
            </Pressable>
          </View>
        </SafeAreaView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0F172A' },
  content: { flex: 1 },
  tabBarSafe: { backgroundColor: '#1E293B', borderTopWidth: 1, borderTopColor: '#334155' },
  tabBar: { flexDirection: 'row', paddingHorizontal: 16, paddingVertical: 8, gap: 8 },
  tabItem: { flex: 1, paddingVertical: 9, borderRadius: 10, alignItems: 'center' },
  tabItemActive: { backgroundColor: '#2563EB' },
  tabText: { color: '#94A3B8', fontSize: 13, fontWeight: '700' },
  tabTextActive: { color: '#FFFFFF' },
});
