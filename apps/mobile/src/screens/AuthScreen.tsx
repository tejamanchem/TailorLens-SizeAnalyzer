import React, { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

export interface AuthScreenProps {
  onEmailOrPhoneAuth: (payload: {
    mode: 'login' | 'signup';
    fullName: string;
    identifier: string;
    password: string;
  }) => Promise<void>;
  onGoogleAuth: (email: string, fullName: string) => Promise<void>;
}

/**
 * TailorLens Phase 2 Sign-In / Sign-Up Screen.
 * Supports Email OR Phone Number + Password, plus Google Sign-In.
 */
export function AuthScreen({ onEmailOrPhoneAuth, onGoogleAuth }: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [fullName, setFullName] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async () => {
    setError(null);
    const idTrim = identifier.trim();
    if (mode === 'signup' && !fullName.trim()) {
      setError('Please enter your full name.');
      return;
    }
    if (!idTrim || idTrim.length < 4) {
      setError('Please enter a valid email address or phone number.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    setBusy(true);
    try {
      await onEmailOrPhoneAuth({
        mode,
        fullName: fullName.trim() || idTrim.split('@')[0] || 'Member',
        identifier: idTrim,
        password,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const handleGooglePress = async () => {
    setError(null);
    setBusy(true);
    try {
      const demoEmail = identifier.includes('@') ? identifier.trim() : 'member@gmail.com';
      const demoName = fullName.trim() || 'TailorLens Member';
      await onGoogleAuth(demoEmail, demoName);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.root}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {/* Brand Header */}
          <View style={styles.brandBlock}>
            <View style={styles.logoBox}>
              <Text style={styles.logoGlyph}>TL</Text>
            </View>
            <Text style={styles.brandTitle}>TailorLens</Text>
            <Text style={styles.brandSub}>
              Smart body sizing, saved reports &amp; upcoming virtual outfit try-on.
            </Text>
            <View style={styles.freePill}>
              <Text style={styles.freePillText}>All Subscription Packs FREE During Launch</Text>
            </View>
          </View>

          {/* Mode Toggle */}
          <View style={styles.segment}>
            <Pressable
              style={[styles.segBtn, mode === 'login' && styles.segActive]}
              onPress={() => {
                setMode('login');
                setError(null);
              }}
            >
              <Text style={[styles.segText, mode === 'login' && styles.segTextActive]}>Sign In</Text>
            </Pressable>
            <Pressable
              style={[styles.segBtn, mode === 'signup' && styles.segActive]}
              onPress={() => {
                setMode('signup');
                setError(null);
              }}
            >
              <Text style={[styles.segText, mode === 'signup' && styles.segTextActive]}>
                Create Account
              </Text>
            </Pressable>
          </View>

          {/* Form Card */}
          <View style={styles.card}>
            {mode === 'signup' && (
              <View style={styles.field}>
                <Text style={styles.label}>Full Name</Text>
                <TextInput
                  value={fullName}
                  onChangeText={setFullName}
                  placeholder="e.g. Arjun Kumar"
                  placeholderTextColor="#64748B"
                  style={styles.input}
                  autoCapitalize="words"
                />
              </View>
            )}

            <View style={styles.field}>
              <Text style={styles.label}>Email or Phone Number</Text>
              <TextInput
                value={identifier}
                onChangeText={setIdentifier}
                placeholder="name@gmail.com or +91 98765 43210"
                placeholderTextColor="#64748B"
                style={styles.input}
                autoCapitalize="none"
                keyboardType="email-address"
              />
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Password</Text>
              <TextInput
                value={password}
                onChangeText={setPassword}
                placeholder="Minimum 6 characters"
                placeholderTextColor="#64748B"
                style={styles.input}
                secureTextEntry
              />
            </View>

            {error && (
              <View style={styles.errorBox}>
                <Text style={styles.errorText}>{error}</Text>
              </View>
            )}

            <Pressable
              style={[styles.primaryBtn, busy && styles.disabled]}
              disabled={busy}
              onPress={handleSubmit}
            >
              {busy ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.primaryBtnText}>
                  {mode === 'login' ? 'Sign In' : 'Create Free Account'}
                </Text>
              )}
            </Pressable>

            <View style={styles.dividerRow}>
              <View style={styles.dividerLine} />
              <Text style={styles.dividerText}>or</Text>
              <View style={styles.dividerLine} />
            </View>

            <Pressable
              style={[styles.googleBtn, busy && styles.disabled]}
              disabled={busy}
              onPress={handleGooglePress}
            >
              <Text style={styles.googleIcon}>G</Text>
              <Text style={styles.googleText}>Continue with Google</Text>
            </Pressable>

            <Text style={styles.privacyNote}>
              Your photos are EXIF-stripped and auto-deleted after analysis. Only saved measurement
              reports stay in your account history.
            </Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0F172A' },
  content: { padding: 20, justifyContent: 'center', flexGrow: 1, gap: 18 },
  brandBlock: { alignItems: 'center', gap: 8 },
  logoBox: {
    width: 64,
    height: 64,
    borderRadius: 20,
    backgroundColor: '#2563EB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoGlyph: { color: '#FFFFFF', fontSize: 24, fontWeight: '900', letterSpacing: 1 },
  brandTitle: { color: '#F8FAFC', fontSize: 28, fontWeight: '800' },
  brandSub: { color: '#94A3B8', fontSize: 13, textAlign: 'center', lineHeight: 19, maxWidth: 300 },
  freePill: {
    backgroundColor: '#052E16',
    borderWidth: 1,
    borderColor: '#22C55E',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    marginTop: 2,
  },
  freePillText: { color: '#86EFAC', fontSize: 11, fontWeight: '700' },
  segment: {
    flexDirection: 'row',
    backgroundColor: '#1E293B',
    borderRadius: 12,
    padding: 4,
    gap: 4,
  },
  segBtn: { flex: 1, paddingVertical: 10, borderRadius: 9, alignItems: 'center' },
  segActive: { backgroundColor: '#2563EB' },
  segText: { color: '#94A3B8', fontSize: 13, fontWeight: '700' },
  segTextActive: { color: '#FFFFFF' },
  card: {
    backgroundColor: '#1E293B',
    borderRadius: 18,
    padding: 18,
    gap: 14,
  },
  field: { gap: 6 },
  label: { color: '#CBD5E1', fontSize: 12, fontWeight: '600' },
  input: {
    backgroundColor: '#0F172A',
    color: '#F8FAFC',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#334155',
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
  },
  errorBox: {
    backgroundColor: '#450A0A',
    borderWidth: 1,
    borderColor: '#EF4444',
    borderRadius: 10,
    padding: 10,
  },
  errorText: { color: '#FECACA', fontSize: 12 },
  primaryBtn: {
    backgroundColor: '#2563EB',
    borderRadius: 13,
    paddingVertical: 15,
    alignItems: 'center',
    marginTop: 2,
  },
  primaryBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  dividerRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  dividerLine: { flex: 1, height: 1, backgroundColor: '#334155' },
  dividerText: { color: '#64748B', fontSize: 12 },
  googleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: '#F8FAFC',
    borderRadius: 13,
    paddingVertical: 13,
  },
  googleIcon: { color: '#2563EB', fontSize: 16, fontWeight: '900' },
  googleText: { color: '#0F172A', fontSize: 14, fontWeight: '700' },
  disabled: { opacity: 0.55 },
  privacyNote: { color: '#64748B', fontSize: 11, textAlign: 'center', lineHeight: 16 },
});
