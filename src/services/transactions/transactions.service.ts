import { logger } from '@/lib/logger';
import { createServiceRoleSupabase } from '@/lib/supabase';
import { botsService } from '@/services/bots';
import type {
    RefundRequest,
    RefundResult,
    Transaction,
    TransactionListResult,
    TransactionFilters,
    PaginationParams,
    BalanceTransaction,
    RefundBalanceTransactionInput,
    PaymentStatus,
} from './types';

const REFUNDABLE_TRANSACTION_STATUSES = new Set(['delivered', 'completed']);
const REFUNDABLE_PAYMENT_STATUSES = new Set(['paid', 'confirmed']);

export class TransactionsService {
    private readonly supabase = createServiceRoleSupabase();

    async getTransactionsByBotToken(
        botToken: string,
        pagination: PaginationParams,
        filters: TransactionFilters = {}
    ): Promise<TransactionListResult> {
        const storeIds = await this.getStoreIdsByBotToken(botToken);

        if (storeIds.length === 0) {
            throw new Error('No stores found for this bot');
        }

        const telegramIds = await this.getTelegramUserIdsByStoreIds(storeIds);

        if (telegramIds.length === 0) {
            return {
                data: [],
                total: 0,
                limit: pagination.limit,
                offset: pagination.offset
            };
        }

        const { data: transactions, error: transactionsError } = await this.buildTransactionsQuery(
            telegramIds,
            pagination,
            filters
        );

        if (transactionsError) {
            logger.error('[TransactionService] Error fetching transactions', { error: transactionsError });
            throw new Error('Failed to fetch transactions');
        }

        const { count } = await this.buildTransactionCountQuery(telegramIds, filters);

        return {
            data: ((transactions || []) as BalanceTransaction[]),
            total: count || 0,
            limit: pagination.limit,
            offset: pagination.offset
        };
    }

    async refundTransaction({ transactionId, userId }: RefundRequest): Promise<RefundResult> {
        const transaction = await this.getTransactionWithOwnershipCheck(transactionId, userId);
        this.validateRefundable(transaction);

        const customer = transaction.customers;
        if (!customer || !customer.id) {
            throw new Error('Customer not found for this transaction');
        }

        const refundAmount = Number(transaction.total_amount || 0);
        if (refundAmount <= 0) {
            throw new Error('Invalid refund amount');
        }

        logger.dev('[Refund Transaction] Transaction verified', {
            id: transaction.id,
            status: transaction.status,
            payment_status: transaction.payment_status,
            amount: refundAmount,
            customer_id: customer.id,
            customer_balance: customer.balance
        });

        const currentBalance = Number(customer.balance || 0);
        const newBalance = currentBalance + refundAmount;

        await this.updateCustomerBalance(customer.id, customer.bot_id, newBalance);

        await this.createBalanceTransaction({
            customer,
            transactionId: transaction.id,
            refundAmount,
            currentBalance,
            newBalance,
            userId
        });

        await this.updateOrderStatus({
            transaction,
            transactionId,
            refundAmount,
            currentBalance,
            newBalance,
            userId
        });

        await this.logActivity({
            userId,
            transactionId,
            refundAmount,
            customer,
            currentBalance,
            newBalance
        });

        logger.dev('[Refund Transaction] Successfully refunded', {
            transactionId,
            refundAmount,
            newBalance
        });

        return {
            success: true,
            message: `Refund successful! ${refundAmount.toLocaleString('id-ID')} has been added to customer balance`,
            transaction: {
                id: transactionId,
                payment_status: 'refunded',
                refund_amount: refundAmount
            },
            customer: {
                id: customer.id,
                balance_before: currentBalance,
                balance_after: newBalance
            }
        };
    }

    private async getStoreIdsByBotToken(botToken: string): Promise<string[]> {
        const result = await botsService.validateBotAccess(botToken);

        if (!result.success || !result.data) {
            throw new Error('Bot not found');
        }

        return result.data.storeIds;
    }

    private async getTelegramUserIdsByStoreIds(storeIds: string[]): Promise<string[]> {
        const { data: orderCustomers, error: orderError } = await this.supabase
            .from('orders')
            .select('telegram_user_id')
            .in('store_id', storeIds);

        if (orderError) {
            logger.error('[TransactionService] Error fetching order customers', { error: orderError });
            throw new Error('Failed to fetch customers');
        }

        return [...new Set((orderCustomers || []).map((customer) => customer.telegram_user_id).filter(Boolean))];
    }

    private buildTransactionsQuery(
        telegramIds: string[],
        pagination: PaginationParams,
        filters: TransactionFilters
    ) {
        let query = this.supabase
            .from('customer_balance_transactions')
            .select(`
        id,
        telegram_user_id,
        type,
        amount,
        balance_before,
        balance_after,
        reference_type,
        reference_id,
        status,
        description,
        metadata,
        created_at
      `)
            .in('telegram_user_id', telegramIds)
            .order('created_at', { ascending: false })
            .range(pagination.offset, pagination.offset + pagination.limit - 1);

        if (filters.status) {
            query = query.eq('status', filters.status);
        }

        if (filters.type) {
            query = query.eq('type', filters.type);
        }

        return query;
    }

