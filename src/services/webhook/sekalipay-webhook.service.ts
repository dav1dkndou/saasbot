import { SupabaseClient } from '@supabase/supabase-js'
import type {
    WebhookPayload,
    WebhookTransaction,
    WebhookOrder,
    WebhookCustomer,
    WebhookProcessResult,
    TransactionType,
    WebhookStatus,
} from './types'

const SUCCESS_PAYMENT_STATUSES: WebhookStatus[] = ['paid', 'success', 'completed']

export class SekalipayWebhookService {
    constructor(private readonly supabase: SupabaseClient) { }

    async findTransaction(invoice: string, refId?: string): Promise<WebhookTransaction | null> {
        const filters = [`metadata->>sekalipay_invoice.eq.${invoice}`]

        if (refId) {
            filters.push(`metadata->>sekalipay_ref_id.eq.${refId}`)
        }

        const { data: transactions, error } = await this.supabase
            .from('customer_balance_transactions')
            .select('*')
            .or(filters.join(','))
            .limit(1)

        if (error || !transactions || transactions.length === 0) {
            return null
        }

        return transactions[0] as WebhookTransaction
    }

    async findOrderByInvoice(invoice: string, refId?: string): Promise<WebhookOrder | null> {
        const filters = [`metadata->>invoice.eq.${invoice}`]

        if (refId) {
            filters.push(`metadata->>gateway_ref_id.eq.${refId}`)
        }

        const { data: orders, error } = await this.supabase
            .from('orders')
            .select('*')
            .or(filters.join(','))
            .limit(1)

        if (error || !orders || orders.length === 0) {
            return null
        }

        return orders[0] as WebhookOrder
    }

    async getCustomer(customerId: string): Promise<WebhookCustomer | null> {
        const { data, error } = await this.supabase
            .from('customers')
            .select('id, balance, telegram_id')
            .eq('id', customerId)
            .single()

        if (error || !data) {
            return null
        }

        return data as WebhookCustomer
    }

    async processWebCheckoutOrder(order: WebhookOrder, payload: WebhookPayload): Promise<WebhookProcessResult> {
        if (!this.isPaymentSuccessful(payload.status)) {
            return {
                success: true,
                message: 'Order status unchanged',
                order_id: order.id
            }
        }

        if (order.payment_status === 'paid' || order.payment_status === 'completed') {
            return {
                success: true,
                message: 'Order already processed',
                order_id: order.id
            }
        }

        const processedAt = this.nowIso()

        const { error: updateError } = await this.supabase
            .from('orders')
            .update({
                payment_status: 'paid',
                status: 'confirmed',
                updated_at: processedAt,
                metadata: {
                    ...(order.metadata || {}),
                    payment_completed_at: processedAt,
                    webhook_processed: true
                }
            })
            .eq('id', order.id)

        if (updateError) {
            return {
                success: false,
                message: 'Failed to update order',
                error: updateError.message
            }
        }

        return {
            success: true,
            message: 'Web checkout order processed',
            order_id: order.id
        }
    }

    async processBalanceTopUp(
        transaction: WebhookTransaction,
        customer: WebhookCustomer,
        payload: WebhookPayload
    ): Promise<WebhookProcessResult> {
        if (!this.isPaymentSuccessful(payload.status)) {
            return {
                success: true,
                message: 'Top-up status unchanged',
                invoice: payload.invoice,
                amount: transaction.amount,
                new_balance: customer.balance || 0
            }
        }

        if (this.isAlreadyProcessed(transaction)) {
            return {
                success: true,
                message: 'Top-up already processed',
                invoice: payload.invoice,
                amount: transaction.amount,
                new_balance: customer.balance || 0
            }
        }

        const currentBalance = customer.balance || 0
        const newBalance = currentBalance + transaction.amount
        const completedAt = this.nowIso()

        const { error: balanceUpdateError } = await this.supabase
            .from('customers')
            .update({
                balance: newBalance,
                updated_at: completedAt
            })
            .eq('id', customer.id)

        if (balanceUpdateError) {
            return {
                success: false,
                message: 'Failed to update balance',
                error: balanceUpdateError.message
            }
        }

        const { error: transactionUpdateError } = await this.supabase
            .from('customer_balance_transactions')
            .update({
                balance_before: currentBalance,
                balance_after: newBalance,
                metadata: {
                    ...(transaction.metadata || {}),
                    payment_status: 'completed',
                    completed_at: completedAt,
                    webhook_data: payload,
                    notification_sent: false
                }
            })
            .eq('id', transaction.id)

        if (transactionUpdateError) {
            await this.supabase
                .from('customers')
                .update({
                    balance: currentBalance,
                    updated_at: this.nowIso()
                })
                .eq('id', customer.id)

            return {
                success: false,
                message: 'Failed to update transaction',
                error: transactionUpdateError.message
            }
        }

        return {
            success: true,
            message: 'Payment processed successfully',
            invoice: payload.invoice,
            amount: transaction.amount,
            new_balance: newBalance
        }
    }

    async processProductOrder(transaction: WebhookTransaction): Promise<WebhookProcessResult> {
        const { data: order, error: orderError } = await this.supabase
            .from('orders')
            .select('*, products(*)')
            .eq('id', transaction.reference_id)
            .single()

        if (orderError || !order) {
            return {
                success: false,
                message: 'Order not found',
                error: orderError?.message
            }
        }

        const completedAt = this.nowIso()

        const { error: orderUpdateError } = await this.supabase
            .from('orders')
            .update({
                payment_status: 'completed',
                status: 'completed',
                updated_at: completedAt,
                metadata: {
                    ...(order.metadata || {}),
                    payment_status: 'completed',
                    completed_at: completedAt,
                    webhook_processed: true
                }
            })
            .eq('id', order.id)

        if (orderUpdateError) {
            return {
                success: false,
                message: 'Failed to update order',
                error: orderUpdateError.message
            }
        }

        return {
            success: true,
            message: 'Product order processed successfully',
            order_id: order.id,
            amount: transaction.amount
        }
    }

    getTransactionType(transaction: WebhookTransaction): TransactionType {
        const isProductOrder = transaction.reference_type === 'order' &&
            transaction.metadata?.transaction_type === 'product_purchase'
        const isSubscription = transaction.reference_type === 'top_up' &&
            transaction.metadata?.is_subscription === true

        if (isProductOrder) {
            return 'product_purchase'
        }

        if (isSubscription) {
            return 'subscription_payment'
        }

        return 'balance_topup'
    }

    isPaymentSuccessful(status: string): boolean {
        return SUCCESS_PAYMENT_STATUSES.includes(status as WebhookStatus)
    }

    isAlreadyProcessed(transaction: WebhookTransaction): boolean {
        return transaction.metadata?.payment_status === 'completed'
    }

    private nowIso(): string {
        return new Date().toISOString()
    }
}
