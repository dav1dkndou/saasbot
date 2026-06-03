import { createServiceRoleSupabase } from '@/lib/supabase';
import { getUserSubscription, getUserUsage, startTrialSubscription } from '@/lib/subscription';
import type { UserSubscriptionRecord } from '@/lib/subscription';
import { serverCache } from '@/lib/server-cache';
import { CACHE_TTL } from '@/lib/cache-keys';
import type {
    SubscriptionPlan,
    SubscriptionUsage,
    SubscriptionStatusResponse,
    StartTrialRequest,
    UpgradeRequest,
    SubscriptionHistoryItem,
    SubscriptionHistoryResponse,
    NotificationPayload,
    SubscriptionTrialStartResponse,
    SubscriptionUpgradeResponse,
    SubscriptionCancelResponse,
    SubscriptionHistoryOptions,
    HistoryFilterStatus,
    SubscriptionHistoryStatus,
    SubscriptionTransactionRecord,
    TransactionMetadata,
    PaymentGateway,
    SubscriptionLimits,
    ExtendedSubscriptionStatus,
} from './types';

const HISTORY_DEFAULT_PAGE = 1;
const HISTORY_DEFAULT_LIMIT = 10;
const HISTORY_MAX_LIMIT = 100;
const DEFAULT_TRIAL_DAYS = 7;
const DEFAULT_TRANSACTION_LIMIT = 10000;

export class SubscriptionService {
    private readonly supabase = createServiceRoleSupabase();

    async getStatus(userId: string, forceRefresh = false): Promise<SubscriptionStatusResponse> {
        const cacheKey = `subscription:status:${userId}`;

        const [subscription, usage] = await serverCache.getOrSet(
            cacheKey,
            async () => Promise.all([getUserSubscription(userId), getUserUsage(userId)]),
            { ttl: CACHE_TTL.SUBSCRIPTION, forceRefresh }
        );

        if (!subscription) {
            return this.buildNoSubscriptionResponse(usage);
        }

        return this.buildSubscriptionResponse(subscription, usage);
    }

    async startTrial(request: StartTrialRequest): Promise<SubscriptionTrialStartResponse> {
        const { userId, planSlug } = request;

        await this.ensurePlansExist();

        let plan = await this.findPlan(planSlug);
        if (!plan) {
            plan = await this.findFallbackPlan();
            if (!plan) {
                throw new Error('No subscription plans available');
            }
        }

        const profile = await this.getProfileByUserId(userId);
        if (!profile) {
            throw new Error('User profile not found');
        }

        const { data: existingSubscription } = await this.supabase
            .from('user_subscriptions')
            .select('*')
            .eq('user_id', profile.id)
            .eq('status', 'active')
            .single();

        if (existingSubscription) {
            throw new Error('User already has active subscription');
        }

        const subscription = await startTrialSubscription(userId, plan.slug);

        return {
            success: true,
            subscription,
            message: `Trial ${plan.name} berhasil dimulai! Nikmati ${plan.trial_days || DEFAULT_TRIAL_DAYS} hari gratis.`
        };
    }

