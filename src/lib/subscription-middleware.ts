import { logger } from './logger';
import { createServiceRoleSupabase } from './supabase';

export interface LimitCheckResult {
    allowed: boolean;
    reason?: string;
    current?: number;
    limit?: number;
    planName?: string;
    upgradeRequired?: boolean;
}

type LimitAction = 'create_bot' | 'transaction';
type TrackAction = 'transaction' | 'bot_created' | 'api_call';

type FeatureMap = Record<string, unknown>;
type LimitsMap = Record<string, unknown>;

type SubscriptionPlan = {
    name: string;
    slug: string;
    price: number;
    features: FeatureMap;
    limits: LimitsMap;
};

type UserSubscription = {
    id: string;
    status: string;
    is_trial: boolean;
    trial_ends_at: string | null;
    next_billing_date: string | null;
    subscription_plans: SubscriptionPlan;
};

type UserUsage = {
    transactions_count: number;
    bots_created: number;
    api_calls_count: number;
    storage_used_mb: number;
};

type PlanSummary =
    | {
        hasSubscription: true;
        plan: {
            name: string;
            slug: string;
            price: number;
            features: FeatureMap;
            limits: LimitsMap;
        };
        usage: {
            transactions: number;
            bots: number;
            apiCalls: number;
            storage: number;
        };
        limits: {
            transactions: number;
            bots: number;
            excessFee: number;
        };
        subscription: {
            id: string;
            status: string;
            isTrial: boolean;
            trialEndsAt: string | null;
            nextBilling: string | null;
        };
    }
    | {
        hasSubscription: false;
        plan: null;
        usage: null;
        limits: null;
        error?: string;
    };

type MutableRequest = {
    headers: Headers;
    subscription?: UserSubscription;
    userId?: string;
    [key: string]: unknown;
};

type RequestContext = { params?: Record<string, string> };

type SubscriptionLimitResult = {
    allowed: boolean;
    reason?: string;
    current?: number;
    limit?: number;
};

type SubscriptionModule = {
    getUserSubscription: (userId: string) => Promise<unknown>;
    getUserUsage: (userId: string) => Promise<unknown>;
    checkUserLimit: (userId: string, action: LimitAction) => Promise<SubscriptionLimitResult>;
};

const BASIC_PLAN_NAME = 'Basic Plan';

const UPGRADE_MESSAGES: Record<string, string> = {
    digiflazz_integration:
        'Integrasi Digiflazz H2H hanya tersedia di Pro Plan. Upgrade sekarang untuk jual pulsa, token listrik, dan produk digital lainnya!',
    full_branding:
        'Kustomisasi penuh (logo, template, pesan) hanya tersedia di Pro Plan. Upgrade untuk branding yang lebih profesional!',
    referral_codes:
        'Sistem referral dan discount coupons hanya tersedia di Pro Plan. Tingkatkan penjualan dengan fitur marketing ini!',
    priority_support:
        'Priority support dengan response 2 jam hanya tersedia di Pro Plan. Upgrade untuk mendapat bantuan lebih cepat!',
    multi_store:
        'Multi-store capability (3 bot) hanya tersedia di Pro Plan. Upgrade untuk mengelola lebih banyak toko!'
};

const TRACK_FIELD_BY_ACTION: Record<TrackAction, 'transactions_count' | 'bots_created' | 'api_calls_count'> = {
    transaction: 'transactions_count',
    bot_created: 'bots_created',
    api_call: 'api_calls_count'
};

let subscriptionModulePromise: Promise<SubscriptionModule> | null = null;

async function getSubscriptionModule(): Promise<SubscriptionModule> {
    if (!subscriptionModulePromise) {
        subscriptionModulePromise = import('./subscription').then((mod) => {
            const moduleRecord = mod as unknown as Record<string, unknown>;

            return {
                getUserSubscription: moduleRecord.getUserSubscription as SubscriptionModule['getUserSubscription'],
                getUserUsage: moduleRecord.getUserUsage as SubscriptionModule['getUserUsage'],
                checkUserLimit: moduleRecord.checkUserLimit as SubscriptionModule['checkUserLimit']
            };
        });
    }

    return subscriptionModulePromise;
}

function currentMonthKey(): string {
    return new Date().toISOString().slice(0, 7);
}

