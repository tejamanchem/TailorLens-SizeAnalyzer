import { randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';

export type SubscriptionPlanId = 'monthly' | 'half_yearly' | 'yearly';

export interface SubscriptionPlanDto {
  id: SubscriptionPlanId;
  name: string;
  durationMonths: number;
  regularPriceInr: number;
  launchPriceInr: number;
  isFreeLaunch: boolean;
  badgeText: string | null;
  features: string[];
}

export interface UserSubscriptionRecord {
  id: string;
  userId: string;
  planId: SubscriptionPlanId;
  planName: string;
  status: 'active' | 'cancelled' | 'expired';
  amountPaidInr: number;
  paymentProvider: 'launch_free' | 'razorpay' | 'stripe';
  startedAt: string;
  expiresAt: string;
}

export interface CustomerUserRecord {
  id: string;
  fullName: string;
  email: string | null;
  phoneNumber: string | null;
  avatarUrl: string | null;
  authProvider: 'email' | 'phone' | 'google';
  passwordHash: string | null;
  createdAt: string;
}

export interface PublicCustomerUserDto {
  id: string;
  fullName: string;
  email: string | null;
  phoneNumber: string | null;
  avatarUrl: string | null;
  authProvider: 'email' | 'phone' | 'google';
  createdAt: string;
  subscription: UserSubscriptionRecord | null;
}

export const SUBSCRIPTION_PLANS: readonly SubscriptionPlanDto[] = [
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
      'Free launch rate locked during beta',
    ],
  },
];

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const derived = scryptSync(password, salt, 64);
  const stored = Buffer.from(keyHex, 'hex');
  return stored.length === derived.length && timingSafeEqual(derived, stored);
}

export class AuthError extends Error {
  readonly code: string;
  readonly statusCode: number;

  constructor(code: string, message: string, statusCode = 400) {
    super(message);
    this.code = code;
    this.statusCode = statusCode;
  }
}

/**
 * In-memory Auth & Subscription service mirroring `002_phase2_auth_subscriptions.sql`.
 * All plans activate free during launch (`paymentProvider: 'launch_free'`).
 */
export class AuthSubscriptionService {
  private readonly users = new Map<string, CustomerUserRecord>();
  private readonly usersByEmail = new Map<string, string>();
  private readonly usersByPhone = new Map<string, string>();
  private readonly sessions = new Map<string, string>(); // token -> userId
  private readonly subscriptions = new Map<string, UserSubscriptionRecord>(); // userId -> active sub

  private toPublic(user: CustomerUserRecord): PublicCustomerUserDto {
    return {
      id: user.id,
      fullName: user.fullName,
      email: user.email,
      phoneNumber: user.phoneNumber,
      avatarUrl: user.avatarUrl,
      authProvider: user.authProvider,
      createdAt: user.createdAt,
      subscription: this.subscriptions.get(user.id) ?? null,
    };
  }

  private issueToken(userId: string): string {
    const token = randomBytes(32).toString('hex');
    this.sessions.set(token, userId);
    return token;
  }

  private normalizeEmail(email?: string | null): string | null {
    const clean = email?.trim().toLowerCase();
    return clean ? clean : null;
  }

  private normalizePhone(phone?: string | null): string | null {
    const clean = phone?.replace(/[^\d+]/g, '').trim();
    return clean ? clean : null;
  }

  listPlans(): readonly SubscriptionPlanDto[] {
    return SUBSCRIPTION_PLANS;
  }

  activatePlan(userId: string, planId: SubscriptionPlanId): UserSubscriptionRecord {
    const plan = SUBSCRIPTION_PLANS.find((p) => p.id === planId);
    if (!plan) throw new AuthError('PLAN_NOT_FOUND', 'Subscription plan not found.', 404);
    if (!this.users.has(userId)) throw new AuthError('USER_NOT_FOUND', 'User not found.', 404);

    const started = new Date();
    const expires = new Date(started);
    expires.setMonth(expires.getMonth() + plan.durationMonths);

    const record: UserSubscriptionRecord = {
      id: randomUUID(),
      userId,
      planId: plan.id,
      planName: plan.name,
      status: 'active',
      amountPaidInr: plan.isFreeLaunch ? 0 : plan.regularPriceInr,
      paymentProvider: 'launch_free',
      startedAt: started.toISOString(),
      expiresAt: expires.toISOString(),
    };
    this.subscriptions.set(userId, record);
    return record;
  }

