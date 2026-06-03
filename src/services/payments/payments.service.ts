import { SupabaseClient } from '@supabase/supabase-js';
import type {
  OrderWithProduct,
  Product,
  AccountDetails,
  PendingTransaction
} from './types';

const TABLE_ORDERS = 'orders';
const TABLE_PRODUCTS = 'products';
const TABLE_PRODUCT_ACCOUNTS = 'product_accounts';
const TABLE_CUSTOMER_BALANCE_TRANSACTIONS = 'customer_balance_transactions';
const TABLE_PRODUCT_VARIANTS = 'product_variants';

const STATUS_COMPLETED = 'completed';
const STATUS_PAID = 'paid';
const STATUS_CONFIRMED = 'confirmed';
const STATUS_DELIVERED = 'delivered';
const STATUS_AVAILABLE = 'available';
const STATUS_USED = 'used';

const REF_TYPE_ORDER = 'order';
const TX_TYPE_PRODUCT_PURCHASE = 'product_purchase';

const HOURS_TO_MS = 60 * 60 * 1000;

type OrderMetadata = {
  product_id?: string;
};

export class PaymentsService {
  constructor(private supabase: SupabaseClient) { }

  private nowIso(): string {
    return new Date().toISOString();
  }

  private getSinceIso(hoursAgo: number): string {
    return new Date(Date.now() - hoursAgo * HOURS_TO_MS).toISOString();
  }

  private mapAccountDetails(accounts: Array<{ email: string; password: string; notes?: string | null }>): AccountDetails[] {
    return accounts.map(acc => ({
      email: acc.email,
      password: acc.password,
      notes: acc.notes || null
    }));
  }

  async findOrderByInvoice(invoice: string): Promise<OrderWithProduct | null> {
    const { data: orders, error } = await this.supabase
      .from(TABLE_ORDERS)
      .select('*')
      .eq('metadata->>sekalipay_invoice', invoice);

    if (error || !orders || orders.length === 0) {
      return null;
    }

    return orders[0];
  }

  async findOrderWithProduct(orderId: string): Promise<OrderWithProduct | null> {
    const { data: order, error: orderError } = await this.supabase
      .from(TABLE_ORDERS)
      .select('*')
      .eq('id', orderId)
      .single();

    if (orderError || !order) {
      return null;
    }

    const orderMetadata = order.metadata as OrderMetadata | undefined;
    const productId = order.product_id || orderMetadata?.product_id;
    if (!productId) {
      return order;
    }

    const { data: product } = await this.supabase
      .from(TABLE_PRODUCTS)
      .select('*')
      .eq('id', productId)
      .single();

    return {
      ...order,
      products: product || undefined
    };
  }

  isOrderProcessed(order: OrderWithProduct): boolean {
    return order.payment_status === STATUS_COMPLETED ||
      order.payment_status === STATUS_PAID ||
      order.status === STATUS_CONFIRMED ||
      order.status === STATUS_DELIVERED;
  }

  async updateOrderToPaid(orderId: string): Promise<boolean> {
    const { error } = await this.supabase
      .from(TABLE_ORDERS)
      .update({
        payment_status: STATUS_PAID,
        status: STATUS_DELIVERED,
        updated_at: this.nowIso()
      })
      .eq('id', orderId);

    return !error;
  }

  async updateOrderMetadata(
    orderId: string,
    metadata: Record<string, unknown>
  ): Promise<boolean> {
    const { data: order } = await this.supabase
      .from(TABLE_ORDERS)
      .select('metadata')
      .eq('id', orderId)
      .single();

    const { error } = await this.supabase
      .from(TABLE_ORDERS)
      .update({
        metadata: {
          ...order?.metadata,
          ...metadata
        }
      })
      .eq('id', orderId);

    return !error;
  }

  async getAvailableAccounts(
    productId: string,
    quantity: number,
    variantId?: string
  ): Promise<AccountDetails[]> {
    let query = this.supabase
      .from(TABLE_PRODUCT_ACCOUNTS)
      .select('id, email, password, notes')
      .eq('product_id', productId)
      .eq('status', STATUS_AVAILABLE)
      .or(`expired_date.is.null,expired_date.gt.${this.nowIso()}`);

    if (variantId) {
      query = query.eq('variant_id', variantId);
    }

    const { data: accounts, error } = await query.limit(quantity);

    if (error || !accounts) {
      return [];
    }

    return this.mapAccountDetails(accounts);
  }

  async getAssignedAccounts(orderId: string): Promise<AccountDetails[]> {
    const { data: accounts, error } = await this.supabase
      .from(TABLE_PRODUCT_ACCOUNTS)
      .select('email, password, notes')
      .eq('order_id', orderId)
      .eq('status', STATUS_USED);

    if (error || !accounts) {
      return [];
    }

    return this.mapAccountDetails(accounts);
  }

  async getPendingTransactions(hoursAgo = 24): Promise<PendingTransaction[]> {
    const since = this.getSinceIso(hoursAgo);

    const { data, error } = await this.supabase
      .from(TABLE_CUSTOMER_BALANCE_TRANSACTIONS)
      .select('*')
      .eq('reference_type', REF_TYPE_ORDER)
      .eq('metadata->>transaction_type', TX_TYPE_PRODUCT_PURCHASE)
      .gte('created_at', since);

    if (error || !data) {
      return [];
    }

    return data;
  }

  async findTransactionByInvoice(invoice: string): Promise<PendingTransaction | null> {
    const { data, error } = await this.supabase
      .from(TABLE_CUSTOMER_BALANCE_TRANSACTIONS)
      .select('*')
      .eq('reference_id', invoice);

    if (error || !data || data.length === 0) {
      return null;
    }

    return data[0];
  }

  async decrementProductStock(
    product: Product,
    quantity: number,
    _variantId?: string
  ): Promise<boolean> {
    if (product.product_type === 'digital') {
      const { error } = await this.supabase
        .from(TABLE_PRODUCTS)
        .update({
          available_accounts: Math.max(0, (product.available_accounts || 0) - quantity),
          updated_at: this.nowIso()
        })
        .eq('id', product.id);

      return !error;
    } else {
      const { error } = await this.supabase
        .from(TABLE_PRODUCTS)
        .update({
          stock: Math.max(0, (product.stock || 0) - quantity),
          updated_at: this.nowIso()
        })
        .eq('id', product.id);

      return !error;
    }
  }

  async decrementVariantStock(
    variantId: string,
    productId: string,
    quantity: number
  ): Promise<boolean> {
    const { data: variant, error: fetchError } = await this.supabase
      .from(TABLE_PRODUCT_VARIANTS)
      .select('id, stock_quantity')
      .eq('id', variantId)
      .eq('product_id', productId)
      .single();

    if (fetchError || !variant) {
      return false;
    }

    const newQuantity = Math.max(0, (variant.stock_quantity || 0) - quantity);
    const { error } = await this.supabase
      .from(TABLE_PRODUCT_VARIANTS)
      .update({
        stock_quantity: newQuantity,
        updated_at: this.nowIso()
      })
      .eq('id', variantId);

    return !error;
  }
}
