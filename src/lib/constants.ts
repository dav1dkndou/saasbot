type ValueOf<T> = T[keyof T];

export const Status = {
  ACTIVE: 'active',
  INACTIVE: 'inactive',
  PENDING: 'pending',
  COMPLETED: 'completed',
  FAILED: 'failed',
  CANCELLED: 'cancelled',
  EXPIRED: 'expired',
  SUSPENDED: 'suspended'
} as const;

export type StatusType = ValueOf<typeof Status>;

export const PaymentStatus = {
  PENDING: 'pending',
  PROCESSING: 'processing',
  COMPLETED: 'completed',
  PAID: 'paid',
  FAILED: 'failed',
  CANCELLED: 'cancelled',
  EXPIRED: 'expired',
  REFUNDED: 'refunded',
  PARTIAL: 'partial'
} as const;

export type PaymentStatusType = ValueOf<typeof PaymentStatus>;

export const OrderStatus = {
  PENDING: 'pending',
  PROCESSING: 'processing',
  CONFIRMED: 'confirmed',
  COMPLETED: 'completed',
  DELIVERED: 'delivered',
  PARTIAL: 'partial',
  FAILED: 'failed',
  CANCELLED: 'cancelled',
  REFUNDED: 'refunded'
} as const;

export type OrderStatusType = ValueOf<typeof OrderStatus>;

export const SubscriptionStatus = {
  ACTIVE: 'active',
  INACTIVE: 'inactive',
  TRIALING: 'trialing',
  TRIAL: 'trial',
  EXPIRED: 'expired',
  CANCELLED: 'cancelled',
  PAST_DUE: 'past_due',
  SUSPENDED: 'suspended'
} as const;

export type SubscriptionStatusType = ValueOf<typeof SubscriptionStatus>;

export const WithdrawalStatus = {
  PENDING: 'pending',
  APPROVED: 'approved',
  COMPLETED: 'completed',
  REJECTED: 'rejected',
  PROCESSING: 'processing'
} as const;

export type WithdrawalStatusType = ValueOf<typeof WithdrawalStatus>;

export const BotStatus = {
  ACTIVE: 'active',
  INACTIVE: 'inactive',
  STOPPED: 'stopped',
  ERROR: 'error',
  STARTING: 'starting'
} as const;

export type BotStatusType = ValueOf<typeof BotStatus>;

export const StoreStatus = {
  ACTIVE: 'active',
  INACTIVE: 'inactive',
  SUSPENDED: 'suspended'
} as const;

export type StoreStatusType = ValueOf<typeof StoreStatus>;

export const ProductStatus = {
  ACTIVE: 'active',
  INACTIVE: 'inactive',
  OUT_OF_STOCK: 'out_of_stock',
  ARCHIVED: 'archived'
} as const;

export type ProductStatusType = ValueOf<typeof ProductStatus>;

export const AccountStatus = {
  AVAILABLE: 'available',
  USED: 'used',
  SOLD: 'sold',
  RESERVED: 'reserved',
  EXPIRED: 'expired'
} as const;

export type AccountStatusType = ValueOf<typeof AccountStatus>;

export const PlanSlugs = {
  FREE: 'free',
  BASIC: 'basic',
  PRO: 'pro',
  STARTER: 'starter',
  BUSINESS: 'business',
  ENTERPRISE: 'enterprise'
} as const;

export type PlanSlugType = ValueOf<typeof PlanSlugs>;

export const BillingCycle = {
  MONTHLY: 'monthly',
  YEARLY: 'yearly',
  LIFETIME: 'lifetime'
} as const;

export type BillingCycleType = ValueOf<typeof BillingCycle>;

export const PaymentGateway = {
  SEKALIPAY: 'sekalipay',
  SAKURUPIAH: 'sakurupiah',
  TOKOPAY: 'tokopay',
  BALANCE: 'balance'
} as const;

export type PaymentGatewayType = ValueOf<typeof PaymentGateway>;

export const PaymentMethod = {
  QRIS: 'QRIS',
  BCAVA: 'BCAVA',
  BNIVA: 'BNIVA',
  BRIVA: 'BRIVA',
  MANDIRIVA: 'MANDIRIVA',
  PERMATA: 'PERMATA',
  CIMBVA: 'CIMBVA',
  GOPAY: 'GOPAY',
  DANA: 'DANA',
  OVO: 'OVO',
  LINKAJA: 'LINKAJA',
  SHOPEEPAY: 'SHOPEEPAY',
  BALANCE: 'BALANCE'
} as const;

export type PaymentMethodType = ValueOf<typeof PaymentMethod>;

export const UserRole = {
  USER: 'user',
  ADMIN: 'admin',
  SUPER_ADMIN: 'super_admin'
} as const;

export type UserRoleType = ValueOf<typeof UserRole>;

export const ProductType = {
  PHYSICAL: 'physical',
  DIGITAL: 'digital',
  SERVICE: 'service'
} as const;

export type ProductTypeType = ValueOf<typeof ProductType>;

export const NotificationType = {
  INFO: 'info',
  SUCCESS: 'success',
  WARNING: 'warning',
  ERROR: 'error',
  ORDER: 'order',
  PAYMENT: 'payment',
  SYSTEM: 'system'
} as const;

export type NotificationTypeType = ValueOf<typeof NotificationType>;

const PAYMENT_COMPLETED_STATUSES: readonly string[] = [
  PaymentStatus.COMPLETED,
  PaymentStatus.PAID,
  'success',
  'berhasil',
  'processed'
];

const ORDER_DELIVERABLE_STATUSES: readonly string[] = [
  OrderStatus.CONFIRMED,
  OrderStatus.COMPLETED,
  OrderStatus.DELIVERED,
  OrderStatus.PARTIAL
];

const SUBSCRIPTION_ACTIVE_STATUSES: readonly string[] = [
  SubscriptionStatus.ACTIVE,
  SubscriptionStatus.TRIALING,
  SubscriptionStatus.TRIAL
];

const STATUS_COLOR_GROUPS = {
  green: ['active', 'completed', 'paid', 'delivered', 'approved', 'success', 'confirmed'],
  yellow: ['pending', 'processing', 'trialing', 'trial'],
  red: ['failed', 'error', 'rejected', 'suspended'],
  gray: ['inactive', 'cancelled', 'expired'],
  orange: ['partial', 'refunded']
} satisfies Record<'green' | 'yellow' | 'red' | 'gray' | 'orange', readonly string[]>;

export function isPaymentCompleted(status: string): boolean {
  return PAYMENT_COMPLETED_STATUSES.includes(status.toLowerCase());
}

export function isOrderDeliverable(status: string): boolean {
  return ORDER_DELIVERABLE_STATUSES.includes(status);
}

export function isSubscriptionActive(status: string): boolean {
  return SUBSCRIPTION_ACTIVE_STATUSES.includes(status);
}

export function isBotRunning(status: string): boolean {
  return status === BotStatus.ACTIVE;
}

export function getStatusColor(status: string): string {
  const statusLower = status.toLowerCase();

  if (STATUS_COLOR_GROUPS.green.includes(statusLower)) {
    return 'green';
  }
  if (STATUS_COLOR_GROUPS.yellow.includes(statusLower)) {
    return 'yellow';
  }
  if (STATUS_COLOR_GROUPS.red.includes(statusLower)) {
    return 'red';
  }
  if (STATUS_COLOR_GROUPS.gray.includes(statusLower)) {
    return 'gray';
  }
  if (STATUS_COLOR_GROUPS.orange.includes(statusLower)) {
    return 'orange';
  }

  return 'gray';
}
