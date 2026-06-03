import { createServiceRoleSupabase } from './supabase';
import { logger } from './logger';

export interface PlanLimits {
    bots: number;
    transactions_per_month: number;
    excess_fee_per_transaction: number;
    stores: number;
    products: number;
    customization_level: 'basic' | 'full';
    support_response_time: '24_hours' | '2_hours';
}

export interface PlanFeatures {
    trial_days: number;
    custom_bot_name: boolean;
    web_admin_panel: boolean;
    telegram_admin_panel: boolean;
    unlimited_digital_products: boolean;
    payment_gateway: boolean;
    qris_payment: boolean;
    bank_transfer: boolean;
    auto_delivery: boolean;
    transaction_history: boolean;
    sales_reports: boolean;
    email_support: boolean;
    telegram_group_support: boolean;
    digiflazz_integration: boolean;
    full_branding: boolean;
    referral_codes: boolean;
    discount_coupons: boolean;
    priority_support: boolean;
    [key: string]: unknown;
}

type UsageAction = 'transaction' | 'bot_created' | 'api_call';
type LimitAction = 'create_bot' | 'transaction' | 'api_call';

type LimitCheckResponse = {
    allowed: boolean;
    reason?: string;
    current?: number;
    limit?: number;
    excess_fee?: number;
};

type ProfileRecord = {
    id: string;
};

type PlanRecord = {
    id: string;
    name: string;
    slug: string;
    price: number;
    trial_days?: number;
    features: PlanFeatures;
    limits: PlanLimits & Record<string, unknown>;
};

export type UserSubscriptionRecord = {
    id: string;
    user_id: string;
    status: string;
    is_trial: boolean;
    current_period_start: string | null;
    current_period_end: string | null;
    trial_ends_at: string | null;
    next_billing_date: string | null;
    auto_renew: boolean;
    updated_at?: string;
    subscription_plans: PlanRecord;
};

type UsageRecord = {
    transactions_count: number;
    bots_created: number;
    api_calls_count: number;
    storage_used_mb: number;
};

type ActiveBot = { id: string };
type BotUsageRecord = { count: number | null };

const FREE_PLAN_SLUG = 'free';
const FREE_PLAN_NAME = 'Free Plan';

function getSupabase() {
    return createServiceRoleSupabase();
}

function nowIso(): string {
    return new Date().toISOString();
}

function monthKey(): string {
    return nowIso().slice(0, 7);
}

function ensureRecord<T>(value: T | null, message: string): T {
    if (!value) {
        throw new Error(message);
    }

    return value;
}

function toNumber(value: unknown, fallback = 0): number {
    return typeof value === 'number' && !Number.isNaN(value) ? value : fallback;
}

function getUsageField(type: UsageAction): 'transactions_count' | 'bots_created' | 'api_calls_count' {
    if (type === 'transaction') {
        return 'transactions_count';
    }

    if (type === 'bot_created') {
        return 'bots_created';
    }

    return 'api_calls_count';
}

function normalizeLimits(raw: unknown): PlanLimits & Record<string, unknown> {
    const source = (raw || {}) as Record<string, unknown>;

    return {
        bots: toNumber(source.bots ?? source.max_bots ?? 1, 1),
        transactions_per_month: toNumber(source.transactions_per_month ?? source.transactions ?? 10000, 10000),
        excess_fee_per_transaction: toNumber(source.excess_fee_per_transaction ?? 0, 0),
        stores: toNumber(source.stores ?? 1, 1),
        products: toNumber(source.products ?? -1, -1),
        customization_level: source.customization_level === 'full' ? 'full' : 'basic',
        support_response_time: source.support_response_time === '2_hours' ? '2_hours' : '24_hours',
        ...source
    };
}

function normalizePlan(raw: unknown): PlanRecord {
    const source = (raw || {}) as Record<string, unknown>;

    return {
        id: String(source.id || ''),
        name: String(source.name || ''),
        slug: String(source.slug || ''),
        price: toNumber(source.price, 0),
        trial_days: toNumber(source.trial_days, 0),
        features: (source.features || {}) as PlanFeatures,
        limits: normalizeLimits(source.limits)
    };
}

function normalizeSubscription(raw: unknown): UserSubscriptionRecord | null {
    if (!raw || typeof raw !== 'object') {
        return null;
    }

    const source = raw as Record<string, unknown>;
    const plan = normalizePlan(source.subscription_plans);

    if (!source.id || !source.user_id || !source.status || !plan.id) {
        return null;
    }

    return {
        id: String(source.id),
        user_id: String(source.user_id),
        status: String(source.status),
        is_trial: Boolean(source.is_trial),
        current_period_start: (source.current_period_start as string | null) ?? null,
        current_period_end: (source.current_period_end as string | null) ?? null,
        trial_ends_at: (source.trial_ends_at as string | null) ?? null,
        next_billing_date: (source.next_billing_date as string | null) ?? null,
        auto_renew: Boolean(source.auto_renew),
        updated_at: source.updated_at as string | undefined,
        subscription_plans: plan
    };
}

