import { createServiceRoleSupabase } from '@/lib/supabase';
import { logger } from '@/lib/logger';

type TrialStatusResult = {
  hasActiveTrial: boolean;
  trialEndsAt: string | null;
  planName: string | null;
  daysRemaining: number | null;
};

const DEFAULT_TRIAL_STATUS: TrialStatusResult = {
  hasActiveTrial: false,
  trialEndsAt: null,
  planName: null,
  daysRemaining: null
};

async function getProfileByUserId(authUserId: string) {
  const supabase = createServiceRoleSupabase();

  return supabase
    .from('profiles')
    .select('id, subscription_plan, subscription_status')
    .eq('user_id', authUserId)
    .single();
}

export async function autoActivateTrial(_authUserId: string, _planSlug: 'basic' | 'pro' = 'basic'): Promise<boolean> {
  logger.dev('[AutoTrial] Trial system disabled. Users start on FREE plan directly.');
  return true;
}

export async function checkAndActivateTrial(authUserId: string): Promise<boolean> {
  try {
    logger.dev(`[CheckTrial] Assigning FREE plan for user: ${authUserId}`);

    const supabase = createServiceRoleSupabase();
    const { data: profile, error: profileError } = await getProfileByUserId(authUserId);

    if (profileError || !profile) {
      logger.error('[CheckTrial] Profile not found:', profileError);
      return false;
    }

    if (profile.subscription_plan && profile.subscription_plan !== 'free') {
      logger.dev(`[CheckTrial] User already has paid plan: ${profile.subscription_plan}`);
      return true;
    }

    const { error: updateError } = await supabase
      .from('profiles')
      .update({
        subscription_plan: 'free',
        subscription_status: 'active',
        subscription_expires_at: null,
        updated_at: new Date().toISOString()
      })
      .eq('user_id', authUserId);

    if (updateError) {
      logger.error('[CheckTrial] Error updating profile:', updateError);
      return false;
    }

    logger.dev('[CheckTrial] FREE plan assigned successfully');
    return true;
  } catch (error) {
    logger.error('[CheckTrial] Unexpected error:', error);
    return false;
  }
}

export async function getTrialStatus(authUserId: string): Promise<TrialStatusResult> {
  try {
    const { data: profile, error: profileError } = await getProfileByUserId(authUserId);

    if (profileError || !profile) {
      return DEFAULT_TRIAL_STATUS;
    }

    return {
      hasActiveTrial: false,
      trialEndsAt: null,
      planName: profile.subscription_plan || 'free',
      daysRemaining: null
    };
  } catch (error) {
    logger.error('[GetTrialStatus] Error:', error);
    return DEFAULT_TRIAL_STATUS;
  }
}
