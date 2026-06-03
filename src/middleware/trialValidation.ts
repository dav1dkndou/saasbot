import { logger } from '@/lib/logger';
import { createRouteHandlerSupabase } from '@/lib/supabase';
import { NextRequest, NextResponse } from 'next/server';
import { getTrialStatus, canAccessFeature } from '@/lib/trial-utils';
import type { TrialStatus } from '@/types/trial';

type RequiredPlan = 'free' | 'basic' | 'pro';

type TrialValidatedHandler<TContext = unknown> = (
  req: NextRequest,
  context?: TContext
) => Promise<NextResponse>;

interface TrialAwareRequest extends NextRequest {
  trialStatus?: TrialStatus | null;
}

interface TrialValidationResult {
  isValid: boolean;
  trialStatus: TrialStatus | null;
  error?: string;
  shouldBlock: boolean;
}

export async function validateTrialAccess(requiredPlan: RequiredPlan = 'basic'): Promise<TrialValidationResult> {
  try {
    const supabase = await createRouteHandlerSupabase();

    const {
      data: { user },
      error: authError
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return {
        isValid: false,
        trialStatus: null,
        error: 'Authentication required',
        shouldBlock: true
      };
    }

    const { data: profile, error: profileError } = await supabase.from('profiles').select('id, subscription_plan, subscription_status').eq('user_id', user.id).single();

    if (profileError || !profile) {
      return {
        isValid: false,
        trialStatus: null,
        error: 'User profile not found',
        shouldBlock: true
      };
    }

    const { data: subscription, error: subscriptionError } = await supabase.from('user_subscriptions').select('is_trial, trial_started_at, trial_ends_at, status').eq('user_id', profile.id).eq('status', 'active').maybeSingle();

    if (subscriptionError) {
      console.error(' [TrialValidation] Error fetching subscription:', subscriptionError);
      return {
        isValid: false,
        trialStatus: null,
        error: 'Error checking subscription status',
        shouldBlock: true
      };
    }

    let trialStatus: TrialStatus;

    if (subscription) {
      trialStatus = getTrialStatus(subscription);

      if (trialStatus.isTrialExpired) {
        logger.dev('[TrialValidation] Auto-deactivating bots for expired trial user');

        const { error: botError } = await supabase.from('bots').update({ status: 'inactive' }).eq('user_id', user.id).eq('status', 'active');

        if (botError) {
          console.error(' [TrialValidation] Error deactivating bots:', botError);
        }
      }
    } else {
      trialStatus = {
        isOnTrial: false,
        isTrialExpired: false,
        daysRemaining: 0,
        trialStartDate: null,
        trialEndDate: null,
        canAccessFeatures: profile.subscription_plan !== 'free'
      };
    }

    const canAccess = canAccessFeature(trialStatus, requiredPlan);

    return {
      isValid: canAccess,
      trialStatus,
      shouldBlock: !canAccess
    };
  } catch (error) {
    console.error(' [TrialValidation] Unexpected error:', error);
    return {
      isValid: false,
      trialStatus: null,
      error: 'Internal server error',
      shouldBlock: true
    };
  }
}

export function withTrialValidation<TContext = unknown>(
  handler: TrialValidatedHandler<TContext>,
  requiredPlan: RequiredPlan = 'basic'
) {
  return async (req: NextRequest, context?: TContext): Promise<NextResponse> => {
    const validation = await validateTrialAccess(requiredPlan);

    if (validation.shouldBlock) {
      return NextResponse.json(
        {
          error: validation.error || 'Access denied',
          code: 'TRIAL_ACCESS_DENIED',
          requiredPlan,
          trialStatus: validation.trialStatus
        },
        { status: 403 }
      );
    }

    const requestWithTrial = req as TrialAwareRequest;
    requestWithTrial.trialStatus = validation.trialStatus;

    return handler(requestWithTrial, context);
  };
}

export const trialErrorResponses = {
  trialExpired: (trialStatus?: TrialStatus) =>
    NextResponse.json(
      {
        error: 'Trial period has expired',
        code: 'TRIAL_EXPIRED',
        trialStatus,
        action: 'upgrade_required'
      },
      { status: 403 }
    ),

  planRequired: (requiredPlan: string, currentPlan?: string) =>
    NextResponse.json(
      {
        error: `${requiredPlan} plan required`,
        code: 'PLAN_REQUIRED',
        requiredPlan,
        currentPlan,
        action: 'upgrade_required'
      },
      { status: 403 }
    ),

  noSubscription: () =>
    NextResponse.json(
      {
        error: 'Active subscription required',
        code: 'NO_SUBSCRIPTION',
        action: 'subscription_required'
      },
      { status: 403 }
    )
};

export async function getRequestTrialStatus(request: NextRequest): Promise<TrialStatus | null> {
  const requestWithTrial = request as TrialAwareRequest;
  if (requestWithTrial.trialStatus !== undefined) {
    return requestWithTrial.trialStatus;
  }

  const trialStatusHeader = request.headers.get('x-trial-status');

  if (trialStatusHeader) {
    try {
      return JSON.parse(trialStatusHeader);
    } catch {
      return null;
    }
  }

  const validation = await validateTrialAccess('free');
  return validation.trialStatus;
}
