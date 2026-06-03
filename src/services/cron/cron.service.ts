import { createServiceRoleSupabase } from '@/lib/supabase';
import { getSakurupiahStatus } from '@/lib/sakurupiah-proxy';
import { isPaymentCompleted } from '@/lib/constants';
import { getInternalApiUrl } from '@/lib/url-utils';
import { ExpiredOrdersResult, PendingPaymentsResult, CronJobResult } from './types';

const STATUS_PENDING = 'pending';
const STATUS_CANCELLED = 'cancelled';
const STATUS_FAILED = 'processing_failed';
const STATUS_EXPIRED = 'expired';
const STATUS_ACTIVE = 'active';
const STATUS_AVAILABLE = 'available';
const STATUS_RESERVED = 'reserved';
const STATUS_ERROR = 'error';
const HOURS_24_MS = 24 * 60 * 60 * 1000;
const HOURS_3_MS = 3 * 60 * 60 * 1000;

type TopupRow = {
  id: string;
  metadata: Record<string, unknown> | null;
};

type OrderRow = {
  id: string;
  created_at: string;
  metadata: Record<string, unknown> | null;
};

export class CronService {
  private supabase = createServiceRoleSupabase();

  private nowIso(): string {
    return new Date().toISOString();
  }

  private buildAutoCancelledMetadata(metadata: Record<string, unknown> | null, reason: string): Record<string, unknown> {
    return {
      ...(metadata || {}),
      cancelled_at: this.nowIso(),
      cancellation_reason: reason,
      auto_cancelled: true,
    };
  }

  private async releaseReservedStockForOrder(orderId: string): Promise<void> {
    await this.supabase
      .from('product_accounts')
      .update({ status: STATUS_AVAILABLE, order_id: null, notes: null })
      .eq('order_id', orderId)
      .eq('status', STATUS_RESERVED);
  }

  private async releaseReservedStockForAccountIds(accountIds: string[]): Promise<void> {
    await this.supabase
      .from('product_accounts')
      .update({ status: STATUS_AVAILABLE, order_id: null, notes: null })
      .in('id', accountIds)
      .eq('status', STATUS_RESERVED);
  }

  async cancelExpiredOrders(): Promise<ExpiredOrdersResult> {
    const expiryTime = new Date(Date.now() - HOURS_24_MS).toISOString();

    const { data: expiredOrders, error: fetchError } = await this.supabase
      .from('orders')
      .select('*')
      .eq('payment_status', STATUS_PENDING)
      .lt('created_at', expiryTime);

    if (fetchError) {
      throw new Error(`Database error: ${fetchError.message}`);
    }

    const ordersResult: CronJobResult = {
      total_checked: expiredOrders?.length || 0,
      processed: 0,
      errors: 0,
      details: []
    };

    for (const order of expiredOrders || []) {
      try {
        const cancellationReason = 'Payment expired (24h timeout)';
        const { error: updateError } = await this.supabase
          .from('orders')
          .update({
            payment_status: STATUS_CANCELLED,
            status: STATUS_CANCELLED,
            updated_at: this.nowIso(),
            metadata: this.buildAutoCancelledMetadata(order.metadata as Record<string, unknown> | null, cancellationReason),
          })
          .eq('id', order.id);

        if (updateError) {
          ordersResult.errors++;
          ordersResult.details.push({
            id: order.id,
            status: STATUS_ERROR,
            error: updateError.message
          });
        } else {
          try {
            await this.releaseReservedStockForOrder(order.id);
          } catch (releaseErr) {
            console.warn(`[CronService] Failed to release stock for expired order ${order.id}:`, releaseErr);
          }

          ordersResult.processed++;
          ordersResult.details.push({
            id: order.id,
            status: 'success',
            message: 'Order cancelled'
          });
        }

        await this.delay(50);
      } catch (err) {
        ordersResult.errors++;
        ordersResult.details.push({
          id: order.id,
          status: STATUS_ERROR,
          error: err instanceof Error ? err.message : 'Unknown error'
        });
      }
    }

    const topupsResult = await this.cancelExpiredTopups(expiryTime);

    return {
      orders: ordersResult,
      topups: topupsResult,
      checked_at: this.nowIso()
    };
  }

  private async cancelExpiredTopups(expiryTime: string): Promise<CronJobResult> {
    const { data: expiredTopups } = await this.supabase
      .from('customer_balance_transactions')
      .select('*')
      .eq('type', 'topup')
      .eq('metadata->>payment_status', STATUS_PENDING)
      .lt('created_at', expiryTime);

    const result: CronJobResult = {
      total_checked: expiredTopups?.length || 0,
      processed: 0,
      errors: 0,
      details: []
    };

    for (const topup of (expiredTopups || []) as TopupRow[]) {
      try {
        const cancellationReason = 'Payment expired (24h timeout)';
        const { error: cancelError } = await this.supabase
          .from('customer_balance_transactions')
          .update({
            metadata: {
              ...(topup.metadata || {}),
              payment_status: STATUS_CANCELLED,
              cancelled_at: this.nowIso(),
              cancellation_reason: cancellationReason,
              auto_cancelled: true
            }
          })
          .eq('id', topup.id);

        if (cancelError) {
          result.errors++;
          result.details.push({
            id: topup.id,
            status: STATUS_ERROR,
            error: cancelError.message
          });
        } else {
          result.processed++;
          result.details.push({
            id: topup.id,
            status: 'success',
            message: 'Top-up cancelled'
          });
        }
      } catch (err) {
        result.errors++;
        result.details.push({
          id: topup.id,
          status: STATUS_ERROR,
          error: err instanceof Error ? err.message : 'Unknown error'
        });
      }
    }

    return result;
  }

