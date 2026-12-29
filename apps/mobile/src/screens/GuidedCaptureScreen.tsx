import React, { useMemo, useReducer, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import { SilhouetteGuide } from '../components/camera/SilhouetteGuide';
import { evaluateFrameQuality, type OnDeviceFrameTelemetry } from '../features/capture/frameChecks';
import { captureReducer, initialCaptureState } from '../features/capture/machine';
import type { CaptureWarningCode, CapturedFrame } from '../features/capture/types';

export interface GuidedCaptureScreenProps {
  profileName?: string;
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
 * TailorLens Guided Capture Screen supporting both:
 *   1. Guided Front (A-Pose) + Side camera capture (`expo-camera`)
 *   2. Direct Photo Gallery selection (`expo-image-picker`) without needing the camera
 */
export function GuidedCaptureScreen({
  profileName,
  onSubmitFrames,
  onCancel,
}: GuidedCaptureScreenProps) {
  const [permission, requestPermission] = useCameraPermissions();
  const [state, dispatch] = useReducer(captureReducer, initialCaptureState);
  const [isCapturing, setIsCapturing] = useState(false);
  const [pickerError, setPickerError] = useState<string | null>(null);
  const [telemetry] = useState<OnDeviceFrameTelemetry>(DEFAULT_TELEMETRY);
  const cameraRef = useRef<CameraView | null>(null);

  const quality = useMemo(() => evaluateFrameQuality(telemetry), [telemetry]);

  const handlePickFromGallery = async (slot: 'front' | 'side') => {
    setPickerError(null);
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setPickerError('Photo library permission is required to pick an image.');
      return;
    }

    setIsCapturing(true);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: false,
        quality: 0.55,
        base64: true,
        exif: false,
      });
      if (result.canceled || !result.assets[0]) return;
      const asset = result.assets[0];
      const frame: CapturedFrame = {
        uri: asset.uri,
        width: asset.width,
        height: asset.height,
        capturedAt: new Date().toISOString(),
        exifStripped: true,
        base64: asset.base64 ?? undefined,
        source: 'gallery',
      };

      if (slot === 'front') {
        dispatch({ type: 'CAPTURE_FRONT', frame, warnings: [] });
      } else {
        dispatch({ type: 'CAPTURE_SIDE', frame, warnings: [] });
      }
    } catch (err) {
      setPickerError(err instanceof Error ? err.message : 'Could not load image from gallery.');
    } finally {
      setIsCapturing(false);
    }
  };

  const handleCapture = async () => {
    if (!cameraRef.current || isCapturing || !quality.canCapture) return;
    setPickerError(null);
    setIsCapturing(true);
    try {
      const photo = await cameraRef.current.takePictureAsync({
        quality: 0.55,
        base64: true,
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
        base64: photo.base64 ?? undefined,
        source: 'camera',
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

  const currentSlot: 'front' | 'side' = state.step === 'side_align' ? 'side' : 'front';

  if (state.step === 'review' || state.step === 'uploading' || state.step === 'error') {
    const busy = state.step === 'uploading';
    return (
      <SafeAreaView style={styles.reviewContainer}>
        <Text style={styles.title}>Review Photos{profileName ? ` · ${profileName}` : ''}</Text>
        <Text style={styles.subtitle}>
          EXIF stripped · Fast compressed upload · Auto-deleted after analysis
        </Text>

        <View style={styles.reviewRow}>
          <View style={styles.reviewCard}>
            {state.frontFrame ? (
              <Image source={{ uri: state.frontFrame.uri }} style={styles.previewImg} />
            ) : (
              <View style={styles.previewPlaceholder}>
                <Text style={styles.placeholderText}>No photo</Text>
              </View>
            )}
            <Text style={styles.cardLabel}>1. Front</Text>
            <Text style={styles.cardMeta}>
              {state.frontFrame?.source === 'gallery' ? 'From Gallery' : 'Camera'}
            </Text>
            <Pressable disabled={busy} onPress={() => dispatch({ type: 'RETAKE_FRONT' })}>
              <Text style={styles.linkText}>Retake</Text>
            </Pressable>
          </View>

          <View style={styles.reviewCard}>
            {state.sideFrame ? (
              <Image source={{ uri: state.sideFrame.uri }} style={styles.previewImg} />
            ) : (
              <View style={styles.previewPlaceholder}>
                <Text style={styles.placeholderText}>No photo</Text>
              </View>
            )}
            <Text style={styles.cardLabel}>2. Side</Text>
            <Text style={styles.cardMeta}>
              {state.sideFrame?.source === 'gallery' ? 'From Gallery' : 'Camera'}
            </Text>
            <Pressable disabled={busy} onPress={() => dispatch({ type: 'RETAKE_SIDE' })}>
              <Text style={styles.linkText}>Retake</Text>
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

        {(state.errorMessage || pickerError) && (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{state.errorMessage ?? pickerError}</Text>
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
            <Text style={styles.primaryBtnText}>Analyze Measurements</Text>
          )}
        </Pressable>

        {onCancel && (
          <Pressable disabled={busy} onPress={onCancel} style={styles.cancelRow}>
            <Text style={styles.cancelText}>Cancel</Text>
          </Pressable>
        )}
      </SafeAreaView>
    );
  }

  if (!permission) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator size="large" color="#3B82F6" />
      </SafeAreaView>
    );
  }

  if (!permission.granted) {
    return (
      <SafeAreaView style={styles.center}>
        <Text style={styles.title}>Capture or Pick Photos</Text>
        <Text style={styles.subtitle}>
          Allow camera access for guided capture, or pick Front &amp; Side photos directly from your
          gallery.
        </Text>
        {pickerError && <Text style={styles.errorText}>{pickerError}</Text>}
        <Pressable style={styles.primaryBtnFull} onPress={requestPermission}>
          <Text style={styles.primaryBtnText}>Allow Camera</Text>
        </Pressable>
        <Pressable
          style={styles.secondaryBtnFull}
          onPress={() => handlePickFromGallery(currentSlot)}
        >
          <Text style={styles.secondaryBtnText}>
            Pick {currentSlot === 'front' ? 'Front' : 'Side'} from Gallery
          </Text>
        </Pressable>
        {onCancel && (
          <Pressable onPress={onCancel}>
            <Text style={styles.cancelText}>Back</Text>
          </Pressable>
        )}
      </SafeAreaView>
    );
  }

  return (
    <View style={styles.cameraRoot}>
      <CameraView ref={cameraRef} style={StyleSheet.absoluteFill} facing="back" />

      <SilhouetteGuide
        pose={currentSlot}
        aligned={quality.canCapture}
        hasWarning={quality.baggyClothingSuspected}
      />

      <SafeAreaView style={styles.overlayChrome} edges={['top', 'bottom', 'left', 'right']}>
        <View style={styles.topBar}>
          <Pressable onPress={onCancel} style={styles.topBtn}>
            <Text style={styles.overlayAction}>Back</Text>
          </Pressable>
          <Text style={styles.stepPill}>
            {currentSlot === 'front' ? '1 / 2 · Front' : '2 / 2 · Side'}
            {profileName ? ` (${profileName})` : ''}
          </Text>
          <Pressable
            onPress={() => handlePickFromGallery(currentSlot)}
            style={styles.galleryTopBtn}
          >
            <Text style={styles.galleryTopText}>Gallery</Text>
          </Pressable>
        </View>

        <View style={styles.bottomDeck}>
          {pickerError && (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{pickerError}</Text>
            </View>
          )}
          <Text style={styles.hintText}>{quality.hint}</Text>

          <View style={styles.checkRow}>
            <StatusChip label="Light" ok={quality.lightingOk} />
            <StatusChip label="Focus" ok={quality.sharpnessOk} />
            <StatusChip label="Frame" ok={quality.fullBodyFramed} />
            <StatusChip label="Fitted" ok={!quality.baggyClothingSuspected} warnOnly />
          </View>

          <View style={styles.shutterRow}>
            <Pressable
              style={styles.galleryBtn}
              disabled={isCapturing}
              onPress={() => handlePickFromGallery(currentSlot)}
            >
              <Text style={styles.galleryBtnText}>Gallery</Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={currentSlot === 'front' ? 'Capture front photo' : 'Capture side photo'}
              disabled={!quality.canCapture || isCapturing}
              onPress={handleCapture}
              style={[
                styles.shutterOuter,
                (!quality.canCapture || isCapturing) && styles.disabledBtn,
              ]}
            >
              {isCapturing ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <View style={styles.shutterInner} />
              )}
            </Pressable>

            <View style={styles.shutterSpacer} />
          </View>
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
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  topBtn: { paddingHorizontal: 8, paddingVertical: 6 },
  overlayAction: { color: '#FFFFFF', fontSize: 15, fontWeight: '600' },
  stepPill: {
    color: '#FFFFFF',
    backgroundColor: 'rgba(0,0,0,0.65)',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    fontSize: 13,
    fontWeight: '700',
    overflow: 'hidden',
  },
  galleryTopBtn: {
    backgroundColor: 'rgba(37,99,235,0.85)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  galleryTopText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  bottomDeck: { alignItems: 'center', paddingHorizontal: 20, paddingBottom: 24, gap: 12 },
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
  shutterRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingTop: 4,
  },
  galleryBtn: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(15,23,42,0.8)',
    borderWidth: 1,
    borderColor: '#475569',
    minWidth: 74,
    alignItems: 'center',
  },
  galleryBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  shutterSpacer: { minWidth: 74 },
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
  center: {
    flex: 1,
    backgroundColor: '#0F172A',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    gap: 14,
  },
  reviewContainer: {
    flex: 1,
    padding: 20,
    justifyContent: 'center',
    gap: 16,
    backgroundColor: '#0F172A',
  },
  title: { fontSize: 22, fontWeight: '800', color: '#F8FAFC', textAlign: 'center' },
  subtitle: { fontSize: 13, color: '#94A3B8', textAlign: 'center', lineHeight: 19 },
  reviewRow: { flexDirection: 'row', gap: 12 },
  reviewCard: {
    flex: 1,
    padding: 12,
    borderRadius: 16,
    backgroundColor: '#1E293B',
    alignItems: 'center',
    gap: 6,
  },
  previewImg: { width: '100%', height: 180, borderRadius: 12, backgroundColor: '#0F172A' },
  previewPlaceholder: {
    width: '100%',
    height: 180,
    borderRadius: 12,
    backgroundColor: '#0F172A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  placeholderText: { color: '#64748B', fontSize: 12 },
  cardLabel: { color: '#F8FAFC', fontSize: 14, fontWeight: '700' },
  cardMeta: { color: '#94A3B8', fontSize: 12 },
  linkText: { color: '#60A5FA', fontSize: 13, fontWeight: '700', paddingVertical: 2 },
  warningBox: {
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#F59E0B',
    backgroundColor: '#1E293B',
  },
  warningText: { color: '#FDE68A', fontSize: 13 },
  errorBox: {
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#EF4444',
    backgroundColor: '#1E293B',
  },
  errorText: { color: '#FECACA', fontSize: 13, textAlign: 'center' },
  primaryBtn: {
    backgroundColor: '#2563EB',
    paddingVertical: 15,
    borderRadius: 14,
    alignItems: 'center',
  },
  primaryBtnFull: {
    width: '100%',
    backgroundColor: '#2563EB',
    paddingVertical: 15,
    borderRadius: 14,
    alignItems: 'center',
  },
  secondaryBtnFull: {
    width: '100%',
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#475569',
    paddingVertical: 15,
    borderRadius: 14,
    alignItems: 'center',
  },
  secondaryBtnText: { color: '#F8FAFC', fontSize: 15, fontWeight: '700' },
  primaryBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  cancelRow: { alignItems: 'center', paddingVertical: 6 },
  cancelText: { color: '#94A3B8', fontSize: 14, fontWeight: '600' },
});
