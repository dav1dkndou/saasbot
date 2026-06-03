'use client'
import { logger } from './logger';

interface TrialDebugInfo {
  userId: string;
  userEmail: string;
  profileId?: string;
  subscriptionStatus?: string;
  isTrialActive?: boolean;
  trialEndsAt?: string | null;
  hasActiveSubscription?: boolean;
  subscriptionDetails?: unknown;
  profileDetails?: unknown;
  errors?: string[];
}

type TrialDebugApiPayload = {
  profile?: {
    id?: string;
    email?: string;
    subscription_status?: string;
  };
  isTrialActive?: boolean;
  trialEndsAt?: string | null;
  hasActiveSubscription?: boolean;
  subscription?: unknown;
};

type TrialDebugApiResponse = {
  success: boolean;
  data?: TrialDebugApiPayload;
  error?: string;
};

type TrialHealthCheckResult = {
  healthy: boolean;
  issues: string[];
  recommendations: string[];
};

type TrialErrorRecord = {
  operation: string;
  error: unknown;
  context: Record<string, unknown>;
  timestamp: string;
  url: string;
  userAgent: string;
};

const TRIAL_ERRORS_STORAGE_KEY = 'trial-errors';

function isBrowser(): boolean {
  return typeof window !== 'undefined';
}

function toErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Unknown error';
}

function getRuntimeContext(): { url: string; userAgent: string } {
  if (!isBrowser()) {
    return { url: 'unknown', userAgent: 'unknown' };
  }

  return {
    url: window.location.href,
    userAgent: navigator.userAgent
  };
}

function appendStep(steps: string[], message: string): void {
  steps.push(message);
}

function createDebugInfo(userId: string): TrialDebugInfo {
  return {
    userId,
    userEmail: 'unknown',
    errors: []
  };
}

function extractIssueStatus(error: unknown): number | null {
  const status = (error as { response?: { status?: number } })?.response?.status;
  return typeof status === 'number' ? status : null;
}

function normalizeStoredErrors(value: unknown): TrialErrorRecord[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value as TrialErrorRecord[];
}

function pushStoredError(newError: TrialErrorRecord): void {
  const current = getStoredTrialErrors();
  const next = [...current, newError];
  const trimmed = next.slice(-10);
  localStorage.setItem(TRIAL_ERRORS_STORAGE_KEY, JSON.stringify(trimmed));
}

export async function debugTrialUser(userId: string): Promise<TrialDebugInfo> {
  const debugInfo = createDebugInfo(userId);

  try {
    logger.dev('[TrialDebug] Starting debug for userId:', userId);

    const { apiInstance } = await import('@/lib/axios');
    const endpoint = `/api/super-admin/users/debug-trial?userId=${encodeURIComponent(userId)}`;
    const { data } = await apiInstance.get<TrialDebugApiResponse>(endpoint, { withCredentials: true });

    if (!data.success) {
      debugInfo.errors?.push(`API returned error: ${data.error}`);
      return debugInfo;
    }

    const result = data.data;
    if (!result) {
      debugInfo.errors?.push('API returned empty debug payload');
      return debugInfo;
    }

    debugInfo.userEmail = result.profile?.email || 'unknown';
    debugInfo.profileId = result.profile?.id;
    debugInfo.subscriptionStatus = result.profile?.subscription_status;
    debugInfo.isTrialActive = result.isTrialActive;
    debugInfo.trialEndsAt = result.trialEndsAt;
    debugInfo.hasActiveSubscription = result.hasActiveSubscription;
    debugInfo.subscriptionDetails = result.subscription;
    debugInfo.profileDetails = result.profile;

    logger.dev('[TrialDebug] Debug info collected:', debugInfo);
    return debugInfo;
  } catch (error) {
    logger.error(' [TrialDebug] Error:', error);
    debugInfo.errors?.push(`Debug error: ${toErrorMessage(error)}`);
    return debugInfo;
  }
}