  signup(input: {
    fullName: string;
    email?: string | null;
    phoneNumber?: string | null;
    password: string;
  }): { token: string; user: PublicCustomerUserDto } {
    const email = this.normalizeEmail(input.email);
    const phone = this.normalizePhone(input.phoneNumber);

    if (!email && !phone) {
      throw new AuthError('CONTACT_REQUIRED', 'Please provide an email address or phone number.');
    }
    if (input.password.length < 6) {
      throw new AuthError('WEAK_PASSWORD', 'Password must be at least 6 characters.');
    }
    if (email && this.usersByEmail.has(email)) {
      throw new AuthError('ACCOUNT_EXISTS', 'An account with this email already exists.', 409);
    }
    if (phone && this.usersByPhone.has(phone)) {
      throw new AuthError('ACCOUNT_EXISTS', 'An account with this phone number already exists.', 409);
    }

    const user: CustomerUserRecord = {
      id: randomUUID(),
      fullName: input.fullName.trim() || 'TailorLens Member',
      email,
      phoneNumber: phone,
      avatarUrl: null,
      authProvider: email ? 'email' : 'phone',
      passwordHash: hashPassword(input.password),
      createdAt: new Date().toISOString(),
    };

    this.users.set(user.id, user);
    if (email) this.usersByEmail.set(email, user.id);
    if (phone) this.usersByPhone.set(phone, user.id);

    // Every new member starts on the free Yearly Launch Pack automatically.
    this.activatePlan(user.id, 'yearly');
    const token = this.issueToken(user.id);
    return { token, user: this.toPublic(user) };
  }

  login(input: {
    identifier: string;
    password: string;
  }): { token: string; user: PublicCustomerUserDto } {
    const raw = input.identifier.trim();
    const userId = raw.includes('@')
      ? this.usersByEmail.get(raw.toLowerCase())
      : this.usersByPhone.get(this.normalizePhone(raw) ?? '');

    if (!userId) {
      throw new AuthError('INVALID_CREDENTIALS', 'Invalid email/phone or password.', 401);
    }
    const user = this.users.get(userId)!;
    if (!user.passwordHash || !verifyPassword(input.password, user.passwordHash)) {
      throw new AuthError('INVALID_CREDENTIALS', 'Invalid email/phone or password.', 401);
    }

    const token = this.issueToken(user.id);
    return { token, user: this.toPublic(user) };
  }

  loginWithGoogle(input: {
    email: string;
    fullName?: string;
    avatarUrl?: string | null;
  }): { token: string; user: PublicCustomerUserDto } {
    const email = this.normalizeEmail(input.email);
    if (!email) throw new AuthError('EMAIL_REQUIRED', 'Google account email is required.');

    let userId = this.usersByEmail.get(email);
    let user: CustomerUserRecord;
    if (userId) {
      user = this.users.get(userId)!;
    } else {
      user = {
        id: randomUUID(),
        fullName: input.fullName?.trim() || email.split('@')[0]!,
        email,
        phoneNumber: null,
        avatarUrl: input.avatarUrl ?? null,
        authProvider: 'google',
        passwordHash: null,
        createdAt: new Date().toISOString(),
      };
      this.users.set(user.id, user);
      this.usersByEmail.set(email, user.id);
      this.activatePlan(user.id, 'yearly');
    }

    const token = this.issueToken(user.id);
    return { token, user: this.toPublic(user) };
  }

  getUserIdFromToken(token?: string | null): string | null {
    if (!token) return null;
    return this.sessions.get(token) ?? null;
  }

  getMe(userId: string): PublicCustomerUserDto | null {
    const user = this.users.get(userId);
    return user ? this.toPublic(user) : null;
  }

  updateProfile(
    userId: string,
    patch: {
      fullName?: string;
      email?: string | null;
      phoneNumber?: string | null;
      avatarUrl?: string | null;
    },
  ): PublicCustomerUserDto {
    const user = this.users.get(userId);
    if (!user) throw new AuthError('USER_NOT_FOUND', 'User not found.', 404);

    if (patch.fullName !== undefined && patch.fullName.trim()) {
      user.fullName = patch.fullName.trim();
    }
    if (patch.email !== undefined) {
      const nextEmail = this.normalizeEmail(patch.email);
      if (user.email && user.email !== nextEmail) this.usersByEmail.delete(user.email);
      if (nextEmail) this.usersByEmail.set(nextEmail, user.id);
      user.email = nextEmail;
    }
    if (patch.phoneNumber !== undefined) {
      const nextPhone = this.normalizePhone(patch.phoneNumber);
      if (user.phoneNumber && user.phoneNumber !== nextPhone) this.usersByPhone.delete(user.phoneNumber);
      if (nextPhone) this.usersByPhone.set(nextPhone, user.id);
      user.phoneNumber = nextPhone;
    }
    if (patch.avatarUrl !== undefined) {
      user.avatarUrl = patch.avatarUrl;
    }
    return this.toPublic(user);
  }
}
