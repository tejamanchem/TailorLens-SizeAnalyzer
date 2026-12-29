import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { AuthError, AuthSubscriptionService } from '../src/services/auth.ts';

describe('Phase 2 Auth & Subscriptions', () => {
  it('supports email signup, login, duplicate guard, and default free yearly launch pack', () => {
    const svc = new AuthSubscriptionService();
    const { token, user } = svc.signup({
      fullName: 'Arjun Kumar',
      email: 'arjun@example.com',
      password: 'strongpassword',
    });

    assert.ok(token.length > 20);
    assert.equal(user.email, 'arjun@example.com');
    assert.equal(user.subscription?.planId, 'yearly');
    assert.equal(user.subscription?.amountPaidInr, 0);

    const logged = svc.login({ identifier: 'arjun@example.com', password: 'strongpassword' });
    assert.equal(logged.user.id, user.id);

    assert.throws(
      () => svc.login({ identifier: 'arjun@example.com', password: 'wrong' }),
      AuthError,
    );
    assert.throws(
      () => svc.signup({ fullName: 'Dup', email: 'arjun@example.com', password: 'strongpassword' }),
      AuthError,
    );
  });

  it('supports phone signup + switching free plans + Google login + profile avatar updates', () => {
    const svc = new AuthSubscriptionService();
    const { user } = svc.signup({
      fullName: 'Maya Rao',
      phoneNumber: '+91 98765 43210',
      password: 'secretpassword',
    });
    assert.equal(user.phoneNumber, '+919876543210');

    const plans = svc.listPlans();
    assert.equal(plans.length, 3);
    assert.ok(plans.every((p) => p.isFreeLaunch && p.launchPriceInr === 0));

    const monthly = svc.activatePlan(user.id, 'monthly');
    assert.equal(monthly.planId, 'monthly');
    assert.equal(monthly.amountPaidInr, 0);

    const half = svc.activatePlan(user.id, 'half_yearly');
    assert.equal(half.planId, 'half_yearly');

    const updated = svc.updateProfile(user.id, {
      fullName: 'Maya R.',
      avatarUrl: 'file:///avatar.jpg',
    });
    assert.equal(updated.fullName, 'Maya R.');
    assert.equal(updated.avatarUrl, 'file:///avatar.jpg');

    const g = svc.loginWithGoogle({ email: 'maya.google@example.com', fullName: 'Maya Google' });
    assert.equal(g.user.authProvider, 'google');
    assert.equal(g.user.subscription?.amountPaidInr, 0);
  });
});
