import React, { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type {
  SubscriptionPlanDto,
  SubscriptionPlanId,
  UserSubscriptionDto,
} from '../lib/apiClient.ts';

export const DEFAULT_SUBSCRIPTION_PLANS: SubscriptionPlanDto[] = [
  {
    id: 'monthly',
    name: 'Monthly',
    durationMonths: 1,
    regularPriceInr: 0,
    launchPriceInr: 0,
    isFreeLaunch: false,
    badgeText: '1 Month',
    features: [
      'Body size analysis (tops, bottoms & collar)',
      'Camera & gallery image upload',
      'Saved measurement reports by name',
    ],
  },
  {
    id: 'half_yearly',
    name: 'Half-Yearly',
    durationMonths: 6,
    regularPriceInr: 0,
    launchPriceInr: 0,
    isFreeLaunch: false,
    badgeText: '6 Months',
    features: [
      'Everything in Monthly',
      'Measurement drift history tracking',
      'Manual dress-shirt collar overrides',
    ],
  },
  {
    id: 'yearly',
    name: 'Yearly',
    durationMonths: 12,
    regularPriceInr: 0,
    launchPriceInr: 0,
    isFreeLaunch: false,
    badgeText: '12 Months',
    features: [
      'Everything in Half-Yearly',
      'Multiple family profiles',
      'Upcoming Virtual Outfit Try-On access',
    ],
  },
];

export interface SubscriptionsScreenProps {
  plans?: SubscriptionPlanDto[];
  currentSubscription: UserSubscriptionDto | null;
  onActivatePlan: (planId: SubscriptionPlanId) => Promise<void>;
}

export function SubscriptionsScreen({
  plans = DEFAULT_SUBSCRIPTION_PLANS,
  currentSubscription,
  onActivatePlan,
}: SubscriptionsScreenProps) {
  const [busyPlan, setBusyPlan] = useState<SubscriptionPlanId | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const handleSelect = async (planId: SubscriptionPlanId, planName: string) => {
    setBusyPlan(planId);
    setNotice(null);
    try {
      await onActivatePlan(planId);
      setNotice(`Current plan updated to ${planName} ($0).`);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Could not update plan.');
    } finally {
      setBusyPlan(null);
    }
  };

  return (
    <SafeAreaView style={styles.root} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={styles.title}>Subscriptions</Text>
        <Text style={styles.subtitle}>
          Current plan billing is <Text style={styles.highlight}>$0</Text>. Paid billing will be
          enabled in a future update.
        </Text>

        {notice && (
          <View style={styles.noticeBox}>
            <Text style={styles.noticeText}>{notice}</Text>
          </View>
        )}

        {plans.map((plan) => {
          const isCurrent = currentSubscription?.planId === plan.id;
          const isBusy = busyPlan === plan.id;
          const periodLabel =
            plan.durationMonths === 1 ? 'month' : `${plan.durationMonths} months`;
          return (
            <View
              key={plan.id}
              style={[styles.planCard, isCurrent && styles.planCardActive]}
            >
              <View style={styles.planTopRow}>
                <View>
                  <Text style={styles.planName}>{plan.name}</Text>
                  <Text style={styles.planDuration}>Billed every {periodLabel}</Text>
                </View>
                <View style={[styles.badge, isCurrent && styles.badgeActive]}>
                  <Text style={styles.badgeText}>
                    {isCurrent ? 'Current Plan' : (plan.badgeText ?? periodLabel)}
                  </Text>
                </View>
              </View>

              <View style={styles.priceRow}>
                <Text style={styles.priceNow}>$0</Text>
                <Text style={styles.pricePeriod}>/ {periodLabel}</Text>
              </View>

              <View style={styles.featureList}>
                {plan.features.map((feat) => (
                  <Text key={feat} style={styles.featureItem}>
                    • {feat}
                  </Text>
                ))}
              </View>

              <Pressable
                style={[styles.ctaBtn, isCurrent && styles.ctaBtnCurrent]}
                disabled={isCurrent || busyPlan !== null}
                onPress={() => handleSelect(plan.id, plan.name)}
              >
                {isBusy ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.ctaText}>
                    {isCurrent ? 'Current Plan' : `Select ${plan.name}`}
                  </Text>
                )}
              </Pressable>
            </View>
          );
        })}

        {currentSubscription && (
          <View style={styles.footerCard}>
            <Text style={styles.footerText}>
              Current plan:{' '}
              <Text style={styles.footerStrong}>
                {currentSubscription.planName} ($0)
              </Text>{' '}
              · Valid until {new Date(currentSubscription.expiresAt).toLocaleDateString()}.
            </Text>
          </View>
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
  highlight: { color: '#F8FAFC', fontWeight: '700' },
  noticeBox: {
    backgroundColor: '#172554',
    borderWidth: 1,
    borderColor: '#3B82F6',
    borderRadius: 12,
    padding: 12,
  },
  noticeText: { color: '#DBEAFE', fontSize: 13, fontWeight: '600' },
  planCard: {
    backgroundColor: '#1E293B',
    borderRadius: 18,
    padding: 16,
    gap: 12,
    borderWidth: 1,
    borderColor: '#334155',
  },
  planCardActive: { borderColor: '#3B82F6', borderWidth: 2 },
  planTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  planName: { color: '#F8FAFC', fontSize: 18, fontWeight: '800' },
  planDuration: { color: '#94A3B8', fontSize: 12, marginTop: 2 },
  badge: {
    backgroundColor: '#334155',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  badgeActive: { backgroundColor: '#2563EB' },
  badgeText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
  priceRow: { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  priceNow: { color: '#F8FAFC', fontSize: 30, fontWeight: '900' },
  pricePeriod: { color: '#94A3B8', fontSize: 14, fontWeight: '600' },
  featureList: { gap: 6 },
  featureItem: { color: '#CBD5E1', fontSize: 13, lineHeight: 18 },
  ctaBtn: {
    backgroundColor: '#2563EB',
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  ctaBtnCurrent: { backgroundColor: '#334155' },
  ctaText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  footerCard: {
    backgroundColor: '#1E293B',
    borderRadius: 12,
    padding: 12,
  },
  footerText: { color: '#94A3B8', fontSize: 12, lineHeight: 18, textAlign: 'center' },
  footerStrong: { color: '#F8FAFC', fontWeight: '700' },
});
