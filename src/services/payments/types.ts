export type IsoDateTimeString = string;
export type PaymentStatus = string;
export type PaymentInvoice = string;

export interface PaymentStatusData {
  status?: string;
  invoice?: string;
}

export interface PaymentStatusResponse {
  status: PaymentStatus;
  data?: PaymentStatusData;
}

export interface ProcessCompletionParams {
  invoice: PaymentInvoice;
  source?: string;
  webhook_data?: Record<string, unknown>;
  polling_data?: PaymentStatusData;
}

export type ProductType = 'physical' | 'digital';

export type ProductAccountStatus = 'available' | 'used' | 'expired';

export interface PendingTransactionMetadata {
  sekalipay_invoice?: string;
  transaction_type?: string;
  order_id?: string;
  product_name?: string;
  quantity?: number;
  variant_id?: string;
}

export interface OrderWithProduct {
  id: string;
  store_id: string;
  user_id?: string;
  product_id?: string;
  variant_id?: string;
  quantity?: number;
  total_amount: number;
  payment_status: string;
  status: string;
  telegram_user_id?: string;
  user_name?: string;
  notes?: string;
  notification_sent?: boolean;
  metadata: Record<string, unknown>;
  created_at: IsoDateTimeString;
  products?: Product;
}

export interface Product {
  id: string;
  name: string;
  product_type: ProductType;
  stock?: number;
  available_accounts?: number;
}

export interface ProductAccount {
  id: string;
  email: string;
  password: string;
  notes?: string | null;
  status: ProductAccountStatus;
  product_id: string;
  variant_id?: string;
  order_id?: string;
}

export interface AccountDetails {
  email: string;
  password: string;
  notes?: string | null;
}

export interface ProcessResult {
  success: boolean;
  message: string;
  order_id?: string;
  was_processed?: boolean;
  notification_sent?: boolean;
  accounts_assigned?: number;
}

export interface PendingTransaction {
  id: string;
  reference_type: string;
  reference_id: string;
  telegram_user_id?: string;
  amount: number;
  created_at: IsoDateTimeString;
  metadata: PendingTransactionMetadata;
}
