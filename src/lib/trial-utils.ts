import { logger } from './logger';
import { TrialStatus } from '@/types/trial';

type TrialMessage = {
  title: string;
  message: string;
  type: 'success' | 'warning' | 'danger';
  urgency: 'low' | 'medium' | 'high';
};

type SubscriptionTrialInput = {
  is_trial?: boolean;
  trial_started_at?: string | null;
  trial_ends_at?: string | null;
  status?: string;
};

const DAY_IN_MS = 1000 * 60 * 60 * 24;

function parseDate(dateInput: string | null): Date | null {
  if (!dateInput) {
    return null;
  }

  const parsed = new Date(dateInput);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function stripTime(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function getNow(): Date {
  return new Date();
}

function getTrialActiveMessage(daysRemaining: number): TrialMessage {
  if (daysRemaining <= 1) {
    return {
      title: ' Trial Berakhir Hari Ini',
      message: `Trial ${daysRemaining === 0 ? 'berakhir hari ini' : 'berakhir besok'}! Setelah itu, akun akan otomatis downgrade ke Free Plan.`,
      type: 'danger',
      urgency: 'high'
    };
  }

  if (daysRemaining <= 3) {
    return {
      title: 'Trial Segera Berakhir',
      message: `Trial berakhir dalam ${daysRemaining} hari. Upgrade sekarang untuk tetap aktifkan bot Anda.`,
      type: 'warning',
      urgency: 'medium'
    };
  }

  if (daysRemaining <= 7) {
    return {
      title: ' Pengingat Trial',
      message: `Anda memiliki ${daysRemaining} hari trial tersisa. Jelajahi semua fitur sebelum berakhir!`,
      type: 'warning',
      urgency: 'low'
    };
  }

  return {
    title: ' Masa Trial Aktif',
    message: `Nikmati ${daysRemaining} hari trial Anda. Coba semua fitur premium!`,
    type: 'success',
    urgency: 'low'
  };
}

export function calculateTrialDaysRemaining(trialEndsAt: string | null): number {
  const endDate = parseDate(trialEndsAt);
  if (!endDate) {
    return 0;
  }

  try {
    const endDateOnly = stripTime(endDate);
    const nowDateOnly = stripTime(getNow());

    const diffInMs = endDateOnly.getTime() - nowDateOnly.getTime();
    const diffInDays = Math.ceil(diffInMs / DAY_IN_MS);

    return diffInDays;
  } catch (error) {
    logger.error('Error calculating trial days:', error);
    return 0;
  }
}

export function isTrialExpired(trialEndsAt: string | null): boolean {
  const endDate = parseDate(trialEndsAt);
  if (!endDate) {
    return false;
  }

  try {
    const now = getNow();
    return now > endDate;
  } catch (error) {
    logger.error('Error checking trial expiry:', error);
    return false;
  }
}

export function getTrialStatus(subscriptionData: SubscriptionTrialInput): TrialStatus {
  const { is_trial = false, trial_started_at = null, trial_ends_at = null, status = 'active' } = subscriptionData;

  const trialStartDate = parseDate(trial_started_at);
  const trialEndDate = parseDate(trial_ends_at);
  const daysRemaining = calculateTrialDaysRemaining(trial_ends_at);
  const expired = isTrialExpired(trial_ends_at);

  return {
    isOnTrial: is_trial && !expired,
    isTrialExpired: is_trial && expired,
    daysRemaining,
    trialStartDate,
    trialEndDate,
    canAccessFeatures: status === 'active' && (!is_trial || !expired)
  };
}

export function formatTrialMessage(trialStatus: TrialStatus): TrialMessage {
  const { isOnTrial, isTrialExpired, daysRemaining, isEligibleForTrial } = trialStatus;

  if (isEligibleForTrial && !isOnTrial && !isTrialExpired) {
    return {
      title: ' Trial Gratis Tersedia',
      message: 'Mulai trial gratis 7 hari untuk mengakses semua fitur premium!',
      type: 'success',
      urgency: 'medium'
    };
  }

  if (isTrialExpired) {
    return {
      title: ' Trial Berakhir - Free Plan Aktif',
      message: 'Trial berakhir. Akun Anda sekarang di Free Plan. Upgrade untuk mengaktifkan bot dan fitur premium.',
      type: 'danger',
      urgency: 'high'
    };
  }

  if (isOnTrial) {
    return getTrialActiveMessage(daysRemaining);
  }

  return {
    title: ' Upgrade Available',
    message: 'Mulai trial gratis untuk mengakses semua fitur premium.',
    type: 'success',
    urgency: 'low'
  };
}

export function canAccessFeature(trialStatus: TrialStatus, requiredPlan: 'free' | 'basic' | 'pro' = 'basic'): boolean {
  if (trialStatus.isTrialExpired) {
    return requiredPlan === 'free';
  }

  return trialStatus.canAccessFeatures;
}

export function getTrialReminderDates(trialEndsAt: string | null): Date[] {
  const endDate = parseDate(trialEndsAt);
  if (!endDate) {
    return [];
  }

  try {
    const now = getNow();
    return [
      new Date(endDate.getTime() - 3 * DAY_IN_MS),
      new Date(endDate.getTime() - 1 * DAY_IN_MS),
      endDate
    ].filter((date) => date > now);
  } catch (error) {
    logger.error('Error generating reminder dates:', error);
    return [];
  }
}