    private buildTransactionCountQuery(telegramIds: string[], filters: TransactionFilters) {
        let query = this.supabase
            .from('customer_balance_transactions')
            .select('id', { count: 'exact', head: true })
            .in('telegram_user_id', telegramIds);

        if (filters.status) {
            query = query.eq('status', filters.status);
        }

        if (filters.type) {
            query = query.eq('type', filters.type);
        }

        return query;
    }

    private async getTransactionWithOwnershipCheck(transactionId: string, userId: string): Promise<Transaction> {
        const { data: transaction, error: fetchError } = await this.supabase
            .from('orders')
            .select(`
        *,
        stores!inner (user_id, name),
        customers (id, telegram_id, first_name, last_name, balance, bot_id)
      `)
            .eq('id', transactionId)
            .eq('stores.user_id', userId)
            .single();

        if (fetchError || !transaction) {
            logger.error('[Refund Transaction] Transaction not found', { error: fetchError });
            throw new Error('Transaction not found or access denied');
        }

        return transaction as Transaction;
    }

    private validateRefundable(transaction: Transaction): void {
        if (transaction.payment_status === 'refunded') {
            throw new Error('Transaction is already refunded');
        }

        if (
            !REFUNDABLE_TRANSACTION_STATUSES.has(transaction.status) ||
            !REFUNDABLE_PAYMENT_STATUSES.has(transaction.payment_status)
        ) {
            throw new Error('Only completed/delivered transactions with confirmed payment can be refunded');
        }
    }

    private async updateCustomerBalance(customerId: string, botId: string, newBalance: number): Promise<void> {
        const { error: balanceError } = await this.supabase
            .from('customers')
            .update({
                balance: newBalance,
                updated_at: this.nowIso()
            })
            .eq('id', customerId)
            .eq('bot_id', botId);

        if (balanceError) {
            logger.error('[Refund Transaction] Failed to update customer balance', { error: balanceError });
            throw new Error('Failed to process refund - balance update failed');
        }
    }

    private async createBalanceTransaction(params: RefundBalanceTransactionInput): Promise<void> {
        const { customer, transactionId, refundAmount, currentBalance, newBalance, userId } = params;

        const { error: balanceTransactionError } = await this.supabase
            .from('customer_balance_transactions')
            .insert({
                customer_id: customer.id,
                telegram_user_id: customer.telegram_id,
                type: 'refund',
                amount: refundAmount,
                balance_before: currentBalance,
                balance_after: newBalance,
                description: `Refund for order ${transactionId}`,
                reference_type: 'refund',
                reference_id: transactionId,
                order_id: transactionId,
                metadata: {
                    refunded_by: userId,
                    refunded_at: this.nowIso(),
                    original_amount: refundAmount,
                    customer_name: `${customer.first_name} ${customer.last_name || ''}`.trim()
                }
            });

        if (balanceTransactionError) {
            logger.warn('[Refund Transaction] Failed to create balance transaction record', {
                error: balanceTransactionError
            });
        }
    }

    private async updateOrderStatus(params: {
        transaction: Transaction;
        transactionId: string;
        refundAmount: number;
        currentBalance: number;
        newBalance: number;
        userId: string;
    }): Promise<void> {
        const { transaction, transactionId, refundAmount, currentBalance, newBalance, userId } = params;
        const refundTimestamp = this.nowIso();
        const refundSummary = `[${refundTimestamp}] Refunded ${refundAmount.toLocaleString('id-ID')} to customer balance`;

        const { error: updateError } = await this.supabase
            .from('orders')
            .update({
                payment_status: 'refunded' as PaymentStatus,
                updated_at: refundTimestamp,
                notes: transaction.notes ? `${transaction.notes}\n${refundSummary}` : refundSummary,
                metadata: {
                    ...(transaction.metadata || {}),
                    refund: {
                        refunded_at: refundTimestamp,
                        refunded_by: userId,
                        refund_amount: refundAmount,
                        refund_method: 'customer_balance',
                        balance_before: currentBalance,
                        balance_after: newBalance
                    }
                }
            })
            .eq('id', transactionId);

        if (updateError) {
            logger.error('[Refund Transaction] Failed to update order status', { error: updateError });

            const customer = transaction.customers;
            if (customer?.id) {
                await this.supabase
                    .from('customers')
                    .update({ balance: currentBalance, updated_at: this.nowIso() })
                    .eq('id', customer.id);
            }

            throw new Error('Failed to process refund - order update failed');
        }
    }

    private async logActivity(params: {
        userId: string;
        transactionId: string;
        refundAmount: number;
        customer: NonNullable<Transaction['customers']>;
        currentBalance: number;
        newBalance: number;
    }): Promise<void> {
        const { userId, transactionId, refundAmount, customer, currentBalance, newBalance } = params;

        try {
            await this.supabase
                .from('activity_logs')
                .insert({
                    user_id: userId,
                    action: 'transaction_refunded',
                    entity_type: 'order',
                    entity_id: transactionId,
                    metadata: {
                        transaction_id: transactionId,
                        refund_amount: refundAmount,
                        customer_id: customer.id,
                        customer_telegram_id: customer.telegram_id,
                        balance_before: currentBalance,
                        balance_after: newBalance,
                        refunded_at: this.nowIso()
                    }
                });
        } catch (logError) {
            logger.warn('[Refund Transaction] Failed to log activity', { error: logError });
        }
    }

    private nowIso(): string {
        return new Date().toISOString();
    }
}

export const transactionsService = new TransactionsService();
