import type {
  CaptureWarning,
  FitPreference,
  MeasurementKey,
  NormalizedMeasurement,
  SizeRegion,
  SizingBlock,
  UnitPreference,
  GarmentRecommendation,
  ConfidenceBand,
} from '../../../../packages/sizing-engine/src/types.ts';

export interface ConsentDto {
  id: string;
  policyVersion: string;
  grantedAt: string;
  retentionTtlMinutes: number;
}

export interface ProfileDto {
  id: string;
  displayName: string;
  relationship: 'self' | 'partner' | 'child' | 'parent' | 'other';
  sizingBlock: SizingBlock;
  preferredUnit: UnitPreference;
  preferredRegion: SizeRegion;
  defaultFitPreference: FitPreference;
  heightAnchorCm: number | null;
  weightAnchorKg: number | null;
  manualCollarCm: number | null;
  createdAt: string;
}

export interface PresignedSlotDto {
  objectKey: string;
  uploadUrl: string;
  expiresAt: string;
  maxBytes: number;
  requiredHeaders: Record<string, string>;
}

export interface CreateScanResponseDto {
  scanId: string;
  status: 'pending_upload';
  front: PresignedSlotDto;
  side: PresignedSlotDto;
}

export interface ScanResultDto {
  scanId: string;
  status: string;
  overallConfidencePct: number;
  overallConfidenceBand: ConfidenceBand;
  photosDeletedAt: string | null;
  fitPref: FitPreference;
  region: SizeRegion;
  edgeCaseWarnings: string[];
  measurements: NormalizedMeasurement[];
  recommendations: GarmentRecommendation[];
}

export interface HistoryPointDto {
  scanId: string;
  profileId: string;
  recordedAt: string;
  key: MeasurementKey;
  valueCm: number;
  valueIn: number;
  stdDevCm: number;
}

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

export interface UserSubscriptionDto {
  id: string;
  planId: SubscriptionPlanId;
  planName: string;
  status: 'active' | 'cancelled' | 'expired';
  amountPaidInr: number;
  paymentProvider: string;
  startedAt: string;
  expiresAt: string;
}

export interface CustomerUserDto {
  id: string;
  fullName: string;
  email: string | null;
  phoneNumber: string | null;
  avatarUrl: string | null;
  authProvider: 'email' | 'phone' | 'google';
  createdAt: string;
  subscription: UserSubscriptionDto | null;
}

export interface AuthResponseDto {
  token: string;
  user: CustomerUserDto;
}

export const DEFAULT_API_BASE_URL =
  (typeof process !== 'undefined' && process.env?.EXPO_PUBLIC_API_BASE_URL) ||
  'https://tailorlens-api.onrender.com';

export class TailorLensApiClient {
  private readonly baseUrl: string;
  private readonly getAuthToken: () => Promise<string | null>;

