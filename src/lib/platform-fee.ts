import { SupabaseClient } from '@supabase/supabase-js';
import { logger } from './logger';

type StoreRow = {
  user_id: string;
};

type ProfileRow = {
  id: string;
  subscription_plan: string | null;
};

type PlanRow = {
  platform_fee_percentage: number | null;
};

type PlatformFeeRow = {
  id: string;
};

type PlatformFeeSummaryRow = {
  fee_amount: number | null;
  order_amount: number | null;
};

type SellerRevenueRow = {
  order_amount: number;
  fee_amount: number;
  seller_revenue: number;
};

const DEFAULT_FREE_PLAN = 'free';
const DEFAULT_FREE_PLAN_FEE_PERCENTAGE = 1;

function calculateFeeAmounts(orderAmount: number, feePercentage: number) {
  const feeAmount = Math.round((orderAmount * feePercentage) / 100);
  const sellerRevenue = orderAmount - feeAmount;

  return { feeAmount, sellerRevenue };
}

function successResult(
  feeAmount: number,
  sellerRevenue: number,
  feeRecordId?: string
): PlatformFeeResult {
  return {
    success: true,
    feeAmount,
    sellerRevenue,
    feeRecordId
  };
}

function failureResult(
  orderAmount: number,
  error: string,
  feeAmount = 0,
  sellerRevenue = orderAmount
): PlatformFeeResult {
  return {
    success: false,
    feeAmount,
    sellerRevenue,
    error
  };
}

async function recordPlatformFee(
  supabase: SupabaseClient,
  payload: {
    order_id: string;
    store_id: string;
    plan_slug: string;
    order_amount: number;
    fee_percentage: number;
    fee_amount: number;
    seller_revenue: number;
    user_id?: string;
  }
): Promise<{ feeRecordId?: string; error?: string }> {
  const { data: feeRecord, error: insertError } = await supabase
    .from('platform_fees')
    .insert(payload)
    .select('id')
    .single<PlatformFeeRow>();

  if (insertError) {
    return { error: insertError.message };
  }

  return { feeRecordId: feeRecord?.id };
}

async function getStoreById(supabase: SupabaseClient, storeId: string): Promise<StoreRow | null> {
  const { data: store, error } = await supabase
    .from('stores')
    .select('user_id')
    .eq('id', storeId)
    .single<StoreRow>();

  if (error || !store) {
    logger.error('[PlatformFee] Store not found:', error);
    return null;
  }

  return store;
}

async function getProfileByUserId(supabase: SupabaseClient, userId: string): Promise<ProfileRow | null> {
  const { data: profile, error } = await supabase
    .from('profiles')
    .select('id, subscription_plan')
    .eq('user_id', userId)
    .single<ProfileRow>();

  if (error || !profile) {
    logger.error('[PlatformFee] Profile not found for user_id:', userId, error);
    return null;
  }

  return profile;
}

async function getPlanBySlug(supabase: SupabaseClient, slug: string): Promise<PlanRow | null> {
  const { data: plan, error } = await supabase
    .from('subscription_plans')
    .select('platform_fee_percentage')
    .eq('slug', slug)
    .single<PlanRow>();

  if (error || !plan) {
    return null;
  }

  return plan;
}

async function applyDefaultFreePlanFee(
  supabase: SupabaseClient,
  params: CalculateFeeParams
): Promise<PlatformFeeResult> {
  logger.dev('[PlatformFee] Applying default free plan fee (1%)');

  const { feeAmount, sellerRevenue } = calculateFeeAmounts(
    params.orderAmount,
    DEFAULT_FREE_PLAN_FEE_PERCENTAGE
  );

  const { feeRecordId } = await recordPlatformFee(supabase, {
    order_id: params.orderId,
    store_id: params.storeId,
    plan_slug: DEFAULT_FREE_PLAN,
    order_amount: params.orderAmount,
    fee_percentage: DEFAULT_FREE_PLAN_FEE_PERCENTAGE,
    fee_amount: feeAmount,
    seller_revenue: sellerRevenue
  });

  if (feeRecordId) {
    logger.dev(
      `[PlatformFee] Default fee recorded: ${feeAmount} (${DEFAULT_FREE_PLAN_FEE_PERCENTAGE}%) for order ${params.orderId}`
    );
  }

  return successResult(feeAmount, sellerRevenue, feeRecordId);
}

interface PlatformFeeResult {
  success: boolean;
  feeAmount: number;
  sellerRevenue: number;
  feeRecordId?: string;
  error?: string;
}