  async checkPendingPayments(invoiceFilter?: string): Promise<PendingPaymentsResult> {
    if (invoiceFilter) {
      return this.checkSingleInvoice(invoiceFilter);
    }

    const threeHoursAgo = new Date(Date.now() - HOURS_3_MS).toISOString();

    const { data: pendingOrders, error: ordersError } = await this.supabase
      .from('orders')
      .select('*')
      .eq('payment_status', STATUS_PENDING)
      .gte('created_at', threeHoursAgo)
      .or('metadata->>gateway.eq.sekalipay,metadata->>gateway.eq.sakurupiah,payment_method.ilike.%qris%')
      .order('created_at', { ascending: false });

    if (ordersError) {
      throw new Error(`Database error: ${ordersError.message}`);
    }

    const result: PendingPaymentsResult = {
      total_checked: 0,
      completed_found: 0,
      processed_successfully: 0,
      errors: 0,
      details: [],
      checked_at: this.nowIso()
    };

    if (!pendingOrders || pendingOrders.length === 0) {
      return result;
    }

    for (const order of pendingOrders) {
      result.total_checked++;

      const sakurupiahInvoice = order.metadata?.sakurupiah_invoice;
      if (!sakurupiahInvoice) {
        result.details.push({
          order_id: order.id,
          status: 'skipped',
          reason: 'No Sakurupiah invoice'
        });
        continue;
      }

      try {
        const statusResult = await getSakurupiahStatus(sakurupiahInvoice);

        if (!statusResult.success) {
          result.errors++;
          result.details.push({
            order_id: order.id,
            invoice: sakurupiahInvoice,
            status: STATUS_ERROR,
            error: statusResult.error
          });
          continue;
        }

        const paymentStatus = statusResult.data?.data?.status || statusResult.data?.status;
        const isCompleted = isPaymentCompleted(paymentStatus);

        if (isCompleted) {
          result.completed_found++;
          const processResult = await this.triggerPaymentProcessing(sakurupiahInvoice);

          if (processResult.success) {
            result.processed_successfully++;
            result.details.push({
              order_id: order.id,
              invoice: sakurupiahInvoice,
              status: 'processed',
              message: processResult.message
            });
          } else {
            result.errors++;
            result.details.push({
              order_id: order.id,
              invoice: sakurupiahInvoice,
              status: STATUS_FAILED,
              error: processResult.error
            });
          }
        } else {
          result.details.push({
            order_id: order.id,
            invoice: sakurupiahInvoice,
            status: 'still_pending',
            payment_status: paymentStatus
          });
        }

        await this.delay(50);
      } catch (err) {
        result.errors++;
        result.details.push({
          order_id: order.id,
          invoice: sakurupiahInvoice,
          status: STATUS_ERROR,
          error: err instanceof Error ? err.message : 'Unknown error'
        });
      }
    }

    return result;
  }

  private async checkSingleInvoice(invoice: string): Promise<PendingPaymentsResult> {
    const result: PendingPaymentsResult = {
      total_checked: 1,
      completed_found: 0,
      processed_successfully: 0,
      errors: 0,
      details: [],
      checked_at: this.nowIso()
    };

    const { data: order } = await this.supabase.from('orders').select('*').eq('metadata->>sakurupiah_invoice', invoice).order('created_at', { ascending: false }).limit(1).maybeSingle();

    const statusResult = await getSakurupiahStatus(invoice);

    if (!statusResult.success) {
      result.errors++;
      result.details.push({
        order_id: order?.id || 'unknown',
        invoice,
        status: STATUS_ERROR,
        error: statusResult.error
      });
      return result;
    }

    const paymentStatus = statusResult.data?.data?.status || statusResult.data?.status;
    const isCompleted = isPaymentCompleted(paymentStatus);

    if (isCompleted) {
      result.completed_found++;
      const processResult = await this.triggerPaymentProcessing(invoice);

      if (processResult.success) {
        result.processed_successfully++;
        result.details.push({
          order_id: order?.id || 'unknown',
          invoice,
          status: 'processed',
          message: processResult.message
        });
      } else {
        result.errors++;
        result.details.push({
          order_id: order?.id || 'unknown',
          invoice,
          status: STATUS_FAILED,
          error: processResult.error
        });
      }
    } else {
      result.details.push({
        order_id: order?.id || 'unknown',
        invoice,
        status: 'still_pending',
        payment_status: paymentStatus
      });
    }

    return result;
  }

