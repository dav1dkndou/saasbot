'use client'

import { use, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useCheckoutOrder } from '../hooks/useCheckoutOrder'
import { useCountdownTimer } from '../hooks/useCountdownTimer'
import {
    CheckoutCancelled,
    CheckoutContent,
    CheckoutError,
    CheckoutExpired,
    CheckoutLoading,
    CheckoutSuccess,
} from './CheckoutContent'

type CheckoutViewState = 'loading' | 'error' | 'success' | 'cancelled' | 'expired' | 'pending'

interface CheckoutPageWrapperProps {
    params: Promise<{ invoice: string }>
}

const REDIRECT_DELAY_MS = 2000

const resolveCheckoutState = (
    isLoading: boolean,
    hasError: boolean,
    hasOrder: boolean,
    isPaid: boolean,
    isCancelled: boolean,
    isExpired: boolean,
): CheckoutViewState => {
    if (isLoading) {
        return 'loading'
    }

    if (hasError || !hasOrder) {
        return 'error'
    }

    if (isPaid) {
        return 'success'
    }

    if (isCancelled) {
        return 'cancelled'
    }

    if (isExpired) {
        return 'expired'
    }

    return 'pending'
}

export function CheckoutPageWrapper({ params }: CheckoutPageWrapperProps) {
    const { invoice } = use(params)
    const router = useRouter()
    const [isRefreshing, setIsRefreshing] = useState(false)

    const { data, isLoading, error, refetch } = useCheckoutOrder(invoice)
    const order = data?.order

    const { isExpired: countdownExpired } = useCountdownTimer(order?.payment.expires_at)

    const isPaid = order?.payment_status === 'paid'
    const isCancelled = order?.payment_status === 'failed' || order?.status === 'cancelled'
    const expired = Boolean(order?.is_expired || countdownExpired)

    const viewState = useMemo(() => {
        return resolveCheckoutState(isLoading, Boolean(error), Boolean(order), isPaid, isCancelled, expired)
    }, [isLoading, error, order, isPaid, isCancelled, expired])

    const handleRefresh = async () => {
        setIsRefreshing(true)
        try {
            await refetch()
        } finally {
            setIsRefreshing(false)
        }
    }

    useEffect(() => {
        if (!isPaid || !order) {
            return undefined
        }

        const timeout = window.setTimeout(() => {
            router.push(`/store/${order.store.slug}`)
        }, REDIRECT_DELAY_MS)

        return () => {
            window.clearTimeout(timeout)
        }
    }, [isPaid, order, router])

    if (viewState === 'loading') {
        return <CheckoutLoading />
    }

    if (viewState === 'error') {
        return <CheckoutError error={error?.message || null} />
    }

    if (!order) {
        return <CheckoutError error={error?.message || null} />
    }

    if (viewState === 'success') {
        return <CheckoutSuccess order={order} />
    }

    if (viewState === 'cancelled') {
        return <CheckoutCancelled order={order} />
    }

    if (viewState === 'expired') {
        return <CheckoutExpired order={order} />
    }

    return <CheckoutContent order={order} isRefreshing={isRefreshing} onRefresh={handleRefresh} />
}