  constructor(
    baseUrl: string = DEFAULT_API_BASE_URL,
    getAuthToken: () => Promise<string | null> = async () => null,
  ) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.getAuthToken = getAuthToken;
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const token = await this.getAuthToken();
    const res = await fetch(`${this.baseUrl}${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(init.headers ?? {}),
      },
    });
    if (!res.ok) {
      const body = await res.text();
      throw new Error(`TailorLens API ${res.status} (${path}): ${body}`);
    }
    return (await res.json()) as T;
  }

  recordConsent(input: {
    policyVersion: string;
    retentionTtlMinutes?: number;
    appVersion?: string;
  }): Promise<ConsentDto> {
    return this.request<ConsentDto>('/v1/consents/biometric', {
      method: 'POST',
      body: JSON.stringify({ ...input, accepted: true }),
    });
  }

  listProfiles(): Promise<ProfileDto[]> {
    return this.request<ProfileDto[]>('/v1/profiles');
  }

  createProfile(input: {
    displayName: string;
    relationship?: ProfileDto['relationship'];
    sizingBlock: SizingBlock;
    preferredUnit: UnitPreference;
    preferredRegion?: SizeRegion;
    defaultFitPreference?: FitPreference;
    heightAnchorCm?: number | null;
    weightAnchorKg?: number | null;
  }): Promise<ProfileDto> {
    return this.request<ProfileDto>('/v1/profiles', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  createScan(input: {
    profileId: string;
    consentId: string;
    heightAnchorCm?: number | null;
    weightAnchorKg?: number | null;
  }): Promise<CreateScanResponseDto> {
    return this.request<CreateScanResponseDto>('/v1/scans', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  async uploadFrameToSignedUrl(slot: PresignedSlotDto, fileBlob: Blob): Promise<void> {
    const res = await fetch(slot.uploadUrl, {
      method: 'PUT',
      headers: slot.requiredHeaders,
      body: fileBlob,
    });
    if (!res.ok) {
      throw new Error(`Direct upload failed with status ${res.status}`);
    }
  }

  async warmup(): Promise<void> {
    try {
      await fetch(`${this.baseUrl}/health`, { method: 'GET' });
    } catch {
      // Best-effort wakeup for sleeping free-tier hosts.
    }
  }

  completeScanUpload(
    scanId: string,
    payload: {
      captureWarnings?: CaptureWarning[];
      frontImageBase64?: string | null;
      sideImageBase64?: string | null;
      sync?: boolean;
      fitPref?: FitPreference;
      region?: SizeRegion;
    } = {},
  ): Promise<ScanResultDto> {
    return this.request<ScanResultDto>(`/v1/scans/${scanId}/complete`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  getResults(scanId: string, fitPref?: FitPreference, region?: SizeRegion): Promise<ScanResultDto> {
    const params = new URLSearchParams();
    if (fitPref) params.set('fitPref', fitPref);
    if (region) params.set('region', region);
    const qs = params.toString();
    return this.request<ScanResultDto>(`/v1/scans/${scanId}/results${qs ? `?${qs}` : ''}`);
  }

  overrideCollar(input: {
    scanId: string;
    value: number;
    unit: UnitPreference;
    fitPref?: FitPreference;
    region?: SizeRegion;
  }): Promise<ScanResultDto> {
    return this.request<ScanResultDto>(`/v1/scans/${input.scanId}/collar-override`, {
      method: 'PATCH',
      body: JSON.stringify({
        value: input.value,
        unit: input.unit,
        fitPref: input.fitPref,
        region: input.region,
      }),
    });
  }

  getHistory(profileId: string, key?: MeasurementKey): Promise<{ profileId: string; points: HistoryPointDto[] }> {
    const qs = key ? `?key=${encodeURIComponent(key)}` : '';
    return this.request(`/v1/profiles/${profileId}/history${qs}`);
  }

  // --- Phase 2: Auth, Profile & Subscriptions ---
  signup(input: {
    fullName: string;
    email?: string | null;
    phoneNumber?: string | null;
    password: string;
  }): Promise<AuthResponseDto> {
    return this.request<AuthResponseDto>('/v1/auth/signup', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  login(input: { identifier: string; password: string }): Promise<AuthResponseDto> {
    return this.request<AuthResponseDto>('/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  loginWithGoogle(input: {
    email: string;
    fullName?: string;
    avatarUrl?: string | null;
  }): Promise<AuthResponseDto> {
    return this.request<AuthResponseDto>('/v1/auth/google', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  updateMe(input: {
    fullName?: string;
    email?: string | null;
    phoneNumber?: string | null;
    avatarUrl?: string | null;
  }): Promise<CustomerUserDto> {
    return this.request<CustomerUserDto>('/v1/auth/me', {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  }

  listSubscriptionPlans(): Promise<{
    currency: string;
    allPlansFreeForLaunch: boolean;
    plans: SubscriptionPlanDto[];
  }> {
    return this.request('/v1/subscriptions/plans');
  }

  activateSubscription(planId: SubscriptionPlanId): Promise<UserSubscriptionDto> {
    return this.request<UserSubscriptionDto>('/v1/subscriptions/activate', {
      method: 'POST',
      body: JSON.stringify({ planId }),
    });
  }
}