  private async triggerPaymentProcessing(invoice: string): Promise<{ success: boolean; message?: string; error?: string }> {
    try {
      const response = await fetch(getInternalApiUrl('/api/payments/process-completion'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'CronService/1.0'
        },
        body: JSON.stringify({
          invoice,
          source: 'cron_service'
        })
      });

      const data = await response.json().catch(() => ({}));

      if (response.ok && data?.success) {
        return { success: true, message: data?.message };
      }
      return { success: false, error: data?.error || data?.message || 'Unknown error' };
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : 'Unknown error' };
    }
  }

  async markExpiredAccounts() {
    const now = this.nowIso();

    const { data: expiredAccounts, error } = await this.supabase
      .from('product_accounts')
      .select('id, product_id, expired_date')
      .eq('status', STATUS_AVAILABLE)
      .lt('expired_date', now);

    if (error) {
      throw new Error(`Database error: ${error.message}`);
    }

    const result = {
      total_checked: expiredAccounts?.length || 0,
      expired_count: 0,
      updated_count: 0,
      errors: 0,
      details: [] as Record<string, unknown>[]
    };

    for (const account of expiredAccounts || []) {
      try {
        const { error: updateError } = await this.supabase
          .from('product_accounts')
          .update({
            status: STATUS_EXPIRED
          })
          .eq('id', account.id);

        if (updateError) {
          result.errors++;
          result.details.push({
            account_id: account.id,
            product_id: account.product_id,
            status: STATUS_ERROR,
            error: updateError.message
          });
        } else {
          result.expired_count++;
          result.updated_count++;
          result.details.push({
            account_id: account.id,
            product_id: account.product_id,
            status: STATUS_EXPIRED,
            expired_date: account.expired_date
          });
        }
      } catch (_err) {
        result.errors++;
      }
    }

    return result;
  }

  async expireSubscriptions() {
    const now = this.nowIso();

    const { data: expiredSubs, error } = await this.supabase
      .from('user_subscriptions')
      .select('id, user_id, plan_id, ends_at')
      .eq('status', STATUS_ACTIVE)
      .lt('ends_at', now);

    if (error) {
      throw new Error(`Database error: ${error.message}`);
    }

    const result = {
      total_checked: expiredSubs?.length || 0,
      expired_count: 0,
      errors: 0,
      details: [] as Record<string, unknown>[]
    };

    for (const sub of expiredSubs || []) {
      try {
        const { error: updateError } = await this.supabase
          .from('user_subscriptions')
          .update({
            status: STATUS_EXPIRED,
            updated_at: now
          })
          .eq('id', sub.id);

        if (updateError) {
          result.errors++;
        } else {
          result.expired_count++;
          result.details.push({
            subscription_id: sub.id,
            user_id: sub.user_id,
            plan_id: sub.plan_id,
            ends_at: sub.ends_at
          });
        }
      } catch (_err) {
        result.errors++;
      }
    }

    return result;
  }

  async autoCancelOldOrders(hoursOld: number = 48) {
    const expiryTime = new Date(Date.now() - hoursOld * 60 * 60 * 1000).toISOString();

    const { data: oldOrders, error } = await this.supabase
      .from('orders')
      .select('id, created_at, metadata')
      .eq('payment_status', STATUS_PENDING)
      .eq('status', STATUS_PENDING)
      .lt('created_at', expiryTime);

    if (error) {
      throw new Error(`Database error: ${error.message}`);
    }

    const result = {
      total_checked: oldOrders?.length || 0,
      cancelled: 0,
      errors: 0,
      details: [] as Record<string, unknown>[]
    };

    for (const order of (oldOrders || []) as OrderRow[]) {
      try {
        const cancellationReason = `Auto-cancelled after ${hoursOld} hours`;
        const { error: updateError } = await this.supabase
          .from('orders')
          .update({
            payment_status: STATUS_CANCELLED,
            status: STATUS_CANCELLED,
            updated_at: this.nowIso(),
            metadata: this.buildAutoCancelledMetadata(order.metadata, cancellationReason)
          })
          .eq('id', order.id);

        if (updateError) {
          result.errors++;
        } else {
          const reservedAccountIds = (order.metadata as Record<string, unknown> | null)?.reserved_account_ids;
          if (reservedAccountIds && Array.isArray(reservedAccountIds) && reservedAccountIds.length > 0) {
            try {
              await this.releaseReservedStockForAccountIds(reservedAccountIds as string[]);
            } catch (releaseErr) {
              console.warn(`[CronService] Failed to release stock for order ${order.id}:`, releaseErr);
            }
          } else {
            try {
              await this.releaseReservedStockForOrder(order.id);
            } catch (fallbackErr) {
              console.warn(`[CronService] Fallback release error for order ${order.id}:`, fallbackErr);
            }
          }

          result.cancelled++;
          result.details.push({
            order_id: order.id,
            created_at: order.created_at
          });
        }
      } catch (_err) {
        result.errors++;
      }
    }

    return result;
  }

  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

export const cronService = new CronService();