    async upgrade(request: UpgradeRequest): Promise<SubscriptionUpgradeResponse> {
        const { userId, newPlanSlug, paymentVerified } = request;

        if (!paymentVerified) {
            throw new Error('Payment verification required for upgrade');
        }

        const currentSubscription = await getUserSubscription(userId);
        if (!currentSubscription) {
            throw new Error('No active subscription found');
        }

        const newPlan = await this.findPlan(newPlanSlug);
        if (!newPlan) {
            throw new Error('Invalid plan');
        }

        const currentPlan = currentSubscription.subscription_plans;
        if (currentPlan.id === newPlan.id) {
            throw new Error('Already on this plan');
        }

        const isUpgrade = newPlan.price > currentPlan.price;
        const proratedAmount = this.calculateProratedAmount(
            isUpgrade,
            currentSubscription.current_period_end,
            currentPlan.price,
            newPlan.price
        );

        const { data: updatedSubscription, error } = await this.supabase
            .from('user_subscriptions')
            .update({
                plan_id: newPlan.id,
                updated_at: new Date().toISOString()
            })
            .eq('id', currentSubscription.id)
            .select()
            .single();

        if (error) {
            throw new Error('Failed to update subscription');
        }

        await this.createNotification(userId, {
            type: 'success',
            title: isUpgrade ? 'Upgrade Berhasil!' : 'Downgrade Berhasil',
            message: isUpgrade
                ? `Anda telah upgrade ke ${newPlan.name}. Nikmati fitur-fitur baru!`
                : `Anda telah downgrade ke ${newPlan.name}. Perubahan akan berlaku di periode berikutnya.`,
            metadata: {
                subscription_id: currentSubscription.id,
                old_plan: currentPlan.name,
                new_plan: newPlan.name,
                prorated_amount: proratedAmount
            }
        });

        return {
            success: true,
            subscription: updatedSubscription,
            isUpgrade,
            proratedAmount,
            message: isUpgrade
                ? `Berhasil upgrade ke ${newPlan.name}! ${proratedAmount > 0 ? `Biaya prorata: Rp ${proratedAmount.toLocaleString('id-ID')}` : ''}`
                : `Berhasil downgrade ke ${newPlan.name}. Perubahan akan berlaku di periode berikutnya.`
        };
    }

    async cancel(_profileId: string, userId: string): Promise<SubscriptionCancelResponse> {
        const { data: profile, error: profileError } = await this.supabase
            .from('profiles')
            .select('id, subscription_plan, subscription_status, subscription_expires_at')
            .eq('user_id', userId)
            .single();

        if (profileError || !profile) {
            throw new Error('Profile not found');
        }

        if (profile.subscription_plan === 'free') {
            throw new Error('No active subscription to cancel');
        }

        const { error: updateError } = await this.supabase
            .from('profiles')
            .update({
                subscription_status: 'cancelled',
                updated_at: new Date().toISOString()
            })
            .eq('user_id', userId);

        if (updateError) {
            throw new Error('Failed to cancel subscription');
        }

        await this.supabase
            .from('user_subscriptions')
            .update({
                status: 'cancelled',
                cancel_at_period_end: true,
                updated_at: new Date().toISOString()
            })
            .eq('user_id', profile.id)
            .eq('status', 'active');

        return {
            success: true,
            message: 'Subscription cancelled successfully. Your plan will remain active until the expiry date.',
            subscription: {
                plan: profile.subscription_plan,
                status: 'cancelled',
                expires_at: profile.subscription_expires_at
            }
        };
    }

    async getHistory(
        userId: string,
        options: SubscriptionHistoryOptions = {}
    ): Promise<SubscriptionHistoryResponse> {
        const page = this.normalizePage(options.page);
        const limit = this.normalizeLimit(options.limit);
        const status = options.status || 'all';
        const offset = (page - 1) * limit;

        let query = this.supabase
            .from('customer_balance_transactions')
            .select('*', { count: 'exact' })
            .eq('metadata->>is_subscription', 'true')
            .eq('metadata->>user_id', userId);

        if (status === 'completed') {
            query = query.eq('metadata->>payment_status', 'completed');
        } else if (status === 'pending' || status === 'expired') {
            query = query.eq('metadata->>payment_status', 'pending');
        }

        const { data: transactions, error } = await query.order('created_at', { ascending: false });

        if (error) {
            throw new Error('Failed to fetch history');
        }

        const now = new Date();
        const mappedHistory = (transactions || []).map((tx) =>
            this.transformHistoryItem(tx as SubscriptionTransactionRecord, now)
        );
        const filteredHistory = this.filterHistoryByStatus(mappedHistory, status);

        return {
            success: true,
            history: filteredHistory.slice(offset, offset + limit),
            pagination: {
                page,
                limit,
                total: filteredHistory.length,
                totalPages: Math.ceil(filteredHistory.length / limit),
                hasMore: page < Math.ceil(filteredHistory.length / limit)
            }
        };
    }