async function fetchProfileByAuthUserId(authUserId: string): Promise<ProfileRecord | null> {
    const supabase = getSupabase();
    const { data, error } = await supabase
        .from('profiles')
        .select('id')
        .eq('user_id', authUserId)
        .single();

    if (error) {
        return null;
    }

    if (!data || typeof data !== 'object' || !('id' in data)) {
        return null;
    }

    return { id: String((data as Record<string, unknown>).id) };
}

export async function getProfileId(authUserId: string): Promise<string> {
    const profile = await fetchProfileByAuthUserId(authUserId);
    const resolved = ensureRecord(profile, 'Failed to get user profile: Profile not found');
    return resolved.id;
}

async function enforceFreePlanBotLimits(authUserId: string, planLimits: PlanLimits & Record<string, unknown>): Promise<void> {
    const supabase = getSupabase();
    const botLimit = toNumber(planLimits.bots ?? planLimits.max_bots, 1);

    const { data: activeBots } = await supabase
        .from('bots')
        .select('id')
        .eq('user_id', authUserId)
        .eq('status', 'active')
        .order('created_at', { ascending: true });

    const bots = ((activeBots || []) as ActiveBot[]).filter((bot) => Boolean(bot.id));

    if (bots.length <= botLimit) {
        return;
    }

    const botIdsToDeactivate = bots.slice(botLimit).map((bot) => bot.id);

    await supabase
        .from('bots')
        .update({ status: 'inactive', updated_at: nowIso() })
        .in('id', botIdsToDeactivate);

    logger.dev(`[Auto-Fix] Deactivated ${botIdsToDeactivate.length} bots exceeding free plan limit`);
}

async function getOrCreateFreePlan(): Promise<PlanRecord | null> {
    const supabase = getSupabase();

    const { data: existing } = await supabase
        .from('subscription_plans')
        .select('*')
        .eq('slug', FREE_PLAN_SLUG)
        .single();

    const normalizedExisting = normalizePlan(existing);
    if (normalizedExisting.id) {
        return normalizedExisting;
    }

    const { data: created } = await supabase
        .from('subscription_plans')
        .insert({
            name: FREE_PLAN_NAME,
            slug: FREE_PLAN_SLUG,
            price: 0,
            billing_cycle: 'monthly',
            features: {
                bot_management: true,
                product_management: true,
                order_processing: true,
                customer_support: true,
                analytics_basic: true,
                withdrawal: true
            },
            limits: {
                bots: 1,
                stores: 1,
                transactions_per_month: 10000,
                transactions: 10000,
                excess_fee_per_transaction: 0,
                products: -1,
                customization_level: 'basic',
                support_response_time: '24_hours'
            },
            platform_fee_percentage: 1.0,
            is_permanent: true,
            can_withdraw: true,
            can_auto_renew: false,
            is_active: true,
            plan_tier: 0,
            trial_days: 0,
            sort_order: 0,
            description: 'Free plan - 1 bot, 10k transaksi/bulan, platform fee 1%'
        })
        .select('*')
        .single();

    const normalizedCreated = normalizePlan(created);
    return normalizedCreated.id ? normalizedCreated : null;
}

async function fetchLatestActiveSubscription(profileId: string): Promise<UserSubscriptionRecord | null> {
    const supabase = getSupabase();

    const { data: subscriptions, error } = await supabase
        .from('user_subscriptions')
        .select(`
      *,
      subscription_plans (*)
    `)
        .eq('user_id', profileId)
        .in('status', ['active', 'trialing'])
        .order('updated_at', { ascending: false })
        .limit(1);

    if (error) {
        logger.error('[getUserSubscription] Error:', error);
        throw new Error(`Failed to get subscription: ${error.message}`);
    }

    if (!subscriptions || subscriptions.length === 0) {
        return null;
    }

    return normalizeSubscription(subscriptions[0]);
}

async function fetchLatestSubscriptionMeta(profileId: string): Promise<{ status: string | null } | null> {
    const supabase = getSupabase();

    const { data } = await supabase
        .from('user_subscriptions')
        .select('status, is_trial')
        .eq('user_id', profileId)
        .order('updated_at', { ascending: false })
        .limit(1)
        .single();

    if (!data || typeof data !== 'object') {
        return null;
    }

    const source = data as Record<string, unknown>;
    return {
        status: typeof source.status === 'string' ? source.status : null
    };
}

