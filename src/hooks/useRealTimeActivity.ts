'use client'

import { useState, useEffect, useCallback } from 'react'
import { createClientComponentClient } from '@supabase/auth-helpers-nextjs'
import type { Database } from '@/lib/supabase'
import { useAuth } from '@/contexts/auth/providers/AuthProvider'
import { logger } from '@/lib/logger'

export interface ActivityItem {
    id: string
    type: 'order' | 'chat' | 'payment' | 'signup' | 'view' | 'bot_activity' | 'product_create'
    icon: string
    message: string
    time: string
    timestamp: Date
    metadata?: Record<string, unknown>
}

interface UseRealTimeActivityReturn {
    activities: ActivityItem[]
    loading: boolean
    error: string | null
    refetch: () => Promise<void>
}

type OrderRow = {
    id: string
    total_amount: number | null
    payment_status: string | null
    created_at: string
    order_items?: Array<{ product_name?: string | null; quantity?: number | null }> | null
}

type BotUsageRow = {
    id: string
    usage_type: string
    count: number
    created_at: string
    metadata?: Record<string, unknown> | null
    bots?: { name?: string | null } | Array<{ name?: string | null }> | null
}

type CustomerInteractionRow = {
    id: string
    telegram_id: number
    first_name: string | null
    last_name: string | null
    last_interaction: string
    created_at: string
}

type ActivityLogRow = {
    id: string
    action: string
    description: string | null
    created_at: string
    metadata?: Record<string, unknown> | null
}

const HOURS_24_MS = 24 * 60 * 60 * 1000
const ORDERS_LIMIT = 5
const BOT_USAGE_LIMIT = 5
const CUSTOMERS_LIMIT = 3
const LOGS_LIMIT = 3

function getSinceIso(): string {
    return new Date(Date.now() - HOURS_24_MS).toISOString()
}

function safeDate(value: string): Date {
    const parsed = new Date(value)
    if (Number.isNaN(parsed.getTime())) {
        return new Date()
    }
    return parsed
}

function toBotName(value: BotUsageRow['bots']): string {
    if (!value) {
        return 'Bot'
    }
    if (Array.isArray(value)) {
        return value[0]?.name || 'Bot'
    }
    return value.name || 'Bot'
}

function formatRupiah(value: number): string {
    return value.toLocaleString('id-ID')
}

function normalizeCustomerName(firstName: string | null, lastName: string | null): string {
    return `${firstName || ''} ${lastName || ''}`.trim() || 'Customer'
}

function mapOrders(rows: OrderRow[]): ActivityItem[] {
    return rows.map((order) => {
        const productName = order.order_items?.[0]?.product_name || 'Produk'
        const amount = Number(order.total_amount || 0)
        const paid = order.payment_status === 'paid'
        const createdAt = safeDate(order.created_at)

        return {
            id: `order-${order.id}`,
            type: paid ? 'payment' : 'order',
            icon: '',
            message: paid
                ? `Pembayaran berhasil - ${productName} - Rp ${formatRupiah(amount)}`
                : `Order baru ${productName} - Rp ${formatRupiah(amount)}`,
            time: formatTimeAgo(createdAt),
            timestamp: createdAt,
            metadata: {
                orderId: order.id,
                amount,
                productName,
                paymentStatus: order.payment_status
            }
        }
    })
}

function mapBotUsage(rows: BotUsageRow[]): ActivityItem[] {
    return rows.map((usage) => {
        const botName = toBotName(usage.bots)
        const createdAt = safeDate(usage.created_at)

        let message = `${botName} - ${usage.usage_type}`
        const icon = ''
        let type: ActivityItem['type'] = 'bot_activity'

        if (usage.usage_type === 'message_sent') {
            message = `${botName} mengirim ${usage.count} pesan`
            type = 'chat'
        } else if (usage.usage_type === 'message_received') {
            message = `${botName} menerima ${usage.count} pesan dari customer`
            type = 'chat'
        } else if (usage.usage_type === 'order_processed') {
            message = `${botName} memproses ${usage.count} order`
            type = 'order'
        } else if (usage.usage_type === 'product_delivered') {
            message = `${botName} mengirim ${usage.count} produk digital`
            type = 'view'
        }

        return {
            id: `bot-usage-${usage.id}`,
            type,
            icon,
            message,
            time: formatTimeAgo(createdAt),
            timestamp: createdAt,
            metadata: {
                botName,
                usageType: usage.usage_type,
                count: usage.count
            }
        }
    })
}

function mapCustomerInteractions(rows: CustomerInteractionRow[]): ActivityItem[] {
    return rows.map((customer) => {
        const customerName = normalizeCustomerName(customer.first_name, customer.last_name)
        const createdAtMs = safeDate(customer.created_at).getTime()
        const recentCutoff = Date.now() - HOURS_24_MS
        const isNewCustomer = createdAtMs > recentCutoff
        const interactionAt = safeDate(customer.last_interaction)

        return {
            id: `customer-${customer.id}`,
            type: isNewCustomer ? 'signup' : 'chat',
            icon: '',
            message: isNewCustomer
                ? `Customer baru bergabung: ${customerName}`
                : `${customerName} berinteraksi dengan bot`,
            time: formatTimeAgo(interactionAt),
            timestamp: interactionAt,
            metadata: {
                customerId: customer.id,
                customerName,
                telegramId: customer.telegram_id,
                isNewCustomer
            }
        }
    })
}