interface CalculateFeeParams {
  orderId: string;
  storeId: string;
  orderAmount: number;
}

export async function calculateAndRecordPlatformFee(
  supabase: SupabaseClient,
  params: CalculateFeeParams
): Promise<PlatformFeeResult> {
  const { orderId, storeId, orderAmount } = params;

  try {
    const { data: existingFee } = await supabase
      .from('platform_fees')
      .select('id')
      .eq('order_id', orderId)
      .single<PlatformFeeRow>();

    if (existingFee) {
      logger.dev(`[PlatformFee] Fee already recorded for order: ${orderId}`);
      return {
        success: true,
        feeAmount: 0,
        sellerRevenue: orderAmount
      };
    }

    const store = await getStoreById(supabase, storeId);
    if (!store) {
      return failureResult(orderAmount, 'Store not found');
    }

    const profile = await getProfileByUserId(supabase, store.user_id);
    if (!profile) {
      return applyDefaultFreePlanFee(supabase, params);
    }

    const planSlug = profile.subscription_plan || DEFAULT_FREE_PLAN;

    const plan = await getPlanBySlug(supabase, planSlug);
    if (!plan) {
      logger.dev(`[PlatformFee] Plan not found for slug: ${planSlug}, assuming no fee`);
      return successResult(0, orderAmount);
    }

    const feePercentage = plan.platform_fee_percentage || 0;

    if (feePercentage <= 0) {
      logger.dev(`[PlatformFee] No platform fee for plan: ${planSlug}`);
      return successResult(0, orderAmount);
    }

    const { feeAmount, sellerRevenue } = calculateFeeAmounts(orderAmount, feePercentage);

    const { feeRecordId, error } = await recordPlatformFee(supabase, {
      order_id: orderId,
      user_id: profile.id,
      store_id: storeId,
      plan_slug: planSlug,
      order_amount: orderAmount,
      fee_percentage: feePercentage,
      fee_amount: feeAmount,
      seller_revenue: sellerRevenue
    });

    if (error) {
      logger.error('[PlatformFee] Error recording fee:', error);
      return failureResult(orderAmount, error, feeAmount, sellerRevenue);
    }

    logger.dev(`[PlatformFee] Fee recorded: ${feeAmount} (${feePercentage}%) for order ${orderId}`);

    return successResult(feeAmount, sellerRevenue, feeRecordId);
  } catch (error) {
    logger.error('[PlatformFee] Unexpected error:', error);
    return failureResult(orderAmount, String(error));
  }
}

export async function getSellerRevenueForOrder(
  supabase: SupabaseClient,
  orderId: string
): Promise<{ orderAmount: number; feeAmount: number; sellerRevenue: number } | null> {
  try {
    const { data: fee, error } = await supabase
      .from('platform_fees')
      .select('order_amount, fee_amount, seller_revenue')
      .eq('order_id', orderId)
      .single<SellerRevenueRow>();

    if (error || !fee) {
      return null;
    }

    return {
      orderAmount: fee.order_amount,
      feeAmount: fee.fee_amount,
      sellerRevenue: fee.seller_revenue
    };
  } catch {
    return null;
  }
}

export async function getTotalPlatformFees(
  supabase: SupabaseClient,
  filters?: {
    userId?: string;
    storeId?: string;
    startDate?: Date;
    endDate?: Date;
  }
): Promise<{ totalFees: number; totalOrders: number; totalRevenue: number }> {
  try {
    let query = supabase.from('platform_fees').select('fee_amount, order_amount');

    if (filters?.userId) {
      query = query.eq('user_id', filters.userId);
    }
    if (filters?.storeId) {
      query = query.eq('store_id', filters.storeId);
    }
    if (filters?.startDate) {
      query = query.gte('created_at', filters.startDate.toISOString());
    }
    if (filters?.endDate) {
      query = query.lte('created_at', filters.endDate.toISOString());
    }

    const { data: fees, error } = await query.returns<PlatformFeeSummaryRow[]>();

    if (error || !fees) {
      return { totalFees: 0, totalOrders: 0, totalRevenue: 0 };
    }

    return {
      totalFees: fees.reduce((sum, f) => sum + (f.fee_amount || 0), 0),
      totalOrders: fees.length,
      totalRevenue: fees.reduce((sum, f) => sum + (f.order_amount || 0), 0)
    };
  } catch {
    return { totalFees: 0, totalOrders: 0, totalRevenue: 0 };
  }
}
