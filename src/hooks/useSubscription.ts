'use client'

import { useAuth } from '@/contexts/auth/providers/AuthProvider'
import {
    PlanSlug,
    useCreatePaymentWithUserId,
    useStartTrialWithUserId,
    useSubscriptionStatus,
    useUpgradePlanWithUserId,
} from '@/features/subscription'

type LimitType = 'bots' | 'transactions'

type LimitState = {
    allowed: boolean
    current: number
    limit: number
    percentage: number
}

const DEFAULT_LIMIT: LimitState = {
    allowed: false,
    current: 0,
    limit: 0,
    percentage: 0,
}

const UPGRADE_MESSAGES: Record<string, string> = {
    digiflazz_integration: 'Upgrade ke Pro untuk akses integrasi Digiflazz H2H!',
    full_branding: 'Upgrade ke Pro untuk kustomisasi penuh!',
    referral_codes: 'Upgrade ke Pro untuk fitur referral & discount!',
    priority_support: 'Upgrade ke Pro untuk priority support!',
    multi_store: 'Upgrade ke Pro untuk 3 bot & multi-store!',
}

const DEFAULT_USAGE = {
    current: 0,
    limit: 0,
    percentage: 0,
}

function ensureAuthenticatedUserId(userId?: string): string {
    if (!userId) {
        throw new Error('User not authenticated')
    }

    return userId
}

function resolveUsageLimit(
    status: ReturnType<typeof useSubscriptionStatus>['data'],
    limitType: LimitType
): LimitState {
    if (!status?.hasSubscription) {
        return DEFAULT_LIMIT
    }

    const usage = status.usage?.[limitType]
    if (usage) {
        return {
            allowed: usage.limit === -1 || usage.current < usage.limit,
            current: usage.current,
            limit: usage.limit,
            percentage: usage.percentage,
        }
    }

    const planLimit = Number(status.subscription?.plan?.limits?.[limitType] || 0)
    return {
        allowed: planLimit === -1 || planLimit > 0,
        current: 0,
        limit: planLimit,
        percentage: 0,
    }
}

export function useSubscription() {
    const { user } = useAuth()

    const {
        data: status,
        isLoading: loading,
        error: queryError,
        refetch: refetchStatus,
    } = useSubscriptionStatus(user?.id)

    const startTrialMutation = useStartTrialWithUserId(user?.id)
    const createPaymentMutation = useCreatePaymentWithUserId(user?.id)
    const upgradePlanMutation = useUpgradePlanWithUserId(user?.id)

    const startTrial = async (planSlug: PlanSlug) => {
        ensureAuthenticatedUserId(user?.id)
        return startTrialMutation.startTrialForPlan(planSlug)
    }

    const createPayment = async (planSlug: PlanSlug) => {
        ensureAuthenticatedUserId(user?.id)
        return createPaymentMutation.createPaymentForPlan(planSlug)
    }

    const upgradePlan = async (newPlanSlug: PlanSlug, paymentVerified = false) => {
        ensureAuthenticatedUserId(user?.id)
        return upgradePlanMutation.upgradeToPlan(newPlanSlug, paymentVerified)
    }

    const refetch = async () => {
        await refetchStatus()
    }

    const checkFeatureAccess = (feature: string): boolean => {
        if (!status?.hasSubscription || !status.subscription) {
            return false
        }

        return status.subscription.plan.features[feature] === true
    }

    const checkLimit = (limitType: LimitType): LimitState =>
        resolveUsageLimit(status, limitType)

    const getUpgradeMessage = (feature: string): string =>
        UPGRADE_MESSAGES[feature] || 'Upgrade ke Pro untuk akses fitur ini!'

    const isTrialEndingSoon = (): boolean =>
        status?.warnings?.trialEndingSoon || false

    const isApproachingLimits = (): boolean =>
        Boolean(
            status?.warnings?.approachingTransactionLimit ||
            status?.warnings?.approachingBotLimit
        )

    const transactionUsage = status?.usage?.transactions || DEFAULT_USAGE
    const botUsage = status?.usage?.bots || DEFAULT_USAGE

    return {
        status: status || null,
        loading,
        error: queryError?.message || null,
        startTrial,
        createPayment,
        upgradePlan,
        refetch,
        isStartingTrial: startTrialMutation.isPending,
        isCreatingPayment: createPaymentMutation.isPending,
        isUpgrading: upgradePlanMutation.isPending,
        checkFeatureAccess,
        checkLimit,
        getUpgradeMessage,
        isTrialEndingSoon,
        isApproachingLimits,
        hasSubscription: status?.hasSubscription || false,
        isOnTrial: status?.subscription?.trial.isActive || false,
        planName: status?.subscription?.plan.name || null,
        planSlug: status?.subscription?.plan.slug || null,
        daysUntilTrialEnd: status?.subscription?.trial.daysRemaining || 0,
        transactionUsage,
        botUsage,
    }
}
