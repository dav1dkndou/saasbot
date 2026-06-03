import { createServiceRoleSupabase } from '@/lib/supabase';
import { createSekalipayPayment } from '@/lib/sekalipay-proxy';
import { ValidationError } from '@/features/common';

const MIN_TOPUP_AMOUNT = 100;
const DEFAULT_PAYMENT_CODE = 'QRIS';

export interface CreateTopupInput {
  telegram_user_id: string;
  amount: number;
  bot_id: string;
}

export interface TopupInvoiceResult {
  success: boolean;
  invoice: string;
  ref_id: string;
  amount: number;
  fee: number;
  total: number;
  payment_code: string;
  payment_link: string;
  qr_link: string;
  expired_at: string;
  status: string;
  gateway: 'sekalipay' | 'sakurupiah';
}

interface Customer {
  id: string;
  telegram_id: number;
  bot_id: string;
  first_name: string | null;
  email: string | null;
  phone: string | null;
}

interface SekalipayPaymentData {
  invoice: string;
  amount: number;
  fee: number;
  total: number;
  payment_code: string;
  payment_link: string;
  qr_link: string | null;
  expired_at: string;
  status: string;
}

export class TopupService {
  private readonly supabase = createServiceRoleSupabase();

  async createSekalipayInvoice(input: CreateTopupInput): Promise<TopupInvoiceResult> {
    const { telegram_user_id, amount, bot_id } = input;

    if (amount < MIN_TOPUP_AMOUNT) {
      throw new ValidationError('Minimum amount is Rp 100');
    }

    const telegramIdInt = this.parseTelegramUserId(telegram_user_id);
    const customer = await this.getOrCreateCustomer(telegramIdInt, bot_id);
    const ref_id = this.buildReferenceId(telegram_user_id);
    const payment_code = await this.selectPaymentMethod(amount);

    const sekalipayResponse = await createSekalipayPayment({
      merchant_ref_id: ref_id,
      amount,
      payment_code,
      customer_name: customer.first_name || `User ${telegramIdInt}`,
      customer_email: customer.email || `customer${telegramIdInt}@example.com`,
      customer_phone: customer.phone || this.buildFallbackPhone(telegramIdInt),
      metadata: {
        telegram_user_id,
        bot_id,
        customer_id: customer.id,
        transaction_type: 'topup'
      }
    });

    if (!sekalipayResponse.status) {
      throw new Error(sekalipayResponse.message || 'Payment gateway error');
    }

    const paymentData = sekalipayResponse.data as SekalipayPaymentData;

    void this.storeTransactionRecord(customer.id, telegram_user_id, amount, paymentData, ref_id);

    return this.toInvoiceResult(paymentData, ref_id);
  }

  private parseTelegramUserId(telegramUserId: string): number {
    const telegramIdInt = Number.parseInt(telegramUserId, 10);
    if (Number.isNaN(telegramIdInt)) {
      throw new ValidationError('Invalid telegram_user_id format');
    }

    return telegramIdInt;
  }

  private buildReferenceId(telegramUserId: string): string {
    return `TOPUP-${telegramUserId}-${Date.now()}`;
  }

  private buildFallbackPhone(telegramId: number): string {
    return `08${telegramId.toString().slice(-10).padStart(10, '0')}`;
  }

  private async selectPaymentMethod(amount: number): Promise<string> {
    try {
      const { getOptimalSekalipayMethod } = await import('@/lib/payment-fee-optimizer');
      return await getOptimalSekalipayMethod(amount);
    } catch (error) {
      console.warn('[TopupService] Failed to optimize payment method:', error);
      return DEFAULT_PAYMENT_CODE;
    }
  }

  private toInvoiceResult(paymentData: SekalipayPaymentData, refId: string): TopupInvoiceResult {
    return {
      success: true,
      invoice: paymentData.invoice,
      ref_id: refId,
      amount: paymentData.amount,
      fee: paymentData.fee,
      total: paymentData.total,
      payment_code: paymentData.payment_code,
      payment_link: paymentData.payment_link,
      qr_link: paymentData.qr_link || '',
      expired_at: paymentData.expired_at,
      status: paymentData.status,
      gateway: 'sekalipay' as const
    };
  }

  private async getOrCreateCustomer(telegramIdInt: number, botId: string): Promise<Customer> {
    const { data: customer, error: customerError } = await this.supabase
      .from('customers')
      .select('id, telegram_id, bot_id, first_name, email, phone')
      .eq('telegram_id', telegramIdInt)
      .eq('bot_id', botId)
      .single();

    if (!customerError && customer) {
      return customer;
    }

    const { data: newCustomer, error: createError } = await this.supabase
      .from('customers')
      .insert({
        bot_id: botId,
        telegram_id: telegramIdInt,
        first_name: `User ${telegramIdInt}`,
        language_code: 'id',
        balance: 0.0,
        status: 'active',
        notes: 'Auto-created for Sekalipay top-up',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      })
      .select('id, telegram_id, bot_id, first_name, email, phone')
      .single();

    if (createError || !newCustomer) {
      throw new Error('Failed to create customer');
    }

    return newCustomer;
  }

  private async storeTransactionRecord(
    customerId: string,
    telegramUserId: string,
    amount: number,
    paymentData: {
      invoice: string;
      payment_code: string;
      payment_link: string;
      qr_link: string | null;
      fee: number;
      total: number;
      expired_at: string;
    },
    refId: string
  ): Promise<void> {
    try {
      await this.supabase
        .from('customer_balance_transactions')
        .insert({
        customer_id: customerId,
        telegram_user_id: telegramUserId,
        type: 'credit',
        amount,
        balance_before: 0,
        balance_after: 0,
        description: `Top-up saldo via Sekalipay - ${paymentData.payment_code}`,
        reference_type: 'top_up',
        reference_id: null,
        metadata: {
          sekalipay_invoice: paymentData.invoice,
          sekalipay_ref_id: refId,
          payment_code: paymentData.payment_code,
          payment_link: paymentData.payment_link,
          qr_link: paymentData.qr_link,
          fee: paymentData.fee,
          total: paymentData.total,
          expired_at: paymentData.expired_at,
          payment_status: 'pending',
          gateway: 'sekalipay',
          transaction_type: 'topup'
        }
      });
    } catch (error) {
      console.error('[TopupService] Transaction record error:', error);
    }
  }
}

export const topupServerService = new TopupService();
export const topupService = new TopupService();