async function assignFreePlanToUser(profileId: string, authUserId: string): Promise<UserSubscriptionRecord | null> {
    logger.dev('[Auto-Fix] Assigning FREE plan to user');

    const freePlan = await getOrCreateFreePlan();

    if (!freePlan) {
        logger.error('[Auto-Fix] Failed to get/create free plan');
        return null;
    }

    await enforceFreePlanBotLimits(authUserId, freePlan.limits);

    const farFuture = new Date();
    farFuture.setFullYear(farFuture.getFullYear() + 100);

    const supabase = getSupabase();

    const { data: newSubscription, error: insertError } = await supabase
        .from('user_subscriptions')
        .insert({
            user_id: profileId,
            plan_id: freePlan.id,
            status: 'active',
            current_period_start: nowIso(),
            current_period_end: farFuture.toISOString(),
            is_trial: false,
            trial_started_at: null,
            trial_ends_at: null,
            auto_renew: false,
            next_billing_date: null
        })
        .select(`
      *,
      subscription_plans (*)
    `)
        .single();

    if (insertError) {
        logger.error('[Auto-Fix] Failed to create free subscription:', insertError);
        return null;
    }

    await supabase
        .from('profiles')
        .update({
            subscription_plan: FREE_PLAN_SLUG,
            subscription_status: 'active',
            updated_at: nowIso()
        })
        .eq('id', profileId);

    logger.dev('[Auto-Fix] FREE plan assigned successfully');
    return normalizeSubscription(newSubscription);
}

export async function getUserSubscription(authUserId: string): Promise<UserSubscriptionRecord | null> {
    const profileId = await getProfileId(authUserId);

    logger.dev('[getUserSubscription] Looking for subscription for profile:', profileId);

    const subscription = await fetchLatestActiveSubscription(profileId);

    if (subscription) {
        logger.dev('[getUserSubscription] Found subscription:', {
            id: subscription.id,
            plan: subscription.subscription_plans.name,
            slug: subscription.subscription_plans.slug,
            status: subscription.status
        });
        return subscription;
    }

    logger.dev('[getUserSubscription] No active subscription found, checking for auto-fix');

    const latestMeta = await fetchLatestSubscriptionMeta(profileId);
    const latestStatus = latestMeta?.status;
    const needsFreePlan =
        !latestStatus ||
        latestStatus === 'expired' ||
        latestStatus === 'cancelled' ||
        latestStatus === 'inactive';

    if (needsFreePlan) {
        return assignFreePlanToUser(profileId, authUserId);
    }

    logger.warn('[getUserSubscription] No subscription found');
    return null;
}

export async function getUserUsage(authUserId: string): Promise<UsageRecord> {
    const supabase = getSupabase();
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const startOfMonthStr = startOfMonth.toISOString().slice(0, 10);

    const { data: userBots, count: botsCount, error: botsError } = await supabase
        .from('bots')
        .select('id', { count: 'exact' })
        .eq('user_id', authUserId);

    if (botsError) {
        logger.error('[getUserUsage] Error fetching bots:', botsError);
    }

    const botIds = ((userBots || []) as ActiveBot[])
        .map((bot) => bot.id)
        .filter((id) => typeof id === 'string' && id.length > 0);

    let transactionsCount = 0;

    if (botIds.length > 0) {
        const { data: botUsageData, error: botUsageError } = await supabase
            .from('bot_usage')
            .select('count')
            .in('bot_id', botIds)
            .eq('usage_type', 'order_processed')
            .gte('date', startOfMonthStr);

        if (!botUsageError && botUsageData) {
            transactionsCount = (botUsageData as BotUsageRecord[]).reduce(
                (total, record) => total + toNumber(record.count),
                0
            );
        }
    }

    return {
        transactions_count: transactionsCount,
        bots_created: toNumber(botsCount),
        api_calls_count: 0,
        storage_used_mb: 0
    };
}

async function getCurrentBotCount(authUserId: string): Promise<number> {
    const supabase = getSupabase();

    const { count, error } = await supabase
        .from('bots')
        .select('*', { count: 'exact', head: true })
        .eq('user_id', authUserId)
        .eq('status', 'active');

    if (error) {
        throw new Error(`Failed to get bot count: ${error.message}`);
    }

    return toNumber(count);
}