    async getPlans(): Promise<SubscriptionPlan[]> {
        const { data, error } = await this.supabase
            .from('subscription_plans')
            .select('*')
            .eq('is_active', true)
            .order('price', { ascending: true });

        if (error) {
            throw new Error('Failed to fetch plans');
        }

        return data || [];
    }

    private async ensurePlansExist(): Promise<void> {
        const { data: existingPlans } = await this.supabase
            .from('subscription_plans')
            .select('id')
            .limit(1);

        if (!existingPlans || existingPlans.length === 0) {
            const appUrl = process.env.NEXT_PUBLIC_APP_URL || '';
            await fetch(`${appUrl}/api/subscription/seed-plans`, { method: 'POST' });
        }
    }

    private async findPlan(slug: string): Promise<SubscriptionPlan | null> {
        const { data, error } = await this.supabase
            .from('subscription_plans')
            .select('*')
            .eq('slug', slug)
            .eq('is_active', true)
            .single();

        if (error || !data) {
            return null;
        }

        return data;
    }

    private async findFallbackPlan(): Promise<SubscriptionPlan | null> {
        const { data, error } = await this.supabase
            .from('subscription_plans')
            .select('*')
            .eq('is_active', true)
            .order('price', { ascending: true })
            .limit(1)
            .single();

        if (error || !data) {
            return null;
        }

        return data;
    }

    private async getProfileByUserId(userId: string): Promise<{ id: string } | null> {
        const { data, error } = await this.supabase
            .from('profiles')
            .select('id')
            .eq('user_id', userId)
            .single();

        if (error || !data) {
            return null;
        }

        return data;
    }

    private async createNotification(userId: string, notification: NotificationPayload): Promise<void> {
        await this.supabase
            .from('notifications')
            .insert({
                user_id: userId,
                ...notification
            });
    }

    private buildNoSubscriptionResponse(usage: SubscriptionUsage): SubscriptionStatusResponse {
        return {
            hasSubscription: false,
            message: 'No active subscription - subscribe to use features',
            subscription: {
                id: null,
                status: 'inactive',
                plan: {
                    name: 'Free',
                    slug: 'free',
                    price: 0,
                    features: {},
                    limits: { bots: 0, transactions: 0 }
                },
                trial: { isActive: false, endsAt: null, daysRemaining: 0 },
                billing: { nextDate: null, daysUntilBilling: 0, autoRenew: false }
            },
            usage: {
                transactions: {
                    current: usage.transactions_count,
                    limit: 0,
                    percentage: 100,
                    isApproachingLimit: true
                },
                bots: {
                    current: usage.bots_created,
                    limit: 0,
                    percentage: 100,
                    isApproachingLimit: true
                },
                apiCalls: { current: 0, limit: 0, percentage: 0 },
                storage: { current: 0, limit: 0, percentage: 0 }
            },
            warnings: {
                trialEndingSoon: false,
                approachingTransactionLimit: true,
                approachingBotLimit: true,
                billingDueSoon: false
            }
        };
    }

