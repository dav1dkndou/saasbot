/**
 * Checkout Service
 * Handles checkout/order details by invoice
 */

import { createServiceRoleSupabase } from '@/lib/supabase'
import { getSakurupiahTransactionStatus } from '@/lib/sakurupiah-proxy'
import { getSekalipayPaymentStatus } from '@/lib/sekalipay-proxy'

type Gateway = 'sekalipay' | 'sakurupiah'

type StoreRecord = {
  name?: string
  logo_url?: string
}

type BotRecord = {
  slug?: string
}

type CustomerRecord = {
  bots?: BotRecord | BotRecord[]
}

type OrderRecord = {
  id: string
  store_id: string | null
  customer_id: string | null
  total_amount: string | number
  currency: string | null
  status: string
  payment_status: string
  payment_method: string
  created_at: string
  updated_at: string
  metadata: Record<string, unknown> | null
  stores: StoreRecord | null
}

type PaymentDetails = {
  invoice: string
  ref_id: string
  qr_link: string
  payment_link: string
  expires_at: string
  customer_fee: number
  fee_percentage: string
  gateway: Gateway
}

const CHECKOUT_EXPIRY_MS = 5 * 60 * 1000
const STATUS_PENDING = 'pending'
const STATUS_FAILED = 'failed'
const STATUS_PAID = 'paid'

export interface CheckoutOrderResponse {
  id: string
  store: {
    name: string
    slug: string
    logo_url: string | null
  }
  total_amount: number
  customer_fee: number
  fee_percentage: string
  total_with_fee: number
  currency: string
  status: string
  payment_status: string
  payment_method: string
  created_at: string
  payment: {
    invoice: string
    ref_id: string
    qr_link: string
    payment_link: string
    expires_at: string
    customer_fee: number
    fee_percentage: string
    gateway: string
  }
  is_expired: boolean
}

class CheckoutService {
  private supabase = createServiceRoleSupabase()

  private toAmount(value: string | number): number {
    return typeof value === 'number' ? value : parseFloat(value)
  }

  private expiryFromCreatedAt(createdAt: string): string {
    return new Date(new Date(createdAt).getTime() + CHECKOUT_EXPIRY_MS).toISOString()
  }

  private getGateway(metadata: Record<string, unknown>): Gateway {
    const gateway = metadata?.gateway as string | undefined
    if (gateway === 'sekalipay' || gateway === 'sakurupiah') {
      return gateway
    }

    return metadata?.sekalipay_invoice ? 'sekalipay' : 'sakurupiah'
  }

  private buildPaymentDetails(invoice: string, order: OrderRecord, metadata: Record<string, unknown>): PaymentDetails {
    const gateway = this.getGateway(metadata)
    const customerFee = (metadata?.fee as number) || (metadata?.customer_fee as number) || 0
    const feePercentage = (metadata?.fee_percentage as string) || (gateway === 'sekalipay' ? 'varies' : '0.70%')

    return {
      invoice: (metadata?.sekalipay_invoice as string) || (metadata?.sakurupiah_trx_id as string) || invoice,
      ref_id: ((metadata?.sekalipay_ref_id as string) || (metadata?.sakurupiah_merchant_ref as string) || '') as string,
      qr_link: (metadata?.qr_link as string) || '',
      payment_link: (metadata?.payment_link as string) || '',
      expires_at: this.expiryFromCreatedAt(order.created_at),
      customer_fee: customerFee,
      fee_percentage: feePercentage,
      gateway,
    }
  }

  private async resolveBotSlug(customerId: string | null): Promise<string> {
    if (!customerId) {
      return 'unknown'
    }

    const { data: customer } = await this.supabase
      .from('customers')
      .select('bot_id, bots!inner(slug)')
      .eq('id', customerId)
      .maybeSingle()

    const customerRecord = customer as CustomerRecord | null
    if (!customerRecord?.bots) {
      return 'unknown'
    }

    const bots = Array.isArray(customerRecord.bots) ? customerRecord.bots[0] : customerRecord.bots
    return bots?.slug || 'unknown'
  }

