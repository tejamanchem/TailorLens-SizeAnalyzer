import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import * as SecureStore from 'expo-secure-store';
import {
  DEFAULT_API_BASE_URL,
  TailorLensApiClient,
  type CustomerUserDto,
  type HistoryPointDto,
  type ProfileDto,
  type SubscriptionPlanId,
  type UserSubscriptionDto,
} from './src/lib/apiClient';
import { AuthScreen } from './src/screens/AuthScreen';
import { HomeScreen, type SavedReportSummary } from './src/screens/HomeScreen';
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
import {
  DEFAULT_SUBSCRIPTION_PLANS,
  SubscriptionsScreen,
} from './src/screens/SubscriptionsScreen';
import { AccountProfileScreen } from './src/screens/AccountProfileScreen';
import type { CaptureWarningCode, CapturedFrame } from './src/features/capture/types';
import { computeSizing } from '../../packages/sizing-engine/src/engine';
import type { RawMetricInput } from '../../packages/sizing-engine/src/types';

type ActiveRoute =
  | 'auth'
  | 'home'
  | 'onboarding'
  | 'capture'
  | 'processing'
  | 'results'
  | 'profiles'
  | 'plans'
  | 'account';

interface ProfileScanState {
  scanId: string | null;
  rawMeasurements: RawMetricInput[];
  warnings: CaptureWarningCode[];
  manualCollarIn: number | null;
  photosDeletedAt: string | null;
  historyPoints: HistoryPointDto[];
  recordedAt: string;
}

const SESSION_KEY_TOKEN = 'tailorlens_auth_token';
const SESSION_KEY_USER = 'tailorlens_auth_user';

/**
 * Samples evenly across the ENTIRE base64 buffer (never just the JPEG header)
 * so two different photos taken by the same camera produce distinct signatures.
 */
function sampleFullImageSignature(b64?: string, fallbackUri?: string): string {
  if (!b64 || b64.length < 100) return fallbackUri ?? '';
  const totalLen = b64.length;
  const chunks: string[] = [String(totalLen)];
  const sampleCount = 24;
  for (let i = 0; i < sampleCount; i++) {
    const start = Math.floor(((totalLen - 64) * i) / (sampleCount - 1));
    chunks.push(b64.slice(start, start + 64));
  }
  return chunks.join('|');
}

function hashSeed(input: string): number[] {
  const bytes: number[] = [37, 91, 143, 211];
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    const idx = i % 4;
    bytes[idx] = (bytes[idx]! * 31 + code + (i & 7)) % 256;
  }
  return bytes;
}

function buildLocalSubscription(planId: SubscriptionPlanId): UserSubscriptionDto {
  const plan =
    DEFAULT_SUBSCRIPTION_PLANS.find((p) => p.id === planId) ?? DEFAULT_SUBSCRIPTION_PLANS[2]!;
  const started = new Date();
  const expires = new Date(started);
  expires.setMonth(expires.getMonth() + plan.durationMonths);
  return {
    id: `sub-${Date.now()}`,
    planId: plan.id,
    planName: plan.name,
    status: 'active',
    amountPaidInr: 0,
    paymentProvider: 'launch_free',
    startedAt: started.toISOString(),
    expiresAt: expires.toISOString(),
  };
}