    private buildSubscriptionResponse(
        subscription: UserSubscriptionRecord,
        usage: SubscriptionUsage
    ): SubscriptionStatusResponse {
        const plan = subscription.subscription_plans;
        const normalizedLimits = this.normalizePlanLimits(plan.slug || 'free', plan.limits);

        const isTrialActive = subscription.is_trial && subscription.status === 'active';
        const trialEndsAt = subscription.trial_ends_at ? new Date(subscription.trial_ends_at) : null;
        const daysUntilTrialEnd = isTrialActive && trialEndsAt
            ? Math.ceil((trialEndsAt.getTime() - Date.now()) / (1000 * 60 * 60 * 24))
            : 0;

        const transactionUsagePercent = normalizedLimits.transactions_per_month === -1
            ? 0
            : (usage.transactions_count / normalizedLimits.transactions_per_month) * 100;
        const botUsagePercent = normalizedLimits.bots === -1
            ? 0
            : (usage.bots_created / normalizedLimits.bots) * 100;

        const nextBillingDate = subscription.next_billing_date
            ? new Date(subscription.next_billing_date)
            : null;
        const daysUntilBilling = nextBillingDate
            ? Math.ceil((nextBillingDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24))
            : 0;

        return {
            hasSubscription: true,
            subscription: {
                id: subscription.id,
                status: subscription.status as ExtendedSubscriptionStatus,
                plan: {
                    name: plan.name,
                    slug: plan.slug,
                    price: plan.price,
                    features: plan.features,
                    limits: normalizedLimits
                },
                trial: {
                    isActive: isTrialActive,
                    endsAt: trialEndsAt,
                    daysRemaining: daysUntilTrialEnd
                },
                billing: {
                    nextDate: nextBillingDate,
                    daysUntilBilling,
                    autoRenew: subscription.auto_renew
                }
            },
            usage: {
                transactions: {
                    current: usage.transactions_count,
                    limit: normalizedLimits.transactions_per_month,
                    percentage: transactionUsagePercent,
                    isApproachingLimit: transactionUsagePercent > 80
                },
                bots: {
                    current: usage.bots_created,
                    limit: normalizedLimits.bots,
                    percentage: botUsagePercent,
                    isApproachingLimit: botUsagePercent > 80
                },
                apiCalls: {
                    current: usage.api_calls_count,
                    limit: -1,
                    percentage: 0
                },
                storage: {
                    current: usage.storage_used_mb,
                    limit: -1,
                    percentage: 0
                }
            },
            warnings: {
                trialEndingSoon: isTrialActive && daysUntilTrialEnd <= 2,
                approachingTransactionLimit: transactionUsagePercent > 80,
                approachingBotLimit: botUsagePercent > 80,
                billingDueSoon: daysUntilBilling <= 3 && daysUntilBilling > 0
            }
        };
    }

    private transformHistoryItem(tx: SubscriptionTransactionRecord, now: Date): SubscriptionHistoryItem {
        const metadata = this.normalizeMetadata(tx.metadata);
        const expiredAt = this.toNullableString(metadata.expired_at ?? metadata.expires_at);

        let computedStatus: SubscriptionHistoryStatus = metadata.payment_status || 'pending';
        if (computedStatus === 'pending' && expiredAt && now > new Date(expiredAt)) {
            computedStatus = 'expired';
        }

        const amount = this.toNumber(tx.amount);
        const fee = this.toNumber(metadata.fee ?? metadata.customer_fee ?? 0);
        const total = this.toNumber(metadata.total ?? metadata.total_with_fee ?? amount);

        return {
            id: tx.id,
            invoice: this.pickFirstString([
                metadata.sekalipay_ref_id,
                metadata.sakurupiah_merchant_ref,
                metadata.sekalipay_invoice,
                metadata.sakurupiah_trx_id
            ]),
            gateway_invoice: this.pickFirstString([metadata.sekalipay_invoice, metadata.sakurupiah_trx_id]),
            plan_name: this.toNullableString(metadata.plan_name) || this.getPlanName(this.toNullableString(metadata.plan_slug) || ''),
            plan_slug: this.toNullableString(metadata.plan_slug) || '',
            amount,
            fee,
            total,
            status: computedStatus,
            payment_gateway: this.resolvePaymentGateway(metadata),
            payment_method: this.toNullableString(metadata.payment_code) || this.toNullableString(metadata.payment_method) || 'QRIS',
            created_at: tx.created_at,
            completed_at: this.toNullableString(metadata.completed_at),
            expired_at: expiredAt
        };
    }

    private getPlanName(slug: string): string {
        if (!slug) {
            return 'Unknown';
        }

        return slug
            .split('_')
            .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
            .join(' ');
    }

