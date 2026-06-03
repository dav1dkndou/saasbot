import { createTelegramBot } from './telegram';
import { createServiceRoleSupabase } from './supabase';
import { logger } from './logger';

type StoreBotRecord = {
  id: string;
  telegram_token: string | null;
};

type StoreRecord = {
  id: string;
  name: string;
  bot_id: string | null;
  bots: StoreBotRecord[] | StoreBotRecord | null;
};

type ProductRecord = {
  store_id: string | null;
  stores: StoreRecord | null;
};

type OrderItemRecord = {
  product_id: string;
  products: ProductRecord | null;
};

type OrderDetailsRecord = {
  id: string;
  order_items: OrderItemRecord[] | null;
};

type ActivationCodeRecord = {
  admin_telegram_id: string | number | null;
  admin_name: string | null;
  status: string;
};

type OwnerNotificationContext = {
  botToken: string;
  botId: string;
  storeId: string;
  storeName: string;
  adminTelegramId: string;
};

const ORDER_SELECT_QUERY = `
  id,
  order_items (
    product_id,
    products (
      store_id,
      stores (
        id,
        name,
        bot_id,
        bots (
          id,
          telegram_token
        )
      )
    )
  )
`;

const ORDER_STATUS_LABELS: Record<string, string> = {
  pending: 'Menunggu Pembayaran',
  processing: 'Diproses',
  completed: 'Selesai',
  delivered: 'Terkirim',
  cancelled: 'Dibatalkan',
  failed: 'Gagal'
};

const PAYMENT_METHOD_LABELS: Record<string, string> = {
  qris: 'QRIS',
  qris_sakurupiah: 'QRIS (SakuRupiah)',
  balance: 'Saldo',
  manual_transfer: 'Transfer Manual',
  bank_transfer: 'Transfer Bank'
};

function getFirstBot(store: StoreRecord): StoreBotRecord | null {
  if (!store.bots) {
    return null;
  }

  return Array.isArray(store.bots) ? store.bots[0] ?? null : store.bots;
}

async function getOrderDetails(orderId: string): Promise<OrderDetailsRecord | null> {
  const supabase = createServiceRoleSupabase();

  const { data: order, error: orderError } = await supabase
    .from('orders')
    .select(ORDER_SELECT_QUERY)
    .eq('id', orderId)
    .single<OrderDetailsRecord>();

  if (orderError) {
    logger.error('[NotifyOwner] Order query error:', orderError);
    return null;
  }

  return order;
}

async function getLatestActivationCode(botId: string): Promise<ActivationCodeRecord | null> {
  const supabase = createServiceRoleSupabase();

  const { data: activationCodes, error: codesError } = await supabase
    .from('admin_activation_codes')
    .select('admin_telegram_id, admin_name, status')
    .eq('bot_id', botId)
    .eq('status', 'used')
    .order('used_at', { ascending: false })
    .limit(1);

  logger.dev('[NotifyOwner] Activation codes query result:', { activationCodes, codesError });

  if (codesError) {
    logger.error('[NotifyOwner] Activation codes query error:', codesError);
    return null;
  }

  return (activationCodes?.[0] as ActivationCodeRecord | undefined) ?? null;
}

async function buildOwnerNotificationContext(orderId: string): Promise<OwnerNotificationContext | null> {
  logger.dev('[NotifyOwner] Querying order details...');
  const order = await getOrderDetails(orderId);
  logger.dev('[NotifyOwner] Order query result:', { order });

  if (!order || !order.order_items || order.order_items.length === 0) {
    logger.dev('[NotifyOwner] Order or order items not found');
    return null;
  }

  const firstOrderItem = order.order_items[0];
  const store = firstOrderItem?.products?.stores;
  if (!store) {
    logger.dev('[NotifyOwner] Store not found from order items');
    return null;
  }

  const bot = getFirstBot(store);
  if (!bot?.telegram_token) {
    logger.dev('[NotifyOwner] Bot not found or no telegram token');
    return null;
  }

  logger.dev('[NotifyOwner] Bot found, getting admin activation codes...');
  const activationCode = await getLatestActivationCode(bot.id);
  if (!activationCode?.admin_telegram_id) {
    logger.dev('[NotifyOwner] No active admin found for this bot');
    return null;
  }

  return {
    botToken: bot.telegram_token,
    botId: bot.id,
    storeId: store.id,
    storeName: store.name,
    adminTelegramId: String(activationCode.admin_telegram_id)
  };
}

interface OrderNotificationData {
  order_id: string;
  customer_telegram_id: string;
  customer_name?: string;
  customer_username?: string;
  product_name: string;
  variant_name?: string | null;
  quantity: number;
  payment_method: string;
  total_amount: number;
  order_status: string;
  created_at: string;
}

export async function notifyOwnerNewOrder(data: OrderNotificationData) {
  try {
    logger.dev('[NotifyOwner] Starting owner notification for order:', data.order_id);
    const context = await buildOwnerNotificationContext(data.order_id);
    if (!context) {
      return;
    }

    const message = formatOrderNotification(data);

    const botManager = createTelegramBot({ token: context.botToken });
    await botManager.sendMessage(context.adminTelegramId, message);

    logger.dev(`[NotifyOwner] Notification sent to admin ${context.adminTelegramId} for order ${data.order_id}`);
  } catch (error) {
    logger.error('[NotifyOwner] Error sending notification:', error);
  }
}

export function formatOrderNotification(data: OrderNotificationData): string {
  const { order_id, customer_telegram_id, customer_name, customer_username, product_name, variant_name, quantity, payment_method, total_amount, order_status, created_at } = data;

  let message = `PESANAN MASUK\n\n`;
  message += `Order ID: #${order_id.substring(0, 8)}\n`;
  message += `Status: ${getStatusLabel(order_status)}\n`;

  const orderDate = new Date(created_at);
  message += `Waktu: ${orderDate.toLocaleString('id-ID', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Jakarta'
  })} WIB\n`;

  if (customer_username) {
    message += `Customer: @${customer_username}\n`;
  } else {
    message += `Customer: ${customer_telegram_id}\n`;
  }

  if (customer_name) {
    message += `Nama: ${customer_name}\n`;
  }
  message += `\n`;

  message += `Produk: ${product_name}\n`;
  if (variant_name) {
    message += `Varian: ${variant_name}\n`;
  }
  message += `Quantity: ${quantity}\n\n`;

  message += `Metode Pembayaran: ${getPaymentMethodLabel(payment_method)}\n`;
  message += `Total: Rp ${total_amount.toLocaleString('id-ID')}\n\n`;

  return message;
}

function getStatusLabel(status: string): string {
  return ORDER_STATUS_LABELS[status] || status;
}

export function getPaymentMethodLabel(method: string): string {
  return PAYMENT_METHOD_LABELS[method] || method;
}