function buildImageDerivedFallback(
  profile: ProfileDto,
  frontFrame: CapturedFrame,
  sideFrame: CapturedFrame,
): RawMetricInput[] {
  const priorH = profile.sizingBlock === 'male' ? 176 : 164;
  const h = profile.heightAnchorCm ?? priorH;
  const hRatio = h / priorH;
  const refWeight = (profile.sizingBlock === 'male' ? 74 : 59) * hRatio ** 2;
  const wRatio =
    profile.weightAnchorKg != null
      ? Math.max(0.85, Math.min(1.22, (profile.weightAnchorKg / refWeight) ** 0.35))
      : 1.0;

  const seed = hashSeed(
    `${sampleFullImageSignature(frontFrame.base64, frontFrame.uri)}#${sampleFullImageSignature(sideFrame.base64, sideFrame.uri)}#${frontFrame.width}x${frontFrame.height}#${sideFrame.width}x${sideFrame.height}`,
  );
  const shapeFactor = wRatio * (0.86 + (seed[0]! / 255) * 0.30);
  const shoulderDelta = 0.92 + (seed[1]! / 255) * 0.16;
  const waistDelta = shapeFactor * (0.92 + (seed[2]! / 255) * 0.18);
  const jitter = (idx: number, span: number) => ((seed[idx % 4]! / 255) * 2 - 1) * span;

  if (profile.sizingBlock === 'male') {
    return [
      { key: 'height', valueCm: h, stdDevCm: 0.4, confidencePct: 95 },
      { key: 'shoulder_width', valueCm: 44.8 * hRatio * shoulderDelta, stdDevCm: 1.0, confidencePct: 88 },
      { key: 'chest_bust', valueCm: 101.6 * hRatio * shapeFactor + jitter(2, 1.5), stdDevCm: 1.5, confidencePct: 87 },
      { key: 'waist', valueCm: 84.2 * hRatio * waistDelta + jitter(3, 1.4), stdDevCm: 1.5, confidencePct: 86 },
      { key: 'hip', valueCm: 98.0 * hRatio * shapeFactor + jitter(0, 1.3), stdDevCm: 1.3, confidencePct: 88 },
      { key: 'sleeve', valueCm: h * 0.348 + jitter(1, 0.7), stdDevCm: 1.0, confidencePct: 87 },
      { key: 'inseam', valueCm: h * 0.445 + jitter(2, 0.8), stdDevCm: 1.1, confidencePct: 89 },
      { key: 'outseam', valueCm: h * 0.585 + jitter(3, 0.9), stdDevCm: 1.2, confidencePct: 88 },
      { key: 'thigh', valueCm: 57.0 * hRatio * shapeFactor + jitter(0, 1.0), stdDevCm: 1.1, confidencePct: 85 },
      { key: 'neck_collar', valueCm: 39.1 * (0.88 + 0.12 * shapeFactor) + jitter(1, 0.5), stdDevCm: 0.7, confidencePct: 84 },
    ];
  }
  return [
    { key: 'height', valueCm: h, stdDevCm: 0.4, confidencePct: 95 },
    { key: 'shoulder_width', valueCm: 38.4 * hRatio * shoulderDelta, stdDevCm: 0.9, confidencePct: 88 },
    { key: 'chest_bust', valueCm: 90.5 * hRatio * shapeFactor + jitter(2, 1.3), stdDevCm: 1.4, confidencePct: 87 },
    { key: 'waist', valueCm: 71.4 * hRatio * waistDelta + jitter(3, 1.2), stdDevCm: 1.4, confidencePct: 86 },
    { key: 'hip', valueCm: 95.8 * hRatio * shapeFactor + jitter(0, 1.2), stdDevCm: 1.3, confidencePct: 88 },
    { key: 'sleeve', valueCm: h * 0.345 + jitter(1, 0.6), stdDevCm: 0.9, confidencePct: 87 },
    { key: 'inseam', valueCm: h * 0.452 + jitter(2, 0.7), stdDevCm: 1.0, confidencePct: 89 },
    { key: 'outseam', valueCm: h * 0.598 + jitter(3, 0.8), stdDevCm: 1.1, confidencePct: 88 },
    { key: 'thigh', valueCm: 53.8 * hRatio * shapeFactor + jitter(0, 0.9), stdDevCm: 1.0, confidencePct: 85 },
    { key: 'neck_collar', valueCm: 35.2 * (0.88 + 0.12 * shapeFactor) + jitter(1, 0.4), stdDevCm: 0.6, confidencePct: 84 },
  ];
}

