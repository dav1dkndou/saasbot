import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseServerClient } from '@/lib/supabase-server'
import { logger } from '@/lib/logger'
import { withErrorHandler, NotFoundError, DatabaseError } from '@/features/common'
import type { OrderDetail, OrderDetailResponse } from '@/types/api'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type CacheEntry<T> = {
  data: T
  expiresAt: number
}

type OrderProduct = {
  name?: string | null
  category?: string | null
  product_type?: string | null
}

type OrderItem = {
  product_id?: string | null
  product_name?: string | null
  quantity?: number | null
  price?: number | string | null
  total?: number | string | null
  products?: OrderProduct | null
}

type ProductAccount = {
  id: string
  email: string | null
  password: string | null
  status: string | null
  used_at: string | null
  product_id: string | null
}

type CustomerData = {
  telegram_id?: string | number | null
  first_name?: string | null
  last_name?: string | null
  username?: string | null
}

type StoreData = {
  name?: string | null
}

type RawOrder = {
  id: string
  telegram_user_id: string | number
  payment_status?: string | null
  status?: string | null
  admin_fee?: number | string | null
  discount?: number | string | null
  total_amount?: number | string | null
  payment_method?: string | null
  created_at?: string | null
  updated_at?: string | null
  notes?: string | null
  customer_data?: CustomerData | null
  customers?: CustomerData | null
  stores?: StoreData | null
  order_items?: OrderItem[] | null
}

const ORDER_DETAIL_CACHE_TTL_MS = 20_000
const orderDetailCache = new Map<string, CacheEntry<OrderDetailResponse>>()
const orderDetailInFlight = new Map<string, Promise<OrderDetailResponse>>()

const getTransactionStatus = (order: RawOrder): 'pending' | 'completed' | 'cancelled' | 'failed' => {
  if (order.payment_status === 'paid' || order.payment_status === 'confirmed') {
    return 'completed'
  }
  if (order.payment_status === 'failed' || order.status === 'cancelled') {
    return order.payment_status === 'failed' ? 'failed' : 'cancelled'
  }
  if (order.status === 'delivered' || order.status === 'completed') {
    return 'completed'
  }
  if (order.status === 'processing' || order.status === 'confirmed') {
    return 'pending'
  }
  return 'pending'
}

const getCachedOrderDetail = (orderId: string): OrderDetailResponse | null => {
  const entry = orderDetailCache.get(orderId)
  if (!entry || entry.expiresAt <= Date.now()) {
    if (entry) {
      orderDetailCache.delete(orderId)
    }
    return null
  }
  return entry.data
}

const setCachedOrderDetail = (orderId: string, payload: OrderDetailResponse) => {
  orderDetailCache.set(orderId, {
    data: payload,
    expiresAt: Date.now() + ORDER_DETAIL_CACHE_TTL_MS
  })
}

const getOrderDetailPayload = async (orderId: string): Promise<OrderDetailResponse> => {
  const cached = getCachedOrderDetail(orderId)
  if (cached) {
    return cached
  }

  const inFlightKey = `order-detail:${orderId}`
  const existing = orderDetailInFlight.get(inFlightKey)
  if (existing) {
    return existing
  }

  const pending = (async () => {
    const fromCache = getCachedOrderDetail(orderId)
    if (fromCache) {
      return fromCache
    }

    const supabase = await createSupabaseServerClient()

    const { data: order, error: orderError } = await supabase
      .from('orders')
      .select(`
        *,
        order_items (
          *,
          products (name, category, product_type)
        ),
        stores (name),
        customers (
          telegram_id,
          first_name,
          last_name,
          username
        )
      `)
      .eq('id', orderId)
      .single<RawOrder>()

    if (orderError) {
      logger.error('Error fetching order:', orderError)
      if (orderError.code === 'PGRST116') {
        throw new NotFoundError('Order')
      }
      throw new DatabaseError('Failed to fetch order')
    }

    if (!order) {
      throw new NotFoundError('Order')
    }

    const { data: productAccounts, error: accountsError } = await supabase
      .from('product_accounts')
      .select('id, email, password, status, used_at, product_id')
      .eq('order_id', orderId)
      .order('used_at', { ascending: true })

    if (accountsError) {
      logger.error('Error fetching product accounts:', accountsError)
    }

    const customerData = (order.customers || order.customer_data || {}) as CustomerData
    const actualStatus = getTransactionStatus(order)

    const orderItems = order.order_items || []
    const subtotal = orderItems.reduce((sum, item) => sum + Number(item.total || 0), 0)
    const adminFee = Number(order.admin_fee || 0)
    const discount = Number(order.discount || 0)
    const totalAmount = Number(order.total_amount || 0)
    const calculatedTotal = subtotal - discount + adminFee
    const paymentFee = totalAmount > calculatedTotal ? totalAmount - calculatedTotal : 0

    const transformedItems = orderItems.map(item => ({
      product_name: item.products?.name || item.product_name || 'Unknown Product',
      product_type: item.products?.product_type || 'physical',
      quantity: item.quantity || 1,
      price: Number(item.price || 0),
      total: Number(item.total || 0)
    }))

    const transformedAccounts = (productAccounts || []).map((acc: ProductAccount) => ({
      id: acc.id,
      email: acc.email || '',
      password: acc.password || '',
      status: acc.status || 'available',
      used_at: acc.used_at || ''
    }))

    const orderDetail: OrderDetail = {
      id: order.id,
      order_id: order.id,
      telegram_user_id: Number(order.telegram_user_id || 0),
      customer_name: customerData.first_name
        ? `${customerData.first_name} ${customerData.last_name || ''}`.trim()
        : customerData.username || `User ${String(order.telegram_user_id).slice(-4)}`,
      customer_telegram: customerData.username ? `@${customerData.username}` : undefined,
      subtotal,
      admin_fee: adminFee,
      payment_fee: paymentFee,
      discount,
      total_amount: totalAmount,
      status: actualStatus,
      payment_status: order.payment_status || undefined,
      payment_method: order.payment_method || 'Telegram Bot',
      created_at: order.created_at || new Date().toISOString(),
      updated_at: order.updated_at || new Date().toISOString(),
      notes: order.notes || undefined,
      order_items: transformedItems,
      product_accounts: transformedAccounts,
      accounts_count: transformedAccounts.length,
      store_name: order.stores?.name || undefined,
      bot_name: order.stores?.name || 'Telegram Bot'
    }

    const payload: OrderDetailResponse = { success: true, order: orderDetail }
    setCachedOrderDetail(orderId, payload)
    return payload
  })().finally(() => {
    orderDetailInFlight.delete(inFlightKey)
  })

  orderDetailInFlight.set(inFlightKey, pending)
  return pending
}

export const GET = withErrorHandler(async (
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) => {
  const { id: orderId } = await context.params
  const response = await getOrderDetailPayload(orderId)
  return NextResponse.json(response)
})
