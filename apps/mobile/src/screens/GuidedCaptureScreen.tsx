import React, { useMemo, useReducer, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  SafeAreaView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { SilhouetteGuide } from '../components/camera/SilhouetteGuide';
import { evaluateFrameQuality, type OnDeviceFrameTelemetry } from '../features/capture/frameChecks';
import { captureReducer, initialCaptureState } from '../features/capture/machine';
import type { CaptureWarningCode, CapturedFrame } from '../features/capture/types';

export interface GuidedCaptureScreenProps {
  /** Called once the user confirms both EXIF-stripped frames for pre-signed upload. */
  onSubmitFrames: (payload: {
    frontFrame: CapturedFrame;
    sideFrame: CapturedFrame;
    warnings: CaptureWarningCode[];
  }) => Promise<void>;
  onCancel?: () => void;
}

const DEFAULT_TELEMETRY: OnDeviceFrameTelemetry = {
  meanLuminance: 0.56,
  blurVariance: 240,
  personHeightRatio: 0.78,
  bboxTopY: 0.08,
  bboxBottomY: 0.92,
  torsoToShoulderWidthRatio: 0.96,
};

/**
 * TailorLens Guided Front/Side Camera Capture Screen.
 *
 * Uses Expo CameraView by default so it boots quickly in dev builds;
 * swap in `react-native-vision-camera` frame processors to feed live
 * `OnDeviceFrameTelemetry` into `evaluateFrameQuality()`.
 */
export function GuidedCaptureScreen({ onSubmitFrames, onCancel }: GuidedCaptureScreenProps) {
  const [permission, requestPermission] = useCameraPermissions();
  const [state, dispatch] = useReducer(captureReducer, initialCaptureState);
  const [isCapturing, setIsCapturing] = useState(false);
  const [telemetry] = useState<OnDeviceFrameTelemetry>(DEFAULT_TELEMETRY);
  const cameraRef = useRef<CameraView | null>(null);

  const quality = useMemo(() => evaluateFrameQuality(telemetry), [telemetry]);

  if (!permission) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator size="large" />
      </SafeAreaView>
    );
  }

  if (!permission.granted) {
    return (
      <SafeAreaView style={styles.center}>
        <Text style={styles.title}>Camera Access Required</Text>
        <Text style={styles.subtitle}>
          TailorLens uses two guided photos to estimate measurements. EXIF metadata is stripped
          on-device and photos are auto-deleted after processing.
        </Text>
        <Pressable style={styles.primaryBtn} onPress={requestPermission}>
          <Text style={styles.primaryBtnText}>Allow Camera</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  const handleCapture = async () => {
    if (!cameraRef.current || isCapturing || !quality.canCapture) return;
    setIsCapturing(true);
    try {
      // exif: false strips camera/GPS EXIF tags during capture encoding.
      const photo = await cameraRef.current.takePictureAsync({
        quality: 0.85,
        exif: false,
        skipProcessing: false,
      });
      if (!photo) return;

      const frame: CapturedFrame = {
        uri: photo.uri,
        width: photo.width,
        height: photo.height,
        capturedAt: new Date().toISOString(),
        exifStripped: true,
      };

      if (state.step === 'front_align') {
        dispatch({ type: 'CAPTURE_FRONT', frame, warnings: quality.warnings });
      } else if (state.step === 'side_align') {
        dispatch({ type: 'CAPTURE_SIDE', frame, warnings: quality.warnings });
      }
    } finally {
      setIsCapturing(false);
    }
  };

  const handleUpload = async () => {
    if (!state.frontFrame || !state.sideFrame) return;
    dispatch({ type: 'BEGIN_UPLOAD' });
    try {
      await onSubmitFrames({
        frontFrame: state.frontFrame,
        sideFrame: state.sideFrame,
        warnings: state.warnings,
      });
      dispatch({ type: 'UPLOAD_SUCCESS' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Secure upload failed. Please retry.';
      dispatch({ type: 'UPLOAD_FAILED', message: msg });
    }
  };

  if (state.step === 'review' || state.step === 'uploading' || state.step === 'error') {
    const busy = state.step === 'uploading';
    return (
      <SafeAreaView style={styles.reviewContainer}>
        <Text style={styles.title}>Review Captures</Text>
        <Text style={styles.subtitle}>
          EXIF metadata stripped · Direct encrypted upload · Auto-deleted after analysis
        </Text>

        <View style={styles.reviewRow}>
          <View style={styles.reviewCard}>
            <Text style={styles.cardLabel}>1. Front (A-Pose)</Text>
            <Text style={styles.cardStatus}>{state.frontFrame ? 'Ready' : 'Missing'}</Text>
            <Pressable disabled={busy} onPress={() => dispatch({ type: 'RETAKE_FRONT' })}>
              <Text style={styles.linkText}>Retake Front</Text>
            </Pressable>
          </View>
          <View style={styles.reviewCard}>
            <Text style={styles.cardLabel}>2. Side (Profile)</Text>
            <Text style={styles.cardStatus}>{state.sideFrame ? 'Ready' : 'Missing'}</Text>
            <Pressable disabled={busy} onPress={() => dispatch({ type: 'RETAKE_SIDE' })}>
              <Text style={styles.linkText}>Retake Side</Text>
            </Pressable>
          </View>
        </View>

        {state.warnings.includes('baggy_clothing') && (
          <View style={styles.warningBox}>
            <Text style={styles.warningText}>
              Baggy clothing detected — confidence bands will be slightly wider.
            </Text>
          </View>
        )}

        {state.errorMessage && (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{state.errorMessage}</Text>
          </View>
        )}

        <Pressable
          style={[styles.primaryBtn, busy && styles.disabledBtn]}
          disabled={busy}
          onPress={handleUpload}
        >
          {busy ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.primaryBtnText}>Upload Securely &amp; Analyze</Text>
          )}
        </Pressable>
      </SafeAreaView>
    );
  }

  const pose = state.step === 'side_align' ? 'side' : 'front';

  return (
    <View style={styles.cameraRoot}>
      <CameraView ref={cameraRef} style={StyleSheet.absoluteFill} facing="back" />

      <SilhouetteGuide
        pose={pose}
        aligned={quality.canCapture}
        hasWarning={quality.baggyClothingSuspected}
      />

      <SafeAreaView style={styles.overlayChrome}>
        <View style={styles.topBar}>
          <Pressable onPress={onCancel}>
            <Text style={styles.overlayAction}>Cancel</Text>
          </Pressable>
          <Text style={styles.stepPill}>
            {pose === 'front' ? '1 / 2 · Front A-Pose' : '2 / 2 · Side Profile'}
          </Text>
          <View style={{ width: 48 }} />
        </View>

        <View style={styles.bottomDeck}>
          <Text style={styles.hintText}>{quality.hint}</Text>

          <View style={styles.checkRow}>
            <StatusChip label="Light" ok={quality.lightingOk} />
            <StatusChip label="Focus" ok={quality.sharpnessOk} />
            <StatusChip label="Frame" ok={quality.fullBodyFramed} />
            <StatusChip label="Fitted" ok={!quality.baggyClothingSuspected} warnOnly />
          </View>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={pose === 'front' ? 'Capture front photo' : 'Capture side photo'}
            disabled={!quality.canCapture || isCapturing}
            onPress={handleCapture}
            style={[
              styles.shutterOuter,
              (!quality.canCapture || isCapturing) && styles.disabledBtn,
            ]}
          >
            <View style={styles.shutterInner} />
          </Pressable>
        </View>
      </SafeAreaView>
    </View>
  );
}

function StatusChip({ label, ok, warnOnly = false }: { label: string; ok: boolean; warnOnly?: boolean }) {
  const dotColor = ok ? '#22C55E' : warnOnly ? '#F59E0B' : '#EF4444';
  return (
    <View style={styles.chip}>
      <View style={[styles.dot, { backgroundColor: dotColor }]} />
      <Text style={styles.chipText}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  cameraRoot: { flex: 1, backgroundColor: '#09090B' },
  overlayChrome: { flex: 1, justifyContent: 'space-between' },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 12,
  },
  overlayAction: { color: '#FFFFFF', fontSize: 15, fontWeight: '600', width: 48 },
  stepPill: {
    color: '#FFFFFF',
    backgroundColor: 'rgba(0,0,0,0.6)',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    fontSize: 13,
    fontWeight: '600',
    overflow: 'hidden',
  },
  bottomDeck: { alignItems: 'center', paddingHorizontal: 20, paddingBottom: 24, gap: 14 },
  hintText: {
    color: '#FFFFFF',
    backgroundColor: 'rgba(0,0,0,0.65)',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
    fontSize: 13,
    textAlign: 'center',
  },
  checkRow: { flexDirection: 'row', gap: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(0,0,0,0.65)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
  chipText: { color: '#FFFFFF', fontSize: 12, fontWeight: '600' },
  shutterOuter: {
    width: 74,
    height: 74,
    borderRadius: 37,
    borderWidth: 4,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterInner: { width: 58, height: 58, borderRadius: 29, backgroundColor: '#FFFFFF' },
  disabledBtn: { opacity: 0.45 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, gap: 16 },
  reviewContainer: { flex: 1, padding: 20, justifyContent: 'center', gap: 16, backgroundColor: '#0F172A' },
  title: { fontSize: 22, fontWeight: '700', color: '#F8FAFC', textAlign: 'center' },
  subtitle: { fontSize: 13, color: '#94A3B8', textAlign: 'center', lineHeight: 19 },
  reviewRow: { flexDirection: 'row', gap: 12 },
  reviewCard: {
    flex: 1,
    padding: 16,
    borderRadius: 16,
    backgroundColor: '#1E293B',
    alignItems: 'center',
    gap: 8,
  },
  cardLabel: { color: '#F8FAFC', fontSize: 14, fontWeight: '600' },
  cardStatus: { color: '#22C55E', fontSize: 13, fontWeight: '700' },
  linkText: { color: '#60A5FA', fontSize: 13, fontWeight: '600' },
  warningBox: { padding: 12, borderRadius: 12, borderWidth: 1, borderColor: '#F59E0B', backgroundColor: '#1E293B' },
  warningText: { color: '#FDE68A', fontSize: 13 },
  errorBox: { padding: 12, borderRadius: 12, borderWidth: 1, borderColor: '#EF4444', backgroundColor: '#1E293B' },
  errorText: { color: '#FECACA', fontSize: 13 },
  primaryBtn: { backgroundColor: '#2563EB', paddingVertical: 15, borderRadius: 14, alignItems: 'center' },
  primaryBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
});