  private async resolveLatestPaymentStatus(
    currentStatus: string,
    orderStatus: string,
    paymentDetails: PaymentDetails,
    isExpired: boolean
  ): Promise<string> {
    const isCancelled = ['cancelled', STATUS_FAILED].includes(orderStatus) || ['cancelled', STATUS_FAILED].includes(currentStatus)

    if (isCancelled) {
      return STATUS_FAILED
    }

    if (currentStatus !== STATUS_PENDING || isExpired) {
      return currentStatus
    }

    try {
      if (paymentDetails.gateway === 'sekalipay') {
        const statusResult = await getSekalipayPaymentStatus(paymentDetails.ref_id)
        if (statusResult.status && statusResult.data) {
          const sekalipayStatus = statusResult.data.status?.toLowerCase()
          if (['paid', 'completed'].includes(sekalipayStatus)) {
            return STATUS_PAID
          }
          if (['canceled', 'expired'].includes(sekalipayStatus)) {
            return STATUS_FAILED
          }
        }
      } else {
        const statusResult = await getSakurupiahTransactionStatus(paymentDetails.invoice)
        if (statusResult.success && statusResult.data) {
          const sakurupiahStatus = statusResult.data.status?.toLowerCase()
          if (['success', STATUS_PAID].includes(sakurupiahStatus)) {
            return STATUS_PAID
          }
          if (['expired', STATUS_FAILED].includes(sakurupiahStatus)) {
            return STATUS_FAILED
          }
        }
      }
    } catch {
      return currentStatus
    }

    return currentStatus
  }

  async getOrderByInvoice(invoice: string): Promise<{
    success: boolean
    order?: CheckoutOrderResponse
    error?: string
  }> {
    const { data: orders, error: orderError } = await this.supabase
      .from('orders')
      .select(`
        id,
        store_id,
        customer_id,
        total_amount,
        currency,
        status,
        payment_status,
        payment_method,
        created_at,
        updated_at,
        metadata,
        stores!inner(name, logo_url)
      `)
      .or(`metadata->>sakurupiah_trx_id.eq.${invoice},metadata->>sakurupiah_merchant_ref.eq.${invoice},metadata->>sekalipay_invoice.eq.${invoice},metadata->>sekalipay_ref_id.eq.${invoice}`)
      .order('created_at', { ascending: false })
      .limit(1)

    if (orderError) {
      return { success: false, error: 'Failed to fetch order details' }
    }

    if (!orders || orders.length === 0) {
      return { success: false, error: 'Order not found' }
    }

    const order = orders[0] as unknown as OrderRecord
    const metadata = (order.metadata || {}) as Record<string, unknown>
    const botSlug = await this.resolveBotSlug(order.customer_id)
    const paymentDetails = this.buildPaymentDetails(invoice, order, metadata)

    const isExpired = new Date(paymentDetails.expires_at) < new Date()
    const latestStatus = await this.resolveLatestPaymentStatus(
      order.payment_status,
      order.status,
      paymentDetails,
      isExpired
    )

    const storeData = (order.stores || {}) as StoreRecord
    const totalAmount = this.toAmount(order.total_amount)

    return {
      success: true,
      order: {
        id: order.id,
        store: {
          name: storeData?.name || 'Store',
          slug: botSlug,
          logo_url: storeData?.logo_url || null
        },
        total_amount: totalAmount,
        customer_fee: paymentDetails.customer_fee,
        fee_percentage: paymentDetails.fee_percentage,
        total_with_fee: totalAmount + paymentDetails.customer_fee,
        currency: order.currency || 'IDR',
        status: order.status,
        payment_status: latestStatus,
        payment_method: order.payment_method,
        created_at: order.created_at,
        payment: paymentDetails,
        is_expired: isExpired
      }
    }
  }
}

export const checkoutService = new CheckoutService()
