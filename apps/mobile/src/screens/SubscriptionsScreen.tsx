import React, { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type {
  SubscriptionPlanDto,
  SubscriptionPlanId,
  UserSubscriptionDto,
} from '../lib/apiClient.ts';

export const DEFAULT_SUBSCRIPTION_PLANS: SubscriptionPlanDto[] = [
  {
    id: 'monthly',
    name: 'Monthly Pack',
    durationMonths: 1,
    regularPriceInr: 199,
    launchPriceInr: 0,
    isFreeLaunch: true,
    badgeText: 'Flexible',
    features: [
      'Unlimited body size checks',
      'Tops, bottoms & collar recommendations',
      'Save family measurement reports',
      'Gallery & camera upload',
    ],
  },
  {
    id: 'half_yearly',
    name: 'Half-Yearly Pack',
    durationMonths: 6,
    regularPriceInr: 999,
    launchPriceInr: 0,
    isFreeLaunch: true,
    badgeText: 'Save 16%',
    features: [
      'Everything in Monthly Pack',
      'Full 6-month measurement drift history',
      'Manual dress-shirt collar overrides',
      'Priority beta updates',
    ],
  },
  {
    id: 'yearly',
    name: 'Yearly Pack',
    durationMonths: 12,
    regularPriceInr: 1699,
    launchPriceInr: 0,
    isFreeLaunch: true,
    badgeText: 'Best Value',
    features: [
      'Everything in Half-Yearly Pack',
      'Unlimited saved family profiles',
      'Early access: Virtual Try-On (drag & drop outfits)',
      'Free launch access locked during beta',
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
      setNotice(`${planName} activated for FREE (₹0)!`);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Could not update plan.');
    } finally {
      setBusyPlan(null);
    }
  };

  return (
    <SafeAreaView style={styles.root}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>Subscription Packs</Text>
        <Text style={styles.subtitle}>
          All packs are completely <Text style={styles.highlight}>FREE during our launch phase</Text>.
          Paid billing (Razorpay / Play Billing / App Store) can be enabled in a future release.
        </Text>

        {notice && (
          <View style={styles.noticeBox}>
            <Text style={styles.noticeText}>{notice}</Text>
          </View>
        )}

        {plans.map((plan) => {
          const isCurrent = currentSubscription?.planId === plan.id;
          const isBusy = busyPlan === plan.id;
          return (
            <View
              key={plan.id}
              style={[styles.planCard, isCurrent && styles.planCardActive]}
            >
              <View style={styles.planTopRow}>
                <View>
                  <Text style={styles.planName}>{plan.name}</Text>
                  <Text style={styles.planDuration}>
                    {plan.durationMonths === 1
                      ? '1 month validity'
                      : `${plan.durationMonths} months validity`}
                  </Text>
                </View>
                {plan.badgeText && (
                  <View style={[styles.badge, isCurrent && styles.badgeActive]}>
                    <Text style={styles.badgeText}>
                      {isCurrent ? 'Current Plan' : plan.badgeText}
                    </Text>
                  </View>
                )}
              </View>

              <View style={styles.priceRow}>
                <Text style={styles.priceNow}>₹{plan.launchPriceInr}</Text>
                <Text style={styles.priceStrike}>₹{plan.regularPriceInr}</Text>
                <Text style={styles.priceTag}>FREE LAUNCH</Text>
              </View>

              <View style={styles.featureList}>
                {plan.features.map((feat) => (
                  <Text key={feat} style={styles.featureItem}>
                    ✓ {feat}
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
                    {isCurrent ? 'Active on Your Account' : `Activate ${plan.name} (₹0)`}
                  </Text>
                )}
              </Pressable>
            </View>
          );
        })}

        {currentSubscription && (
          <View style={styles.footerCard}>
            <Text style={styles.footerText}>
              Active plan valid until{' '}
              <Text style={styles.footerStrong}>
                {new Date(currentSubscription.expiresAt).toLocaleDateString()}
              </Text>
              . No credit card or payment method is required right now.
            </Text>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0F172A' },
  content: { padding: 18, gap: 14 },
  title: { color: '#F8FAFC', fontSize: 24, fontWeight: '800' },
  subtitle: { color: '#94A3B8', fontSize: 13, lineHeight: 19 },
  highlight: { color: '#4ADE80', fontWeight: '700' },
  noticeBox: {
    backgroundColor: '#052E16',
    borderWidth: 1,
    borderColor: '#22C55E',
    borderRadius: 12,
    padding: 12,
  },
  noticeText: { color: '#BBF7D0', fontSize: 13, fontWeight: '600' },
  planCard: {
    backgroundColor: '#1E293B',
    borderRadius: 18,
    padding: 16,
    gap: 12,
    borderWidth: 1,
    borderColor: '#334155',
  },
  planCardActive: { borderColor: '#22C55E', borderWidth: 2 },
  planTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  planName: { color: '#F8FAFC', fontSize: 18, fontWeight: '800' },
  planDuration: { color: '#94A3B8', fontSize: 12, marginTop: 2 },
  badge: {
    backgroundColor: '#312E81',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  badgeActive: { backgroundColor: '#166534' },
  badgeText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
  priceRow: { flexDirection: 'row', alignItems: 'baseline', gap: 10 },
  priceNow: { color: '#4ADE80', fontSize: 30, fontWeight: '900' },
  priceStrike: { color: '#64748B', fontSize: 16, textDecorationLine: 'line-through' },
  priceTag: { color: '#86EFAC', fontSize: 11, fontWeight: '800' },
  featureList: { gap: 6 },
  featureItem: { color: '#CBD5E1', fontSize: 13, lineHeight: 18 },
  ctaBtn: {
    backgroundColor: '#2563EB',
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  ctaBtnCurrent: { backgroundColor: '#166534' },
  ctaText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  footerCard: {
    backgroundColor: '#1E293B',
    borderRadius: 12,
    padding: 12,
  },
  footerText: { color: '#94A3B8', fontSize: 12, lineHeight: 18, textAlign: 'center' },
  footerStrong: { color: '#F8FAFC', fontWeight: '700' },
});
