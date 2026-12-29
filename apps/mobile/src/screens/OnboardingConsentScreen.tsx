import React, { useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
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
 * Parses height entered as either cm (e.g. "178") OR feet/inches (e.g. "5'10", "5 10", "5ft 10in").
 */
function parseHeightToCm(raw: string): number | null {
  const s = raw.trim().toLowerCase();
  if (!s) return null;

  // Feet & inches format: 5'10, 5'10", 5 10, 5ft 10
  const ftIn = s.match(/^(\d)\s*(?:'|ft|feet|\s)\s*(\d{1,2})?\s*(?:"|in|inches)?$/);
  if (ftIn) {
    const feet = Number(ftIn[1]);
    const inches = ftIn[2] ? Number(ftIn[2]) : 0;
    if (feet >= 3 && feet <= 8 && inches >= 0 && inches < 12) {
      return Math.round((feet * 12 + inches) * 2.54 * 10) / 10;
    }
  }

  const num = Number(s.replace(/cm$/i, '').trim());
  if (!Number.isFinite(num)) return null;
  // Treat values between 80 and 250 as centimeters.
  if (num >= 80 && num <= 250) return Math.round(num * 10) / 10;
  // Treat values like 5.8 (feet.inches shorthand) if clearly < 9.
  if (num >= 3 && num <= 8.5) {
    const ft = Math.floor(num);
    const rem = Math.round((num - ft) * 10);
    if (rem >= 0 && rem < 12) return Math.round((ft * 12 + rem) * 2.54 * 10) / 10;
  }
  return null;
}

function cmToFeetInches(cm: number): string {
  const totalIn = cm / 2.54;
  const ft = Math.floor(totalIn / 12);
  const inch = Math.round(totalIn % 12);
  return `${ft}'${inch === 12 ? 0 : inch}"`;
}

export function OnboardingConsentScreen({
  policyVersion = '2026-12-v1',
  onComplete,
  onCancel,
}: OnboardingConsentScreenProps) {
  const [displayName, setDisplayName] = useState('');
  const [sizingBlock, setSizingBlock] = useState<SizingBlock>('male');
  const [preferredUnit, setPreferredUnit] = useState<UnitPreference>('in');
  const [useHeightAnchor, setUseHeightAnchor] = useState(true);
  const [heightInput, setHeightInput] = useState('');
  const [weightInput, setWeightInput] = useState('');
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const parsedHeightCm = useMemo(() => parseHeightToCm(heightInput), [heightInput]);

  const handleSubmit = () => {
    setFormError(null);
    if (!displayName.trim()) {
      setFormError('Please enter a name for this measurement report.');
      return;
    }
    if (useHeightAnchor && heightInput.trim() && parsedHeightCm === null) {
      setFormError("Enter height in cm (e.g. 175) or feet/inches (e.g. 5'9).");
      return;
    }
    const parsedWeight = weightInput.trim() ? Number(weightInput.trim()) : null;
    if (parsedWeight !== null && (!Number.isFinite(parsedWeight) || parsedWeight < 15 || parsedWeight > 300)) {
      setFormError('Enter a valid weight in kg (15–300) or leave blank.');
      return;
    }
    if (!consentAccepted) return;

    onComplete({
      displayName: displayName.trim(),
      sizingBlock,
      preferredUnit,
      heightAnchorCm: useHeightAnchor ? parsedHeightCm : null,
      weightAnchorKg: useHeightAnchor ? parsedWeight : null,
      consentAccepted: true,
      policyVersion,
    });
  };

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={styles.title}>Check Size</Text>
        <Text style={styles.subtitle}>
          Enter details for this person. Each report is calculated and saved individually by name.
        </Text>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Person&apos;s Name</Text>
          <TextInput
            value={displayName}
            onChangeText={(t) => {
              setDisplayName(t);
              setFormError(null);
            }}
            placeholder="e.g. Arjun, Maya, Self"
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
              <Text style={styles.cardTitle}>Height &amp; Weight Anchor</Text>
              <Text style={styles.helperText}>
                {useHeightAnchor
                  ? 'Used as the real metric scale anchor for accurate proportions.'
                  : 'Skipping height uses a population average (lower confidence).'}
              </Text>
            </View>
            <Switch value={useHeightAnchor} onValueChange={setUseHeightAnchor} />
          </View>

          {useHeightAnchor && (
            <>
              <View style={styles.row}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.fieldLabel}>Height (cm or 5&apos;9)</Text>
                  <TextInput
                    value={heightInput}
                    onChangeText={(t) => {
                      setHeightInput(t);
                      setFormError(null);
                    }}
                    placeholder="e.g. 175 or 5'9"
                    placeholderTextColor="#64748B"
                    style={styles.input}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.fieldLabel}>Weight (kg, opt.)</Text>
                  <TextInput
                    value={weightInput}
                    onChangeText={(t) => {
                      setWeightInput(t);
                      setFormError(null);
                    }}
                    placeholder="e.g. 72"
                    placeholderTextColor="#64748B"
                    keyboardType="numeric"
                    style={styles.input}
                  />
                </View>
              </View>
              {parsedHeightCm !== null && (
                <Text style={styles.parsedHint}>
                  Parsed height: {parsedHeightCm} cm ({cmToFeetInches(parsedHeightCm)})
                </Text>
              )}
            </>
          )}
        </View>

        <View style={styles.consentCard}>
          <Text style={styles.cardTitle}>Biometric Photo Consent</Text>
          <Text style={styles.helperText}>
            EXIF/GPS metadata is stripped on-device and photos are deleted immediately after body
            analysis. Only numeric measurements are saved in your report history.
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
              I consent to temporary body-landmark processing (policy {policyVersion}).
            </Text>
          </Pressable>
        </View>

        {formError && (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{formError}</Text>
          </View>
        )}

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
  content: { paddingHorizontal: 18, paddingTop: 14, paddingBottom: 28, gap: 14 },
  title: { color: '#F8FAFC', fontSize: 24, fontWeight: '800' },
  subtitle: { color: '#94A3B8', fontSize: 13, lineHeight: 19 },
  card: { backgroundColor: '#1E293B', borderRadius: 16, padding: 16, gap: 10 },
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
  parsedHint: { color: '#60A5FA', fontSize: 12, fontWeight: '600' },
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
  errorBox: {
    backgroundColor: '#450A0A',
    borderWidth: 1,
    borderColor: '#EF4444',
    borderRadius: 10,
    padding: 10,
  },
  errorText: { color: '#FECACA', fontSize: 12 },
  primaryBtn: { backgroundColor: '#2563EB', borderRadius: 14, paddingVertical: 16, alignItems: 'center' },
  disabledBtn: { opacity: 0.45 },
  primaryBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
});
