import { logger } from './logger'
import { createServiceRoleSupabase } from '@/lib/supabase'
import { getSakurupiahStatus } from '@/lib/sakurupiah-proxy'
import { getSekalipayPaymentStatus } from '@/lib/sekalipay-proxy'
import { isPaymentCompleted } from '@/lib/constants'
import { getInternalApiUrl } from '@/lib/url-utils'

export interface MonitoringResult {
  total_checked: number
  completed_found: number
  processed_successfully: number
  notifications_sent: number
  errors: number
  details: unknown[]
}

export interface PaymentCheckResult {
  isPaid: boolean
  paymentStatus: string
  gateway: string
  statusData: unknown
  error?: string
}

export const WEBHOOK_GRACE_PERIOD_MS = 60_000
export const STUCK_ORDER_THRESHOLD_MS = 5 * 60 * 1000
export const MONITORING_WINDOW_MS = 2 * 60 * 60 * 1000

type OrderMetadata = {
  gateway?: string
  sekalipay_invoice?: string
  sakurupiah_trx_id?: string
  sekalipay_ref_id?: string
  webhook_processed?: boolean
  notification_sent?: boolean
  processed_by?: string
}

type MonitorOrder = {
  created_at: string
  metadata?: OrderMetadata | null
  status?: string | null
  payment_status?: string | null
}

type SekalipayStatusResult = {
  status?: boolean
  message?: string
  data?: {
    status?: string
    [key: string]: unknown
  }
}

type SakurupiahStatusResult = {
  success?: boolean
  error?: string
  data?: {
    data?: Array<{ status?: string }> | { status?: string }
    status?: string
    [key: string]: unknown
  }
}

type ProcessCompletionResult = { success: boolean; data?: unknown; error?: string }

function resolveGateway(order: MonitorOrder): string {
  return order.metadata?.gateway || 'sakurupiah'
}

function resolveInvoice(order: MonitorOrder, gateway: string): string | undefined {
  if (gateway === 'sekalipay') {
    return order.metadata?.sekalipay_invoice
  }

  return order.metadata?.sakurupiah_trx_id
}

function resolvePaymentStatus(gateway: string, statusData: unknown): string {
  if (gateway === 'sekalipay') {
    const data = statusData as { status?: string } | null
    return data?.status?.toLowerCase() || 'unknown'
  }

  const data = statusData as {
    data?: Array<{ status?: string }> | { status?: string }
    status?: string
  } | null

  if (Array.isArray(data?.data) && data.data[0]?.status) {
    return data.data[0].status
  }

  if (data?.data && !Array.isArray(data.data) && data.data.status) {
    return data.data.status
  }

  return data?.status || 'unknown'
}

async function requestPaymentStatus(order: MonitorOrder, gateway: string, invoice: string): Promise<{
  statusData: unknown
  error?: string
}> {
  if (gateway === 'sekalipay') {
    const refId = order.metadata?.sekalipay_ref_id || invoice
    const statusResult = await getSekalipayPaymentStatus(refId) as SekalipayStatusResult

    if (!statusResult.status) {
      return {
        statusData: null,
        error: statusResult.message || 'Unknown error'
      }
    }

    return { statusData: statusResult.data }
  }

  const statusResult = await getSakurupiahStatus(invoice) as SakurupiahStatusResult
  if (!statusResult.success) {
    return {
      statusData: null,
      error: statusResult.error || 'Unknown error'
    }
  }

  return { statusData: statusResult.data }
}

export async function checkPaymentStatus(order: MonitorOrder): Promise<PaymentCheckResult> {
  const gateway = resolveGateway(order)
  const invoice = resolveInvoice(order, gateway)

  if (!invoice) {
    return {
      isPaid: false,
      paymentStatus: 'unknown',
      gateway,
      statusData: null,
      error: `Missing ${gateway} invoice in metadata`
    }
  }

  try {
    const paymentRequest = await requestPaymentStatus(order, gateway, invoice)
    if (paymentRequest.error) {
      return {
        isPaid: false,
        paymentStatus: 'api_error',
        gateway,
        statusData: paymentRequest.statusData,
        error: paymentRequest.error
      }
    }

    const statusData = paymentRequest.statusData
    const paymentStatus = resolvePaymentStatus(gateway, statusData)

    const isPaid = isPaymentCompleted(paymentStatus)

    return { isPaid, paymentStatus, gateway, statusData }
  } catch (error) {
    return {
      isPaid: false,
      paymentStatus: 'error',
      gateway,
      statusData: null,
      error: error instanceof Error ? error.message : 'Unknown error'
    }
  }
}

export function isOrderAlreadyProcessed(order: MonitorOrder): boolean {
  return (
    order.metadata?.webhook_processed === true ||
    order.metadata?.notification_sent === true ||
    order.status === 'delivered' ||
    (order.payment_status === 'paid' && Boolean(order.metadata?.processed_by))
  )
}

export function isWithinGracePeriod(order: MonitorOrder): boolean {
  const orderAge = Date.now() - new Date(order.created_at).getTime()
  return orderAge < WEBHOOK_GRACE_PERIOD_MS
}

export function getOrderAge(order: MonitorOrder): number {
  return Date.now() - new Date(order.created_at).getTime()
}

export function createEmptyResult(): MonitoringResult {
  return {
    total_checked: 0,
    completed_found: 0,
    processed_successfully: 0,
    notifications_sent: 0,
    errors: 0,
    details: []
  }
}

export async function fetchPendingOrders() {
  const supabase = createServiceRoleSupabase()
  const windowStart = new Date(Date.now() - MONITORING_WINDOW_MS).toISOString()

  const { data, error } = await supabase
    .from('orders')
    .select('*')
    .eq('payment_status', 'pending')
    .gte('created_at', windowStart)
    .or('metadata->>gateway.eq.sekalipay,metadata->>gateway.eq.sakurupiah,payment_method.ilike.%qris%')
    .order('created_at', { ascending: false })

  if (error) {
    logger.error('[EnhancedMonitorCore] Failed to fetch pending orders:', error)
    throw error
  }

  return data || []
}

export async function fetchStuckOrders() {
  const supabase = createServiceRoleSupabase()
  const windowStart = new Date(Date.now() - MONITORING_WINDOW_MS).toISOString()
  const thresholdTime = new Date(Date.now() - STUCK_ORDER_THRESHOLD_MS).toISOString()

  const { data, error } = await supabase
    .from('orders')
    .select('*')
    .eq('payment_status', 'paid')
    .in('status', ['confirmed', 'processing'])
    .is('metadata->>webhook_processed', null)
    .gte('created_at', windowStart)
    .lte('updated_at', thresholdTime)
    .or('metadata->>gateway.eq.sekalipay,metadata->>gateway.eq.sakurupiah,payment_method.ilike.%qris%')
    .order('created_at', { ascending: false })
    .limit(10)

  if (error) {
    logger.error('[EnhancedMonitorCore] Failed to fetch stuck orders:', error)
    return []
  }

  return data || []
}

export async function callProcessCompletion(
  invoice: string,
  source: string = 'enhanced_monitor'
): Promise<ProcessCompletionResult> {
  try {
    const response = await fetch(getInternalApiUrl('/api/payments/process-completion'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ invoice, source })
    })

    if (response.ok) {
      const data = await response.json()
      return { success: true, data }
    } else {
      const errorText = await response.text()
      return { success: false, error: errorText }
    }
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error'
    }
  }
}