function toSubscriptionRecord(subscription: unknown): UserSubscription | null {
    if (!subscription || typeof subscription !== 'object') {
        return null;
    }

    const value = subscription as Partial<UserSubscription>;
    const plan = value.subscription_plans as Partial<SubscriptionPlan> | undefined;

    if (!value.id || !value.status || !plan || !plan.name || !plan.slug) {
        return null;
    }

    return {
        id: String(value.id),
        status: String(value.status),
        is_trial: Boolean(value.is_trial),
        trial_ends_at: (value.trial_ends_at as string | null) ?? null,
        next_billing_date: (value.next_billing_date as string | null) ?? null,
        subscription_plans: {
            name: String(plan.name),
            slug: String(plan.slug),
            price: Number(plan.price ?? 0),
            features: (plan.features as FeatureMap) || {},
            limits: (plan.limits as LimitsMap) || {}
        }
    };
}

function toUsageRecord(usage: unknown): UserUsage {
    const value = (usage || {}) as Partial<UserUsage>;

    return {
        transactions_count: Number(value.transactions_count ?? 0),
        bots_created: Number(value.bots_created ?? 0),
        api_calls_count: Number(value.api_calls_count ?? 0),
        storage_used_mb: Number(value.storage_used_mb ?? 0)
    };
}

function getPlanName(subscription: UserSubscription | null): string {
    return subscription?.subscription_plans.name || 'Unknown';
}

function shouldUpgrade(planName: string): boolean {
    return planName === BASIC_PLAN_NAME;
}

function getFeatureMap(subscription: UserSubscription): FeatureMap {
    return subscription.subscription_plans.features || {};
}

function getLimitsMap(subscription: UserSubscription): LimitsMap {
    return subscription.subscription_plans.limits || {};
}

function jsonResponse(body: Record<string, unknown>, status: number): Response {
    return new Response(JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json' }
    });
}

function resolveUserId(request: MutableRequest, context?: RequestContext): string | null {
    const headerUserId = request.headers?.get('x-user-id');
    if (headerUserId) {
        return headerUserId;
    }

    const contextUserId = context?.params?.userId;
    return contextUserId || null;
}

function buildDeniedResult(
    base: Pick<LimitCheckResult, 'reason' | 'current' | 'limit'>,
    planName: string
): LimitCheckResult {
    return {
        allowed: false,
        reason: base.reason,
        current: base.current,
        limit: base.limit,
        planName,
        upgradeRequired: shouldUpgrade(planName)
    };
}

function evaluateFeatureAccess(subscription: UserSubscription, feature: string): LimitCheckResult {
    const features = getFeatureMap(subscription);
    const hasFeature = features[feature] === true;

    if (hasFeature) {
        return { allowed: true };
    }

    const planName = subscription.subscription_plans.name;

    return {
        allowed: false,
        reason: `Feature '${feature}' not available in ${planName}`,
        planName,
        upgradeRequired: shouldUpgrade(planName)
    };
}

async function loadSubscription(userId: string): Promise<UserSubscription | null> {
    const subscriptionModule = await getSubscriptionModule();
    return toSubscriptionRecord(await subscriptionModule.getUserSubscription(userId));
}

async function checkActionLimit(userId: string, action: LimitAction): Promise<LimitCheckResult> {
    try {
        const subscriptionModule = await getSubscriptionModule();
        const result = await subscriptionModule.checkUserLimit(userId, action);

        if (result.allowed) {
            return { allowed: true };
        }

        const subscription = await loadSubscription(userId);
        const planName = getPlanName(subscription);

        return buildDeniedResult(result, planName);
    } catch (error) {
        logger.error(`Error checking ${action} limit:`, error);

        return {
            allowed: false,
            reason: 'Failed to check limits'
        };
    }
}

export async function checkBotCreationLimit(userId: string): Promise<LimitCheckResult> {
    return checkActionLimit(userId, 'create_bot');
}

export async function checkTransactionLimit(userId: string): Promise<LimitCheckResult> {
    return checkActionLimit(userId, 'transaction');
}

