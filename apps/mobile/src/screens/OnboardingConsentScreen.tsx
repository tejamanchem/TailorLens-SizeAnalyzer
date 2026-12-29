import React, { useState } from 'react';
import {
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { SizingBlock, UnitPreference } from '../../../../packages/sizing-engine/src/types.ts';

export interface OnboardingPayload {
  displayName: string;
  sizingBlock: SizingBlock;
  preferredUnit: UnitPreference;
  heightAnchorCm: number | null;
  weightAnchorKg: number | null;
  consentAccepted: true;
  policyVersion: string;
}

export interface OnboardingConsentScreenProps {
  policyVersion?: string;
  onComplete: (payload: OnboardingPayload) => void;
  onCancel?: () => void;
}

/**
 * TailorLens Onboarding & Biometric Consent Gate.
 * Blocks capture progression until explicit biometric consent is granted.
 */
export function OnboardingConsentScreen({
  policyVersion = '2026-12-v1',
  onComplete,
  onCancel,
}: OnboardingConsentScreenProps) {
  const [displayName, setDisplayName] = useState('Me');
  const [sizingBlock, setSizingBlock] = useState<SizingBlock>('male');
  const [preferredUnit, setPreferredUnit] = useState<UnitPreference>('in');
  const [useHeightAnchor, setUseHeightAnchor] = useState(true);
  const [heightInput, setHeightInput] = useState('178');
  const [weightInput, setWeightInput] = useState('76');
  const [consentAccepted, setConsentAccepted] = useState(false);

  const handleSubmit = () => {
    if (!consentAccepted) return;
    const parsedHeight = useHeightAnchor ? Number(heightInput) : null;
    const parsedWeight = useHeightAnchor && weightInput.trim() ? Number(weightInput) : null;

    onComplete({
      displayName: displayName.trim() || 'Me',
      sizingBlock,
      preferredUnit,
      heightAnchorCm: parsedHeight && Number.isFinite(parsedHeight) ? parsedHeight : null,
      weightAnchorKg: parsedWeight && Number.isFinite(parsedWeight) ? parsedWeight : null,
      consentAccepted: true,
      policyVersion,
    });
  };

  return (
    <SafeAreaView style={styles.root}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.badge}>
          <Text style={styles.badgeText}>Privacy-first body sizing</Text>
        </View>
        <Text style={styles.title}>Welcome to TailorLens</Text>
        <Text style={styles.subtitle}>
          Take two guided photos for accurate measurements in inches &amp; cm across shirts, jeans,
          track pants, joggers, and shorts.
        </Text>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Profile Name</Text>
          <TextInput
            value={displayName}
            onChangeText={setDisplayName}
            placeholder="e.g. Arjun"
            placeholderTextColor="#64748B"
            style={styles.input}
          />

          <Text style={styles.cardTitle}>Sizing Block</Text>
          <View style={styles.row}>
            {(['male', 'female'] as const).map((block) => (
              <Pressable
                key={block}
                style={[styles.segment, sizingBlock === block && styles.segmentActive]}
                onPress={() => setSizingBlock(block)}
              >
                <Text
                  style={[styles.segmentText, sizingBlock === block && styles.segmentTextActive]}
                >
                  {block === 'male' ? 'Male Block' : 'Female Block'}
                </Text>
              </Pressable>
            ))}
          </View>

          <Text style={styles.cardTitle}>Preferred Display Unit</Text>
          <View style={styles.row}>
            {(['in', 'cm'] as const).map((unit) => (
              <Pressable
                key={unit}
                style={[styles.segment, preferredUnit === unit && styles.segmentActive]}
                onPress={() => setPreferredUnit(unit)}
              >
                <Text
                  style={[styles.segmentText, preferredUnit === unit && styles.segmentTextActive]}
                >
                  {unit === 'in' ? 'Inches (in)' : 'Centimeters (cm)'}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>

        <View style={styles.card}>
          <View style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle}>Height Anchor (Optional)</Text>
              <Text style={styles.helperText}>
                {useHeightAnchor
                  ? 'High confidence scale anchor enabled (~+18% accuracy).'
                  : 'Skipping height uses a population prior (Medium confidence).'}
              </Text>
            </View>
            <Switch value={useHeightAnchor} onValueChange={setUseHeightAnchor} />
          </View>

          {useHeightAnchor && (
            <View style={styles.row}>
              <View style={{ flex: 1 }}>
                <Text style={styles.fieldLabel}>Height (cm)</Text>
                <TextInput
                  value={heightInput}
                  onChangeText={setHeightInput}
                  keyboardType="numeric"
                  style={styles.input}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.fieldLabel}>Weight (kg, opt.)</Text>
                <TextInput
                  value={weightInput}
                  onChangeText={setWeightInput}
                  keyboardType="numeric"
                  style={styles.input}
                />
              </View>
            </View>
          )}
        </View>

        <View style={styles.consentCard}>
          <Text style={styles.cardTitle}>Biometric Photo Consent</Text>
          <Text style={styles.helperText}>
            EXIF/GPS metadata is stripped on-device, photos upload over encrypted pre-signed links,
            and raw images are permanently deleted immediately after 3D body fitting. Only numeric
            measurements are stored.
          </Text>
          <Pressable
            style={styles.consentToggle}
            onPress={() => setConsentAccepted((prev) => !prev)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: consentAccepted }}
          >
            <View style={[styles.checkbox, consentAccepted && styles.checkboxChecked]}>
              {consentAccepted && <Text style={styles.checkmark}>✓</Text>}
            </View>
            <Text style={styles.consentLabel}>
              I consent to temporary biometric body-landmark extraction (policy {policyVersion}).
            </Text>
          </Pressable>
        </View>

        <Pressable
          style={[styles.primaryBtn, !consentAccepted && styles.disabledBtn]}
          disabled={!consentAccepted}
          onPress={handleSubmit}
        >
          <Text style={styles.primaryBtnText}>Continue to Capture / Gallery</Text>
        </Pressable>

        {onCancel && (
          <Pressable onPress={onCancel} style={{ alignItems: 'center', paddingVertical: 8 }}>
            <Text style={{ color: '#94A3B8', fontSize: 14, fontWeight: '600' }}>← Back to Home</Text>
          </Pressable>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0F172A' },
  content: { padding: 20, gap: 16 },
  badge: {
    alignSelf: 'flex-start',
    backgroundColor: '#1E293B',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  badgeText: { color: '#4ADE80', fontSize: 12, fontWeight: '600' },
  title: { color: '#F8FAFC', fontSize: 26, fontWeight: '800' },
  subtitle: { color: '#94A3B8', fontSize: 14, lineHeight: 20 },
  card: {
    backgroundColor: '#1E293B',
    borderRadius: 16,
    padding: 16,
    gap: 10,
  },
  consentCard: {
    backgroundColor: '#1E293B',
    borderRadius: 16,
    padding: 16,
    gap: 10,
    borderWidth: 1,
    borderColor: '#334155',
  },
  cardTitle: { color: '#F8FAFC', fontSize: 14, fontWeight: '700' },
  helperText: { color: '#94A3B8', fontSize: 12, lineHeight: 18 },
  fieldLabel: { color: '#CBD5E1', fontSize: 12, marginBottom: 4 },
  input: {
    backgroundColor: '#0F172A',
    color: '#F8FAFC',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#334155',
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  row: { flexDirection: 'row', gap: 10 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  segment: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: '#0F172A',
    borderWidth: 1,
    borderColor: '#334155',
    alignItems: 'center',
  },
  segmentActive: { backgroundColor: '#2563EB', borderColor: '#2563EB' },
  segmentText: { color: '#CBD5E1', fontSize: 13, fontWeight: '600' },
  segmentTextActive: { color: '#FFFFFF' },
  consentToggle: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginTop: 4 },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: '#64748B',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  checkboxChecked: { backgroundColor: '#22C55E', borderColor: '#22C55E' },
  checkmark: { color: '#052E16', fontWeight: '800', fontSize: 13 },
  consentLabel: { flex: 1, color: '#E2E8F0', fontSize: 13, lineHeight: 19 },
  primaryBtn: { backgroundColor: '#2563EB', borderRadius: 14, paddingVertical: 16, alignItems: 'center' },
  disabledBtn: { opacity: 0.45 },
  primaryBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
});
