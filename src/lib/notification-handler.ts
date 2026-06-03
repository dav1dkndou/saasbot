import { logger } from './logger';
import { createTelegramBot } from '@/lib/telegram';
import { createServiceRoleSupabase } from '@/lib/supabase';

type StoreBotRow = {
  id: string;
  telegram_token: string;
};

type StoreWithBotRow = {
  id: string;
  name: string;
  bot_id: string | null;
  bots: StoreBotRow[] | null;
};

type TelegramSendOptions = {
  parse_mode?: 'Markdown' | 'HTML';
  protect_content?: boolean;
};

type TelegramBotInstance = {
  telegram: {
    sendMessage: (chatId: string, message: string, options?: TelegramSendOptions) => Promise<unknown>;
  };
};

type StoreBotContext = {
  storeId: string;
  storeName: string;
  botId: string;
  botToken: string;
};

interface DeliveryNotificationData {
  telegram_user_id: string;
  order_id: string;
  product_name: string;
  quantity: number;
  total_amount: number;
  account_details: {
    email: string;
    password: string;
    additional_info?: string;
  };
}

async function getStoreBotContextByOrderId(orderId: string): Promise<StoreBotContext> {
  const supabase = createServiceRoleSupabase();

  const { data: order, error: orderError } = await supabase
    .from('orders')
    .select('store_id')
    .eq('id', orderId)
    .single<{ store_id: string | null }>();

  if (orderError || !order) {
    throw new Error(`Order not found: ${orderId}`);
  }

  if (!order.store_id) {
    throw new Error(`Order ${orderId} has no store_id associated`);
  }

  const { data: storeWithBot, error: storeError } = await supabase
    .from('stores')
    .select(
      `
      id,
      name,
      bot_id,
      bots!inner (
        id,
        telegram_token
      )
    `
    )
    .eq('id', order.store_id)
    .single<StoreWithBotRow>();

  if (storeError || !storeWithBot) {
    throw new Error(`Store or bot not found for order ${orderId}: ${storeError?.message}`);
  }

  const botData = storeWithBot.bots?.[0];
  const botToken = botData?.telegram_token;
  const botId = botData?.id;

  if (!botToken || !botId) {
    throw new Error(`No bot token found for store ${order.store_id}`);
  }

  return {
    storeId: order.store_id,
    storeName: storeWithBot.name,
    botId,
    botToken
  };
}

function createTelegramBotInstance(token: string): TelegramBotInstance {
  const bot = createTelegramBot({ token });
  return bot.getBotInstance() as unknown as TelegramBotInstance;
}

export async function sendProductDeliveryNotification(data: DeliveryNotificationData): Promise<void> {
  try {
    const { telegram_user_id, order_id, product_name, quantity, total_amount, account_details } = data;

    logger.dev('[NotificationHandler] Sending delivery notification for order:', order_id);

    const storeBotContext = await getStoreBotContextByOrderId(order_id);

    logger.dev('[NotificationHandler] Using store-specific bot:', {
      store_id: storeBotContext.storeId,
      store_name: storeBotContext.storeName,
      bot_id: storeBotContext.botId
    });

    const botInstance = createTelegramBotInstance(storeBotContext.botToken);

    const message = `
 *Pesanan Anda Telah Diproses!*

 *Detail Pesanan:*
• Produk: ${product_name}
• Jumlah: ${quantity}
• Total: Rp ${total_amount.toLocaleString('id-ID')}

 *Akun Anda:*
• Email: \`${account_details.email}\`
• Password: \`${account_details.password}\`
${account_details.additional_info ? `• Info Tambahan: ${account_details.additional_info}` : ''}

 *Catatan:*
• Simpan informasi akun dengan aman
• Gunakan akun sesuai ketentuan layanan
• Hubungi support jika ada kendala

 Terima kasih telah bertransaksi dengan kami!
    `.trim();

    await botInstance.telegram.sendMessage(telegram_user_id, message, {
      parse_mode: 'Markdown',
      protect_content: true
    });

    logger.dev('[NotificationHandler] Notification sent successfully for order:', order_id);
  } catch (error) {
    logger.error('[NotificationHandler] Failed to send notification:', error);
    throw error;
  }
}

export async function sendOrderStatusNotification(telegram_user_id: string, order_id: string, status: string, message_text?: string): Promise<void> {
  try {
    const storeBotContext = await getStoreBotContextByOrderId(order_id);

    logger.dev('[NotificationHandler] Using store-specific bot for status update:', {
      order_id,
      store_id: storeBotContext.storeId,
      store_name: storeBotContext.storeName
    });

    const botInstance = createTelegramBotInstance(storeBotContext.botToken);

    const message = `
 *Update Status Pesanan*

Pesanan: #${order_id}
 Status: ${status}

${message_text || ''}
    `.trim();

    await botInstance.telegram.sendMessage(telegram_user_id, message, {
      parse_mode: 'Markdown'
    });

    logger.dev('[NotificationHandler] Status notification sent for order:', order_id);
  } catch (error) {
    logger.error('[NotificationHandler] Failed to send status notification:', error);
    throw error;
  }
}