export async function checkFeatureAccess(userId: string, feature: string): Promise<LimitCheckResult> {
    try {
        const subscription = await loadSubscription(userId);

        if (!subscription) {
            return {
                allowed: false,
                reason: 'No active subscription',
                upgradeRequired: true
            };
        }

        return evaluateFeatureAccess(subscription, feature);
    } catch (error) {
        logger.error('Error checking feature access:', error);

        return {
            allowed: false,
            reason: 'Failed to check feature access'
        };
    }
}

export async function getUserPlanSummary(userId: string): Promise<PlanSummary> {
    try {
        const subscriptionModule = await getSubscriptionModule();
        const [subscriptionRaw, usageRaw] = await Promise.all([
            subscriptionModule.getUserSubscription(userId),
            subscriptionModule.getUserUsage(userId)
        ]);

        const subscription = toSubscriptionRecord(subscriptionRaw);

        if (!subscription) {
            return {
                hasSubscription: false,
                plan: null,
                usage: null,
                limits: null
            };
        }

        const usage = toUsageRecord(usageRaw);
        const limits = getLimitsMap(subscription);

        return {
            hasSubscription: true,
            plan: {
                name: subscription.subscription_plans.name,
                slug: subscription.subscription_plans.slug,
                price: subscription.subscription_plans.price,
                features: getFeatureMap(subscription),
                limits
            },
            usage: {
                transactions: usage.transactions_count,
                bots: usage.bots_created,
                apiCalls: usage.api_calls_count,
                storage: usage.storage_used_mb
            },
            limits: {
                transactions: Number(limits.transactions_per_month ?? 0),
                bots: Number(limits.bots ?? 0),
                excessFee: Number(limits.excess_fee_per_transaction ?? 0)
            },
            subscription: {
                id: subscription.id,
                status: subscription.status,
                isTrial: subscription.is_trial,
                trialEndsAt: subscription.trial_ends_at,
                nextBilling: subscription.next_billing_date
            }
        };
    } catch (error) {
        logger.error('Error getting user plan summary:', error);

        return {
            hasSubscription: false,
            plan: null,
            usage: null,
            limits: null,
            error: 'Failed to get plan summary'
        };
    }
}

export function withSubscriptionCheck(
    handler: (...args: unknown[]) => Promise<Response>,
    requiredFeature?: string
) {
    return async (request: MutableRequest, context?: RequestContext) => {
        try {
            const userId = resolveUserId(request, context);

            if (!userId) {
                return jsonResponse({ error: 'User ID required' }, 401);
            }

            const subscription = await loadSubscription(userId);

            if (!subscription) {
                return jsonResponse(
                    {
                        error: 'Active subscription required',
                        upgradeRequired: true
                    },
                    403
                );
            }

            if (requiredFeature) {
                const featureCheck = evaluateFeatureAccess(subscription, requiredFeature);

                if (!featureCheck.allowed) {
                    return jsonResponse(
                        {
                            error: featureCheck.reason,
                            upgradeRequired: featureCheck.upgradeRequired,
                            planName: featureCheck.planName
                        },
                        403
                    );
                }
            }

            request.subscription = subscription;
            request.userId = userId;

            return handler(request, context);
        } catch (error) {
            logger.error('Subscription middleware error:', error);
            return jsonResponse({ error: 'Subscription check failed' }, 500);
        }
    };
}

export function generateUpgradeMessage(feature: string, currentPlan: string): string {
    return (
        UPGRADE_MESSAGES[feature] ||
        `Fitur ini tidak tersedia di ${currentPlan}. Upgrade ke Pro Plan untuk mengakses semua fitur!`
    );
}

function resolveUsageField(action: TrackAction): 'transactions_count' | 'bots_created' | 'api_calls_count' {
    return TRACK_FIELD_BY_ACTION[action];
}

export async function trackUserAction(
    userId: string,
    action: TrackAction,
    count = 1
): Promise<void> {
    try {
        const supabase = createServiceRoleSupabase();
        const currentMonth = currentMonthKey();
        const updateField = resolveUsageField(action);

        const { error } = await supabase.from('user_usage_tracking').upsert(
            {
                user_id: userId,
                month_year: currentMonth,
                [updateField]: count
            },
            {
                onConflict: 'user_id,month_year',
                ignoreDuplicates: false
            }
        );

        if (error) {
            logger.error('Failed to track user action:', error);
        }
    } catch (error) {
        logger.error('Error tracking user action:', error);
    }
}