function mapActivityLogs(rows: ActivityLogRow[]): ActivityItem[] {
    return rows.map((log) => {
        const icon = ''
        let type: ActivityItem['type'] = 'view'

        if (log.action.includes('product')) {
            type = 'product_create'
        } else if (log.action.includes('bot')) {
            type = 'bot_activity'
        } else if (log.action.includes('payment')) {
            type = 'payment'
        }

        const createdAt = safeDate(log.created_at)

        return {
            id: `log-${log.id}`,
            type,
            icon,
            message: log.description || log.action,
            time: formatTimeAgo(createdAt),
            timestamp: createdAt,
            metadata: log.metadata || {}
        }
    })
}

function sortAndLimitActivities(items: ActivityItem[], limit: number): ActivityItem[] {
    return items
        .sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime())
        .slice(0, limit)
}

export function useRealTimeActivity(limit: number = 10): UseRealTimeActivityReturn {
    const { user, userError } = useAuth()
    const [activities, setActivities] = useState<ActivityItem[]>([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState<string | null>(null)

    const supabase = createClientComponentClient<Database>()

    const fetchRealTimeActivity = useCallback(async () => {
        try {
            setLoading(true)
            setError(null)

            if (userError || !user) {
                throw new Error('User not authenticated')
            }

            const sinceIso = getSinceIso()

            const { data: recentOrders, error: ordersError } = await supabase
                .from('orders')
                .select(`
          id,
          total_amount,
          user_name,
          payment_status,
          created_at,
          order_items (
            product_name,
            quantity
          ),
          stores!inner (user_id)
        `)
                .eq('stores.user_id', user.id)
                .gte('created_at', sinceIso)
                .order('created_at', { ascending: false })
                .limit(ORDERS_LIMIT)

            const { data: botUsage, error: botUsageError } = await supabase
                .from('bot_usage')
                .select(`
          id,
          usage_type,
          count,
          created_at,
          metadata,
          bots (name)
        `)
                .eq('user_id', user.id)
                .gte('created_at', sinceIso)
                .order('created_at', { ascending: false })
                .limit(BOT_USAGE_LIMIT)

            const { data: customerInteractions, error: customersError } = await supabase
                .from('customers')
                .select(`
          id,
          telegram_id,
          first_name,
          last_name,
          last_interaction,
          created_at,
          orders!inner (
            stores!inner (user_id)
          )
        `)
                .eq('orders.stores.user_id', user.id)
                .gte('last_interaction', sinceIso)
                .order('last_interaction', { ascending: false })
                .limit(CUSTOMERS_LIMIT)

            const { data: activityLogs, error: logsError } = await supabase
                .from('activity_logs')
                .select('id, action, description, created_at, metadata')
                .eq('user_id', user.id)
                .gte('created_at', sinceIso)
                .order('created_at', { ascending: false })
                .limit(LOGS_LIMIT)

            const allActivities: ActivityItem[] = []

            if (!ordersError && recentOrders) {
                allActivities.push(...mapOrders(recentOrders as unknown as OrderRow[]))
            }

            if (!botUsageError && botUsage) {
                allActivities.push(...mapBotUsage(botUsage as unknown as BotUsageRow[]))
            }

            if (!customersError && customerInteractions) {
                allActivities.push(...mapCustomerInteractions(customerInteractions as unknown as CustomerInteractionRow[]))
            }

            if (!logsError && activityLogs) {
                allActivities.push(...mapActivityLogs(activityLogs as unknown as ActivityLogRow[]))
            }

            setActivities(sortAndLimitActivities(allActivities, limit))
        } catch (err) {
            const errorMessage = err instanceof Error ? err.message : 'Failed to fetch real-time activity'
            logger.error('[RealTimeActivity] Error fetching activity:', err)
            setError(errorMessage)
        } finally {
            setLoading(false)
        }
    }, [supabase, limit, user, userError])

    useEffect(() => {
        void fetchRealTimeActivity()
    }, [fetchRealTimeActivity])

    return {
        activities,
        loading,
        error,
        refetch: fetchRealTimeActivity
    }
}

function formatTimeAgo(date: Date): string {
    const now = new Date()
    const diffInSeconds = Math.floor((now.getTime() - date.getTime()) / 1000)

    if (diffInSeconds < 60) {
        return `${diffInSeconds} detik lalu`
    }

    const diffInMinutes = Math.floor(diffInSeconds / 60)
    if (diffInMinutes < 60) {
        return `${diffInMinutes} menit lalu`
    }

    const diffInHours = Math.floor(diffInMinutes / 60)
    if (diffInHours < 24) {
        return `${diffInHours} jam lalu`
    }

    const diffInDays = Math.floor(diffInHours / 24)
    return `${diffInDays} hari lalu`
}

export function getActivityTypeColors(type: ActivityItem['type']): string {
    const colors = {
        order: 'text-green-400 bg-green-500/20',
        chat: 'text-blue-400 bg-blue-500/20',
        payment: 'text-purple-400 bg-purple-500/20',
        signup: 'text-pink-400 bg-pink-500/20',
        view: 'text-orange-400 bg-orange-500/20',
        bot_activity: 'text-cyan-400 bg-cyan-500/20',
        product_create: 'text-yellow-400 bg-yellow-500/20'
    }

    return colors[type] || 'text-gray-400 bg-gray-500/20'
}

export default useRealTimeActivity
