'use client';

import { useState, useEffect, useCallback } from 'react';
import { createClientComponentClient } from '@supabase/auth-helpers-nextjs';
import { getTrialStatus, canAccessFeature } from '@/lib/trial-utils';
import type { Database } from '@/lib/supabase';
import { getSessionCached } from '@/lib/session-cache';
import { UseTrialResult } from '@/types/custom-hook';
import { TrialStatus } from '@/types/trial';

type ProfileRow = {
  id: string;
  subscription_plan: 'free' | 'basic' | 'pro' | null;
};

type SubscriptionRow = {
  is_trial?: boolean;
  trial_started_at?: string | null;
  trial_ends_at?: string | null;
  status?: string;
};

function createFreeLikeTrialStatus(canAccessFeatures: boolean): TrialStatus {
  return {
    isOnTrial: false,
    isTrialExpired: false,
    daysRemaining: 0,
    trialStartDate: null,
    trialEndDate: null,
    canAccessFeatures
  };
}

export function useTrial(): UseTrialResult {
  const [trialStatus, setTrialStatus] = useState<TrialStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const supabase = createClientComponentClient<Database>();

  const loadTrialStatus = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      const { session } = await getSessionCached();
      if (!session?.user) {
        setTrialStatus(null);
        return;
      }

      const authUserId = session.user.id;
      const { data: profileData } = await supabase
        .from('profiles')
        .select('id, subscription_plan')
        .eq('user_id', authUserId)
        .single();

      const profile = profileData as ProfileRow | null;

      if (!profile) {
        throw new Error('Profile tidak ditemukan');
      }

      const { data: subscriptionData } = await supabase
        .from('user_subscriptions')
        .select('is_trial, trial_started_at, trial_ends_at, status')
        .eq('user_id', profile.id)
        .eq('status', 'active')
        .maybeSingle();

      const subscription = subscriptionData as SubscriptionRow | null;

      if (subscription) {
        setTrialStatus(getTrialStatus(subscription));
        return;
      }

      setTrialStatus(createFreeLikeTrialStatus(profile.subscription_plan !== 'free'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat status trial');
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  const canAccess = useCallback(
    (requiredPlan: 'free' | 'basic' | 'pro' = 'basic') => {
      if (!trialStatus) return false;
      return canAccessFeature(trialStatus, requiredPlan);
    },
    [trialStatus]
  );

  const refreshTrialStatus = useCallback(async () => {
    await loadTrialStatus();
  }, [loadTrialStatus]);

  useEffect(() => {
    loadTrialStatus();
  }, [loadTrialStatus]);

  const shouldShowModal = trialStatus?.isTrialExpired || false;
  const shouldBlockAccess = trialStatus?.isTrialExpired || false;

  return {
    trialStatus,
    loading,
    error,
    canAccess,
    refreshTrialStatus,
    shouldShowModal,
    shouldBlockAccess
  };
}

export function checkFeatureAccess(
  trialStatus: TrialStatus | null,
  _requiredPlan: 'free' | 'basic' | 'pro' = 'basic'
): boolean {
  if (!trialStatus) return false;
  if (trialStatus.isOnTrial && !trialStatus.isTrialExpired) return true;
  if (trialStatus.isTrialExpired) return false;
  return trialStatus.canAccessFeatures;
}

export interface TrialProtectionState {
  isProtected: boolean;
  isExpired: boolean;
  daysRemaining: number;
  canAccess: boolean;
  showUpgradePrompt: boolean;
}