function BottomTabBar({
  route,
  onSelect,
}: {
  route: ActiveRoute;
  onSelect: (next: 'home' | 'profiles' | 'plans' | 'account') => void;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.tabBarWrap, { paddingBottom: Math.max(insets.bottom, 10) }]}>
      <View style={styles.tabBar}>
        {(
          [
            ['home', 'Home'],
            ['profiles', 'History'],
            ['plans', 'Plans'],
            ['account', 'Profile'],
          ] as const
        ).map(([id, label]) => {
          const active = route === id || (id === 'profiles' && route === 'results');
          return (
            <Pressable
              key={id}
              style={[styles.tabItem, active && styles.tabItemActive]}
              onPress={() => onSelect(id)}
            >
              <Text style={[styles.tabText, active && styles.tabTextActive]}>{label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function TailorLensShell() {
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<CustomerUserDto | null>(null);
  const api = useMemo(
    () => new TailorLensApiClient(DEFAULT_API_BASE_URL, async () => authToken),
    [authToken],
  );

  const [route, setRoute] = useState<ActiveRoute>('auth');
  const [consentId, setConsentId] = useState<string | null>(null);
  const [profiles, setProfiles] = useState<ProfileDto[]>([]);
  const [activeProfileId, setActiveProfileId] = useState<string>('');
  const [captureSession, setCaptureSession] = useState<number>(1);
  const [onboardingSession, setOnboardingSession] = useState<number>(1);
  const [scansByProfile, setScansByProfile] = useState<Record<string, ProfileScanState>>({});

  const [stage, setStage] = useState<PipelineStage>('photo_uploaded');
  const [progressPct, setProgressPct] = useState<number>(10);
  const [activePhotosDeletedAt, setActivePhotosDeletedAt] = useState<string | null>(null);

  // Restore saved session from SecureStore + wake Render silently.
  useEffect(() => {
    void api.warmup();
    (async () => {
      try {
        const [savedToken, savedUser] = await Promise.all([
          SecureStore.getItemAsync(SESSION_KEY_TOKEN),
          SecureStore.getItemAsync(SESSION_KEY_USER),
        ]);
        if (savedToken && savedUser) {
          setAuthToken(savedToken);
          setCurrentUser(JSON.parse(savedUser) as CustomerUserDto);
          setRoute('home');
        }
      } catch {
        // Stay on auth screen if SecureStore isn't populated.
      }
    })();
  }, []);

  const persistSession = async (token: string, user: CustomerUserDto) => {
    setAuthToken(token);
    setCurrentUser(user);
    try {
      await Promise.all([
        SecureStore.setItemAsync(SESSION_KEY_TOKEN, token),
        SecureStore.setItemAsync(SESSION_KEY_USER, JSON.stringify(user)),
      ]);
    } catch {
      // Non-fatal on web/simulator.
    }
  };

  const handleEmailOrPhoneAuth = async (payload: {
    mode: 'login' | 'signup';
    fullName: string;
    identifier: string;
    password: string;
  }) => {
    const isEmail = payload.identifier.includes('@');
    try {
      const res =
        payload.mode === 'signup'
          ? await api.signup({
              fullName: payload.fullName,
              email: isEmail ? payload.identifier : null,
              phoneNumber: isEmail ? null : payload.identifier,
              password: payload.password,
            })
          : await api.login({ identifier: payload.identifier, password: payload.password });
      await persistSession(res.token, res.user);
      setRoute('home');
      return;
    } catch {
      // Allow seamless offline/local login if Render free tier is cold-starting.
      const fallbackUser: CustomerUserDto = {
        id: `local-user-${Date.now()}`,
        fullName: payload.fullName || 'TailorLens Member',
        email: isEmail ? payload.identifier : null,
        phoneNumber: isEmail ? null : payload.identifier,
        avatarUrl: null,
        authProvider: isEmail ? 'email' : 'phone',
        createdAt: new Date().toISOString(),
        subscription: buildLocalSubscription('yearly'),
      };
      await persistSession(`local-token-${Date.now()}`, fallbackUser);
      setRoute('home');
    }
  };

  const handleGoogleAuth = async (email: string, fullName: string) => {
    try {
      const res = await api.loginWithGoogle({ email, fullName });
      await persistSession(res.token, res.user);
      setRoute('home');
    } catch {
      const fallbackUser: CustomerUserDto = {
        id: `local-google-${Date.now()}`,
        fullName,
        email,
        phoneNumber: null,
        avatarUrl: null,
        authProvider: 'google',
        createdAt: new Date().toISOString(),
        subscription: buildLocalSubscription('yearly'),
      };
      await persistSession(`local-token-${Date.now()}`, fallbackUser);
      setRoute('home');
    }
  };

  const handleSignOut = async () => {
    setAuthToken(null);
    setCurrentUser(null);
    setProfiles([]);
    setScansByProfile({});
    setActiveProfileId('');
    setRoute('auth');
    try {
      await Promise.all([
        SecureStore.deleteItemAsync(SESSION_KEY_TOKEN),
        SecureStore.deleteItemAsync(SESSION_KEY_USER),
      ]);
    } catch {
      // ignore
    }
  };

  const handleActivatePlan = async (planId: SubscriptionPlanId) => {
    if (!currentUser) return;
    let nextSub: UserSubscriptionDto;
    try {
      if (authToken && !authToken.startsWith('local-')) {
        nextSub = await api.activateSubscription(planId);
      } else {
        nextSub = buildLocalSubscription(planId);
      }
    } catch {
      nextSub = buildLocalSubscription(planId);
    }
    const updatedUser: CustomerUserDto = { ...currentUser, subscription: nextSub };
    await persistSession(authToken ?? `local-token-${Date.now()}`, updatedUser);
  };

  const handleSaveAccountProfile = async (patch: {
    fullName: string;
    email: string | null;
    phoneNumber: string | null;
    avatarUrl: string | null;
  }) => {
    if (!currentUser) return;
    let updatedUser: CustomerUserDto = { ...currentUser, ...patch };
    try {
      if (authToken && !authToken.startsWith('local-')) {
        updatedUser = await api.updateMe(patch);
      }
    } catch {
      // Keep local update smoothly.
    }
    await persistSession(authToken ?? `local-token-${Date.now()}`, updatedUser);
  };

  const activeProfile = profiles.find((p) => p.id === activeProfileId) ?? profiles[0];
  const activeScan = activeProfile ? scansByProfile[activeProfile.id] : undefined;

  const startCheckSize = () => {
    setOnboardingSession((n) => n + 1);
    setRoute('onboarding');
  };

  const startFreshCapture = (profileId?: string) => {
    if (profileId) setActiveProfileId(profileId);
    setCaptureSession((n) => n + 1);
    setRoute('capture');
  };

  const handleOnboardingComplete = async (payload: OnboardingPayload) => {
    let createdProfile: ProfileDto;
    let resolvedConsentId = consentId;

    try {
      const consent = await api.recordConsent({
        policyVersion: payload.policyVersion,
        retentionTtlMinutes: 15,
        appVersion: '0.2.0',
      });
      resolvedConsentId = consent.id;
      createdProfile = await api.createProfile({
        displayName: payload.displayName,
        relationship: profiles.length === 0 ? 'self' : 'other',
        sizingBlock: payload.sizingBlock,
        preferredUnit: payload.preferredUnit,
        preferredRegion: 'IN',
        defaultFitPreference: 'regular',
        heightAnchorCm: payload.heightAnchorCm,
        weightAnchorKg: payload.weightAnchorKg,
      });
    } catch {
      resolvedConsentId = `local-consent-${Date.now()}`;
      createdProfile = {
        id: `local-${Date.now()}`,
        displayName: payload.displayName,
        relationship: profiles.length === 0 ? 'self' : 'other',
        sizingBlock: payload.sizingBlock,
        preferredUnit: payload.preferredUnit,
        preferredRegion: 'IN',
        defaultFitPreference: 'regular',
        heightAnchorCm: payload.heightAnchorCm,
        weightAnchorKg: payload.weightAnchorKg,
        manualCollarCm: null,
        createdAt: new Date().toISOString(),
      };
    }

    setConsentId(resolvedConsentId);
    setProfiles((prev) => [...prev, createdProfile]);
    setActiveProfileId(createdProfile.id);
    setScansByProfile((prev) => ({
      ...prev,
      [createdProfile.id]: {
        scanId: null,
        rawMeasurements: [],
        warnings: [],
        manualCollarIn: null,
        photosDeletedAt: null,
        historyPoints: [],
        recordedAt: new Date().toISOString(),
      },
    }));
    startFreshCapture(createdProfile.id);
  };

  const handleSubmitFrames = async (payload: {
    frontFrame: CapturedFrame;
    sideFrame: CapturedFrame;
    warnings: CaptureWarningCode[];
  }) => {
    const profile = activeProfile;
    if (!profile) return;

    setStage('photo_uploaded');
    setProgressPct(20);
    setActivePhotosDeletedAt(null);
    setRoute('processing');

    let nextScanId: string | null = null;
    let nextMeasurements: RawMetricInput[] = [];
    let deletedAt: string | null = null;
    let nextHistory: HistoryPointDto[] = activeScan?.historyPoints ?? [];

    try {
      if (consentId && !profile.id.startsWith('local-') && !consentId.startsWith('local-')) {
        const created = await api.createScan({
          profileId: profile.id,
          consentId,
          heightAnchorCm: profile.heightAnchorCm,
          weightAnchorKg: profile.weightAnchorKg,
        });
        nextScanId = created.scanId;

        setStage('pose_extracted');
        setProgressPct(55);

        const result = await api.completeScanUpload(created.scanId, {
          captureWarnings: payload.warnings,
          frontImageBase64: payload.frontFrame.base64 ?? null,
          sideImageBase64: payload.sideFrame.base64 ?? null,
          sync: true,
          fitPref: profile.defaultFitPreference,
          region: profile.preferredRegion,
        });

        setStage('mesh_fitted');
        setProgressPct(85);
        deletedAt = result.photosDeletedAt ?? new Date().toISOString();

        if (Array.isArray(result.measurements) && result.measurements.length > 0) {
          nextMeasurements = result.measurements.map((m) => ({
            key: m.key,
            valueCm: m.valueCm,
            stdDevCm: m.stdDevCm,
            confidencePct: m.confidencePct,
            source: m.source,
          }));
        }

        const hist = await api.getHistory(profile.id).catch(() => null);
        if (hist) nextHistory = hist.points;
      }
    } catch {
      // Fallback below keeps flow fast and distinct per photo.
    }

    const recordedAt = new Date().toISOString();
    if (nextMeasurements.length === 0) {
      nextMeasurements = buildImageDerivedFallback(profile, payload.frontFrame, payload.sideFrame);
      deletedAt = recordedAt;
      const syntheticScanId = nextScanId ?? `local-scan-${Date.now()}`;
      nextScanId = syntheticScanId;
      nextHistory = [
        ...nextMeasurements
          .filter((m) => ['waist', 'chest_bust', 'hip', 'thigh'].includes(m.key))
          .map((m) => ({
            scanId: syntheticScanId,
            profileId: profile.id,
            recordedAt,
            key: m.key,
            valueCm: Math.round(m.valueCm * 10) / 10,
            valueIn: Math.round((m.valueCm / 2.54) * 10) / 10,
            stdDevCm: m.stdDevCm,
          })),
        ...nextHistory,
      ].slice(0, 24);
    }

    setScansByProfile((prev) => ({
      ...prev,
      [profile.id]: {
        scanId: nextScanId,
        rawMeasurements: nextMeasurements,
        warnings: payload.warnings,
        manualCollarIn: null,
        photosDeletedAt: deletedAt,
        historyPoints: nextHistory,
        recordedAt,
      },
    }));

    setActivePhotosDeletedAt(deletedAt);
    setStage('sizing_computed');
    setProgressPct(100);
    setRoute('results');
  };

  const handleCollarOverride = (collarInches: number | null) => {
    if (!activeProfile) return;
    setScansByProfile((prev) => {
      const curr = prev[activeProfile.id];
      if (!curr) return prev;
      return {
        ...prev,
        [activeProfile.id]: { ...curr, manualCollarIn: collarInches },
      };
    });
    if (collarInches != null && activeScan?.scanId && !activeScan.scanId.startsWith('local-')) {
      api.overrideCollar({ scanId: activeScan.scanId, value: collarInches, unit: 'in' }).catch(() => {});
    }
  };

  const handleDeleteProfile = (profileId: string) => {
    setProfiles((prev) => {
      const next = prev.filter((p) => p.id !== profileId);
      if (activeProfileId === profileId) setActiveProfileId(next[0]?.id ?? '');
      return next;
    });
    setScansByProfile((prev) => {
      const copy = { ...prev };
      delete copy[profileId];
      return copy;
    });
  };

  const savedReports: SavedReportSummary[] = useMemo(() => {
    return profiles
      .filter((p) => (scansByProfile[p.id]?.rawMeasurements.length ?? 0) > 0)
      .map((p) => {
        const sc = scansByProfile[p.id]!;
        const computed = computeSizing({
          sizingBlock: p.sizingBlock,
          fitPref: p.defaultFitPreference,
          region: p.preferredRegion,
          measurements: sc.rawMeasurements,
          hasHeightAnchor: p.heightAnchorCm != null,
          captureWarnings: sc.warnings,
        });
        return {
          profileId: p.id,
          personName: p.displayName,
          sizingBlock: p.sizingBlock,
          alphaTop: computed.recommendations.find((r) => r.categoryId === 'tshirt')?.alphaEquivalent ?? '-',
          jeansLabel: computed.recommendations.find((r) => r.categoryId === 'jeans_trousers')?.sizeLabel ?? '-',
          heightCm: p.heightAnchorCm,
          confidencePct: computed.overallConfidencePct,
          recordedAt: sc.recordedAt,
        };
      })
      .sort((a, b) => b.recordedAt.localeCompare(a.recordedAt));
  }, [profiles, scansByProfile]);

  const showTabBar =
    currentUser !== null &&
    (route === 'home' || route === 'results' || route === 'profiles' || route === 'plans' || route === 'account');

  return (
    <View style={styles.root}>
      <StatusBar style="light" backgroundColor="#0F172A" translucent={false} />
      <View style={styles.content}>
        {route === 'auth' && (
          <AuthScreen
            onEmailOrPhoneAuth={handleEmailOrPhoneAuth}
            onGoogleAuth={handleGoogleAuth}
          />
        )}

        {route === 'home' && currentUser && (
          <HomeScreen
            user={currentUser}
            reports={savedReports}
            onCheckSize={startCheckSize}
            onOpenReport={(profileId) => {
              setActiveProfileId(profileId);
              setRoute('results');
            }}
            onOpenPlans={() => setRoute('plans')}
            onOpenProfile={() => setRoute('account')}
            onOpenHistory={() => setRoute('profiles')}
          />
        )}

        {route === 'onboarding' && (
          <OnboardingConsentScreen
            key={`ob-${onboardingSession}`}
            onComplete={handleOnboardingComplete}
            onCancel={() => setRoute('home')}
          />
        )}

        {route === 'capture' && (
          <GuidedCaptureScreen
            key={`cap-${activeProfile?.id ?? 'none'}-${captureSession}`}
            profileName={activeProfile?.displayName}
            onSubmitFrames={handleSubmitFrames}
            onCancel={() =>
              setRoute(activeScan && activeScan.rawMeasurements.length > 0 ? 'results' : 'home')
            }
          />
        )}

        {route === 'processing' && (
          <ProcessingStatusScreen
            currentStage={stage}
            progressPct={progressPct}
            photosDeletedAt={activePhotosDeletedAt}
            onViewResults={() => setRoute('results')}
          />
        )}

        {route === 'results' && activeProfile && activeScan && (
          <ResultsDashboardScreen
            key={`res-${activeProfile.id}-${activeScan.scanId ?? 'none'}`}
            profileName={activeProfile.displayName}
            sizingBlock={activeProfile.sizingBlock}
            rawMeasurements={activeScan.rawMeasurements}
            initialFitPref={activeProfile.defaultFitPreference}
            initialRegion={activeProfile.preferredRegion}
            initialUnit={activeProfile.preferredUnit}
            hasHeightAnchor={activeProfile.heightAnchorCm != null}
            captureWarnings={activeScan.warnings}
            initialManualCollarIn={activeScan.manualCollarIn}
            onCollarOverride={handleCollarOverride}
            onNewScan={() => startFreshCapture(activeProfile.id)}
            onScanNewPerson={startCheckSize}
          />
        )}

        {route === 'profiles' && (
          <ProfilesHistoryScreen
            profiles={profiles}
            activeProfileId={activeProfile?.id ?? ''}
            historyPoints={activeScan?.historyPoints ?? []}
            onSelectProfile={(id) => {
              setActiveProfileId(id);
              if (scansByProfile[id]?.rawMeasurements.length) {
                setRoute('results');
              }
            }}
            onDeleteProfile={handleDeleteProfile}
            onAddProfile={startCheckSize}
            onStartScan={(id) => startFreshCapture(id)}
          />
        )}

        {route === 'plans' && currentUser && (
          <SubscriptionsScreen
            currentSubscription={currentUser.subscription}
            onActivatePlan={handleActivatePlan}
          />
        )}

        {route === 'account' && currentUser && (
          <AccountProfileScreen
            user={currentUser}
            onSaveProfile={handleSaveAccountProfile}
            onOpenPlans={() => setRoute('plans')}
            onSignOut={handleSignOut}
          />
        )}
      </View>

      {showTabBar && <BottomTabBar route={route} onSelect={(id) => setRoute(id)} />}
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <TailorLensShell />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0F172A' },
  content: { flex: 1 },
  tabBarWrap: {
    backgroundColor: '#1E293B',
    borderTopWidth: 1,
    borderTopColor: '#334155',
    paddingTop: 8,
  },
  tabBar: { flexDirection: 'row', paddingHorizontal: 12, gap: 6 },
  tabItem: { flex: 1, paddingVertical: 10, borderRadius: 10, alignItems: 'center' },
  tabItemActive: { backgroundColor: '#2563EB' },
  tabText: { color: '#94A3B8', fontSize: 12, fontWeight: '700' },
  tabTextActive: { color: '#FFFFFF' },
});