    private calculateProratedAmount(
        isUpgrade: boolean,
        currentPeriodEnd: string | null,
        currentPrice: number,
        nextPrice: number
    ): number {
        if (!isUpgrade) {
            return 0;
        }

        const currentPeriodEndDate = new Date(currentPeriodEnd || new Date().toISOString());
        const now = new Date();
        const daysRemaining = Math.max(
            0,
            Math.ceil((currentPeriodEndDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24))
        );
        const priceDifference = Math.abs(nextPrice - currentPrice);

        return Number(((priceDifference * daysRemaining) / 30).toFixed(2));
    }

    private normalizePlanLimits(
        planSlug: string,
        limits: SubscriptionLimits | Record<string, unknown>
    ): SubscriptionLimits & { transactions_per_month: number } {
        const rawLimits = this.toRecord(limits);
        const basePlanSlug = planSlug.replace('_monthly', '').replace('_yearly', '');

        const transactionLimit = this.toNumberOrUndefined(rawLimits.transactions)
            ?? this.toNumberOrUndefined(rawLimits.transactions_per_month)
            ?? (basePlanSlug === 'pro' ? -1 : DEFAULT_TRANSACTION_LIMIT);

        const botLimit = this.toNumberOrUndefined(rawLimits.bots)
            ?? (basePlanSlug === 'pro' ? 3 : 1);

        return {
            ...limits,
            bots: botLimit,
            transactions: transactionLimit,
            transactions_per_month: transactionLimit
        };
    }

    private filterHistoryByStatus(
        history: SubscriptionHistoryItem[],
        status: HistoryFilterStatus
    ): SubscriptionHistoryItem[] {
        if (status === 'all') {
            return history;
        }

        return history.filter((item) => item.status === status);
    }

    private normalizePage(page?: number): number {
        if (!page || !Number.isFinite(page) || page < 1) {
            return HISTORY_DEFAULT_PAGE;
        }

        return Math.floor(page);
    }

    private normalizeLimit(limit?: number): number {
        if (!limit || !Number.isFinite(limit) || limit < 1) {
            return HISTORY_DEFAULT_LIMIT;
        }

        return Math.min(Math.floor(limit), HISTORY_MAX_LIMIT);
    }

    private normalizeMetadata(metadata: TransactionMetadata | null): TransactionMetadata {
        if (!metadata || typeof metadata !== 'object') {
            return {};
        }

        return metadata;
    }

    private resolvePaymentGateway(metadata: TransactionMetadata): PaymentGateway {
        if (metadata.gateway === 'sekalipay' || metadata.gateway === 'sakurupiah') {
            return metadata.gateway;
        }

        return metadata.sekalipay_invoice ? 'sekalipay' : 'sakurupiah';
    }

    private toRecord(value: unknown): Record<string, unknown> {
        if (!value || typeof value !== 'object' || Array.isArray(value)) {
            return {};
        }

        return value as Record<string, unknown>;
    }

    private toNumber(value: unknown): number {
        if (typeof value === 'number' && Number.isFinite(value)) {
            return value;
        }

        if (typeof value === 'string') {
            const parsed = Number.parseFloat(value);
            if (Number.isFinite(parsed)) {
                return parsed;
            }
        }

        return 0;
    }

    private toNumberOrUndefined(value: unknown): number | undefined {
        const parsed = this.toNumber(value);
        if (parsed === 0 && value !== 0 && value !== '0') {
            return undefined;
        }

        return parsed;
    }

    private toNullableString(value: unknown): string | null {
        if (typeof value === 'string' && value.trim()) {
            return value;
        }

        return null;
    }

    private pickFirstString(values: unknown[]): string {
        for (const value of values) {
            const normalized = this.toNullableString(value);
            if (normalized) {
                return normalized;
            }
        }

        return '';
    }
}

export const subscriptionService = new SubscriptionService();