export async function checkUserLimit(
    authUserId: string,
    action: LimitAction
): Promise<LimitCheckResponse> {
    const subscription = await getUserSubscription(authUserId);
    const usage = await getUserUsage(authUserId);

    if (!subscription) {
        return { allowed: false, reason: 'No active subscription' };
    }

    const limits = normalizeLimits(subscription.subscription_plans.limits);

    if (action === 'create_bot') {
        const currentBots = await getCurrentBotCount(authUserId);
        if (limits.bots !== -1 && currentBots >= limits.bots) {
            return {
                allowed: false,
                reason: `Bot limit reached (${limits.bots} bots max)`,
                current: currentBots,
                limit: limits.bots
            };
        }
    }

    if (action === 'transaction') {
        if (
            limits.transactions_per_month !== -1 &&
            usage.transactions_count >= limits.transactions_per_month
        ) {
            return {
                allowed: false,
                reason: `Monthly transaction limit reached (${limits.transactions_per_month} transactions max)`,
                current: usage.transactions_count,
                limit: limits.transactions_per_month,
                excess_fee: limits.excess_fee_per_transaction
            };
        }
    }

    return { allowed: true };
}

export async function trackUsage(
    userId: string,
    type: UsageAction,
    count = 1
): Promise<void> {
    const supabase = getSupabase();
    const updateField = getUsageField(type);

    const { error } = await supabase.from('user_usage_tracking').upsert(
        {
            user_id: userId,
            month_year: monthKey(),
            [updateField]: count
        },
        {
            onConflict: 'user_id,month_year'
        }
    );

    if (error) {
        logger.error('Failed to track usage:', error);
    }
}

export async function startTrialSubscription(
    authUserId: string,
    planSlug: string = 'basic_monthly'
) {
    const supabase = getSupabase();
    const profileId = await getProfileId(authUserId);

    const { data: plans, error: planError } = await supabase
        .from('subscription_plans')
        .select('*')
        .eq('slug', planSlug);

    if (planError) {
        throw new Error(`Failed to get plan: ${planError.message}`);
    }

    const firstPlan = Array.isArray(plans) ? plans[0] : null;
    const plan = normalizePlan(firstPlan);

    if (!plan.id) {
        throw new Error(`Plan not found: ${planSlug}`);
    }

    if (Array.isArray(plans) && plans.length > 1) {
        logger.warn(`[Subscription] Multiple plans found for slug '${planSlug}', using first one:`, plan.id);
    }

    const trialDays = toNumber(plan.trial_days, 7) || 7;
    const trialEnd = new Date();
    trialEnd.setDate(trialEnd.getDate() + trialDays);

    const { data: subscription, error } = await supabase
        .from('user_subscriptions')
        .insert({
            user_id: profileId,
            plan_id: plan.id,
            status: 'active',
            current_period_start: nowIso(),
            current_period_end: trialEnd.toISOString(),
            is_trial: true,
            trial_started_at: nowIso(),
            trial_ends_at: trialEnd.toISOString(),
            auto_renew: true
        })
        .select()
        .single();

    if (error) {
        throw new Error(`Failed to create trial subscription: ${error.message}`);
    }

    return subscription;
}

export async function getTrialEndingUsers() {
    const supabase = getSupabase();
    const twoDaysFromNow = new Date();
    twoDaysFromNow.setDate(twoDaysFromNow.getDate() + 2);

    const { data: subscriptions, error } = await supabase
        .from('user_subscriptions')
        .select(`
      *,
      profiles (email, full_name)
    `)
        .eq('is_trial', true)
        .eq('status', 'active')
        .lte('trial_ends_at', twoDaysFromNow.toISOString());

    if (error) {
        throw new Error(`Failed to get trial ending users: ${error.message}`);
    }

    return subscriptions;
}

export async function convertTrialToPaid(
    subscriptionId: string,
    paymentMethodId: string
) {
    const supabase = getSupabase();
    const nextBilling = new Date();
    nextBilling.setMonth(nextBilling.getMonth() + 1);

    const { data: subscription, error } = await supabase
        .from('user_subscriptions')
        .update({
            is_trial: false,
            converted_from_trial: true,
            payment_method_id: paymentMethodId,
            next_billing_date: nextBilling.toISOString(),
            current_period_end: nextBilling.toISOString()
        })
        .eq('id', subscriptionId)
        .select()
        .single();

    if (error) {
        throw new Error(`Failed to convert trial: ${error.message}`);
    }

    return subscription;
}

export async function getSubscriptionPlans() {
    const supabase = getSupabase();

    const { data: plans, error } = await supabase
        .from('subscription_plans')
        .select('*')
        .eq('is_active', true)
        .order('price', { ascending: true });

    if (error) {
        throw new Error(`Failed to get plans: ${error.message}`);
    }

    return plans;
}
