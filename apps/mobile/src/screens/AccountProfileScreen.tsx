import React, { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import type { CustomerUserDto } from '../lib/apiClient.ts';

export interface AccountProfileScreenProps {
  user: CustomerUserDto;
  onSaveProfile: (patch: {
    fullName: string;
    email: string | null;
    phoneNumber: string | null;
    avatarUrl: string | null;
  }) => Promise<void>;
  onOpenPlans: () => void;
  onSignOut: () => void;
}

export function AccountProfileScreen({
  user,
  onSaveProfile,
  onOpenPlans,
  onSignOut,
}: AccountProfileScreenProps) {
  const [fullName, setFullName] = useState(user.fullName);
  const [email, setEmail] = useState(user.email ?? '');
  const [phone, setPhone] = useState(user.phoneNumber ?? '');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(user.avatarUrl);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const handlePickAvatar = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setStatusMsg('Gallery permission is required to choose a profile photo.');
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.7,
    });
    if (!res.canceled && res.assets[0]) {
      setAvatarUrl(res.assets[0].uri);
      setStatusMsg('Profile photo selected — tap Save Profile to keep it.');
    }
  };

  const handleSave = async () => {
    setSaving(true);
    setStatusMsg(null);
    try {
      await onSaveProfile({
        fullName: fullName.trim() || user.fullName,
        email: email.trim() || null,
        phoneNumber: phone.trim() || null,
        avatarUrl,
      });
      setStatusMsg('Profile saved.');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to save profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={styles.root} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={styles.title}>My Account</Text>

        {/* Avatar Header */}
        <View style={styles.avatarCard}>
          <Pressable onPress={handlePickAvatar} style={styles.avatarCircle}>
            {avatarUrl ? (
              <Image source={{ uri: avatarUrl }} style={styles.avatarImg} />
            ) : (
              <Text style={styles.avatarInitials}>
                {fullName
                  .split(' ')
                  .map((p) => p[0])
                  .join('')
                  .slice(0, 2)
                  .toUpperCase() || 'TL'}
              </Text>
            )}
          </Pressable>
          <Pressable onPress={handlePickAvatar} style={styles.changePhotoBtn}>
            <Text style={styles.changePhotoText}>Change Profile Photo</Text>
          </Pressable>
          <Text style={styles.providerText}>Signed in via {user.authProvider.toUpperCase()}</Text>
        </View>

        {/* Account Details */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Profile Details</Text>
          <View style={styles.field}>
            <Text style={styles.label}>Full Name</Text>
            <TextInput
              value={fullName}
              onChangeText={setFullName}
              style={styles.input}
              placeholderTextColor="#64748B"
            />
          </View>
          <View style={styles.field}>
            <Text style={styles.label}>Email</Text>
            <TextInput
              value={email}
              onChangeText={setEmail}
              style={styles.input}
              autoCapitalize="none"
              keyboardType="email-address"
              placeholder="Add email address"
              placeholderTextColor="#64748B"
            />
          </View>
          <View style={styles.field}>
            <Text style={styles.label}>Phone Number</Text>
            <TextInput
              value={phone}
              onChangeText={setPhone}
              style={styles.input}
              keyboardType="phone-pad"
              placeholder="+91 98765 43210"
              placeholderTextColor="#64748B"
            />
          </View>

          {statusMsg && <Text style={styles.statusText}>{statusMsg}</Text>}

          <Pressable
            style={[styles.primaryBtn, saving && { opacity: 0.6 }]}
            disabled={saving}
            onPress={handleSave}
          >
            {saving ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.primaryBtnText}>Save Profile</Text>
            )}
          </Pressable>
        </View>

        {/* Subscription Card */}
        <View style={styles.card}>
          <View style={styles.subRow}>
            <View>
              <Text style={styles.cardTitle}>
                {user.subscription?.planName ?? 'Yearly'} Plan
              </Text>
              <Text style={styles.subMeta}>
                {user.subscription
                  ? `Current plan: $0 · Valid until ${new Date(user.subscription.expiresAt).toLocaleDateString()}`
                  : 'Current plan: $0'}
              </Text>
            </View>
            <Pressable style={styles.planBtn} onPress={onOpenPlans}>
              <Text style={styles.planBtnText}>Change</Text>
            </Pressable>
          </View>
        </View>

        {/* Future Domains Preview */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Upcoming Domains</Text>
          <Text style={styles.subMeta}>
            • Virtual Outfit Try-On — drag &amp; drop dresses, shirts &amp; jeans onto your saved
            body profile.
          </Text>
          <Text style={styles.subMeta}>
            • Brand-specific size matching (Zara, H&amp;M, Levi&apos;s, Nike &amp; more).
          </Text>
        </View>

        <Pressable style={styles.logoutBtn} onPress={onSignOut}>
          <Text style={styles.logoutText}>Sign Out</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0F172A' },
  content: { paddingHorizontal: 18, paddingTop: 14, paddingBottom: 28, gap: 14 },
  title: { color: '#F8FAFC', fontSize: 24, fontWeight: '800' },
  avatarCard: {
    backgroundColor: '#1E293B',
    borderRadius: 18,
    padding: 20,
    alignItems: 'center',
    gap: 10,
  },
  avatarCircle: {
    width: 92,
    height: 92,
    borderRadius: 46,
    backgroundColor: '#2563EB',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderWidth: 3,
    borderColor: '#60A5FA',
  },
  avatarImg: { width: '100%', height: '100%' },
  avatarInitials: { color: '#FFFFFF', fontSize: 30, fontWeight: '900' },
  changePhotoBtn: {
    backgroundColor: '#0F172A',
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: '#475569',
  },
  changePhotoText: { color: '#60A5FA', fontSize: 12, fontWeight: '700' },
  providerText: { color: '#64748B', fontSize: 11, fontWeight: '600' },
  card: { backgroundColor: '#1E293B', borderRadius: 16, padding: 16, gap: 10 },
  cardTitle: { color: '#F8FAFC', fontSize: 15, fontWeight: '700' },
  field: { gap: 4 },
  label: { color: '#94A3B8', fontSize: 12, fontWeight: '600' },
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
  statusText: { color: '#4ADE80', fontSize: 12, fontWeight: '600' },
  primaryBtn: { backgroundColor: '#2563EB', borderRadius: 12, paddingVertical: 13, alignItems: 'center' },
  primaryBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  subRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  subMeta: { color: '#94A3B8', fontSize: 12, lineHeight: 18 },
  planBtn: { backgroundColor: '#0F172A', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10 },
  planBtnText: { color: '#60A5FA', fontSize: 13, fontWeight: '700' },
  logoutBtn: {
    backgroundColor: '#450A0A',
    borderWidth: 1,
    borderColor: '#EF4444',
    borderRadius: 13,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 4,
  },
  logoutText: { color: '#FECACA', fontSize: 14, fontWeight: '700' },
});