export async function testTrialDeactivation(userId: string): Promise<{
  success: boolean;
  error?: string;
  debugInfo?: TrialDebugInfo;
  steps: string[];
}> {
  const steps: string[] = [];

  try {
    appendStep(steps, ' Starting trial deactivation test...');

    appendStep(steps, ' Collecting current user state...');
    const debugInfo = await debugTrialUser(userId);

    if (debugInfo.errors && debugInfo.errors.length > 0) {
      appendStep(steps, ` Debug errors: ${debugInfo.errors.join(', ')}`);
      return {
        success: false,
        error: `Debug failed: ${debugInfo.errors.join(', ')}`,
        debugInfo,
        steps
      };
    }

    appendStep(steps, ` User found: ${debugInfo.userEmail}`);
    appendStep(steps, ` Trial active: ${debugInfo.isTrialActive}`);
    appendStep(steps, ` Subscription status: ${debugInfo.subscriptionStatus}`);

    if (!debugInfo.isTrialActive) {
      appendStep(steps, 'No active trial found - cannot deactivate');
      return {
        success: false,
        error: 'No active trial found for this user',
        debugInfo,
        steps
      };
    }

    appendStep(steps, 'Attempting trial deactivation...');

    const payload = {
      userId,
      action: 'deactivate',
      planSlug: 'pro'
    };

    const { apiInstance } = await import('@/lib/axios');
    const { data: result } = await apiInstance.post<{ success: boolean; error?: string }>('/api/super-admin/users/trial-management', payload, { withCredentials: true });

    appendStep(steps, ` API response: ${JSON.stringify(result)}`);

    if (!result.success) {
      appendStep(steps, ` Deactivation failed: ${result.error}`);
      return {
        success: false,
        error: result.error,
        debugInfo,
        steps
      };
    }

    appendStep(steps, ' Trial deactivation successful!');

    appendStep(steps, ' Verifying deactivation...');
    const postDebugInfo = await debugTrialUser(userId);

    if (postDebugInfo.isTrialActive) {
      appendStep(steps, 'Warning: Trial still appears active after deactivation');
    } else {
      appendStep(steps, ' Trial successfully deactivated');
    }

    return {
      success: true,
      debugInfo: postDebugInfo,
      steps
    };
  } catch (error) {
    const errorMessage = toErrorMessage(error);
    appendStep(steps, ` Test error: ${errorMessage}`);

    return {
      success: false,
      error: errorMessage,
      steps
    };
  }
}

export function logTrialDeactivationAttempt(userId: string, userEmail: string, action: 'activate' | 'deactivate', context: Record<string, unknown> = {}) {
  const runtime = getRuntimeContext();

  logger.dev(` [TrialDebug] ${action.toUpperCase()} attempt`);
  logger.dev('User ID:', userId);
  logger.dev('User Email:', userEmail);
  logger.dev('Action:', action);
  logger.dev('Context:', context);
  logger.dev('Timestamp:', new Date().toISOString());
  logger.dev('URL:', runtime.url);
  logger.dev('User Agent:', runtime.userAgent);
}

export async function checkTrialDeactivationHealth(): Promise<TrialHealthCheckResult> {
  const issues: string[] = [];
  const recommendations: string[] = [];

  try {
    const { apiInstance } = await import('@/lib/axios');

    // Check API endpoint accessibility
    try {
      await apiInstance.options('/api/super-admin/users/trial-management', {
        withCredentials: true
      });
    } catch (optionsError) {
      if (extractIssueStatus(optionsError) !== 405) {
        issues.push('Trial management API endpoint not accessible');
        recommendations.push('Check API route configuration and middleware');
      }
    }

    // Check authentication
    try {
      await apiInstance.get('/api/super-admin/auth/verify', {
        withCredentials: true
      });
    } catch (_authError) {
      issues.push('Super Admin authentication not working');
    }

    const pathname = isBrowser() ? window.location.pathname : '';
    if (!pathname.startsWith('/super-admin')) {
      issues.push('Not on Super Admin pages');
      recommendations.push('Navigate to Super Admin section first');
    }
  } catch (error) {
    issues.push(`Health check failed: ${toErrorMessage(error)}`);
    recommendations.push('Check network connectivity and server status');
  }

  return {
    healthy: issues.length === 0,
    issues,
    recommendations
  };
}

export function reportTrialError(operation: string, error: unknown, context: Record<string, unknown> = {}) {
  const runtime = getRuntimeContext();
  const errorReport: TrialErrorRecord = {
    operation,
    error:
      error instanceof Error
        ? {
          name: error.name,
          message: error.message,
          stack: error.stack
        }
        : error,
    context,
    timestamp: new Date().toISOString(),
    url: runtime.url,
    userAgent: runtime.userAgent
  };

  logger.error(' [TrialError] Operation failed:', errorReport);

  if (isBrowser()) {
    try {
      pushStoredError(errorReport);
    } catch (storageError) {
      logger.warn('Could not store error in localStorage:', storageError);
    }
  }

  return errorReport;
}

export function getStoredTrialErrors(): TrialErrorRecord[] {
  if (!isBrowser()) {
    return [];
  }

  try {
    const raw = JSON.parse(localStorage.getItem(TRIAL_ERRORS_STORAGE_KEY) || '[]') as unknown;
    return normalizeStoredErrors(raw);
  } catch (error) {
    logger.warn('Could not retrieve stored errors:', error);
    return [];
  }
}

export function clearStoredTrialErrors(): void {
  if (!isBrowser()) {
    return;
  }

  try {
    localStorage.removeItem(TRIAL_ERRORS_STORAGE_KEY);
    logger.dev('[TrialDebug] Cleared stored errors');
  } catch (error) {
    logger.warn('Could not clear stored errors:', error);
  }
}
