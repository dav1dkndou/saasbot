import { NextRequest, NextResponse } from 'next/server';
import { logger } from '@/lib/logger';
import { createServiceRoleSupabase } from '@/lib/supabase';
import { getInternalApiUrl } from '@/lib/url-utils';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type JsonObject = Record<string, unknown>;

type NotifyTopupPayload = {
  telegram_user_id?: string | number;
  customer_id?: string;
  amount?: number;
  new_balance?: number;
  transaction_id?: string;
};

const nowIso = (): string => new Date().toISOString();

const toObject = (value: unknown): JsonObject => {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as JsonObject;
  }
  return {};
};

export async function POST(request: NextRequest) {
  try {
    const payload = (await request.json()) as NotifyTopupPayload;
    const telegram_user_id = payload.telegram_user_id;
    const customer_id = payload.customer_id;
    const amount = payload.amount;
    const new_balance = payload.new_balance;
    const transaction_id = payload.transaction_id;

    logger.dev('[TopUpNotification] Sending top-up notification:', {
      telegram_user_id,
      customer_id,
      amount,
      new_balance
    });

    if (!telegram_user_id || typeof amount !== 'number') {
      return NextResponse.json({ success: false, error: 'Missing telegram_user_id or amount' }, { status: 400 });
    }

    const supabase = createServiceRoleSupabase();
    const transactionMetadataCache = new Map<string, JsonObject>();

    const getTransactionMetadata = async (transactionId: string, forceRefresh = false): Promise<JsonObject> => {
      if (!forceRefresh && transactionMetadataCache.has(transactionId)) {
        return transactionMetadataCache.get(transactionId) || {};
      }

      const { data } = await supabase
        .from('customer_balance_transactions')
        .select('metadata')
        .eq('id', transactionId)
        .single();

      const metadata = toObject(data?.metadata);
      transactionMetadataCache.set(transactionId, metadata);
      return metadata;
    };

    const setTransactionMetadata = (transactionId: string, metadata: JsonObject): void => {
      transactionMetadataCache.set(transactionId, metadata);
    };

    if (transaction_id) {
      const metadata = await getTransactionMetadata(transaction_id, true);

      if (metadata.notification_sent === true) {
        logger.dev('[TopUpNotification] Already sent, skipping duplicate for transaction:', transaction_id);
        return NextResponse.json({
          success: true,
          message: 'Already notified',
          skipped: true,
          transaction_id
        });
      }

      const claimedMetadata = {
        ...metadata,
        notification_sent: true,
        notification_sent_at: nowIso(),
        notification_claimed_by: 'notify_topup_success'
      };

      const { error: claimError } = await supabase
        .from('customer_balance_transactions')
        .update({
          metadata: claimedMetadata
        })
        .eq('id', transaction_id);

      setTransactionMetadata(transaction_id, claimedMetadata);

      if (claimError) {
        logger.warn('[TopUpNotification] Failed to claim notification:', claimError);
      } else {
        logger.dev('[TopUpNotification] Notification claimed for transaction:', transaction_id);
      }
    }

    const { data: customer, error: customerError } = await supabase.from('customers').select('id, telegram_id, first_name, bot_id').eq('id', customer_id).single();

    if (customerError || !customer) {
      logger.error(' [TopUpNotification] Customer not found:', customerError);
      return NextResponse.json({ success: false, error: 'Customer not found' }, { status: 404 });
    }

    let botToken = null;
    let botTokenSource = 'NONE';

    if (customer.bot_id) {
      logger.dev('[TopUpNotification] Getting bot token from customer.bot_id:', customer.bot_id);

      const { data: bot, error: botError } = await supabase.from('bots').select('id, telegram_token, name').eq('id', customer.bot_id).single();

      if (!botError && bot?.telegram_token) {
        botToken = bot.telegram_token;
        botTokenSource = `CUSTOMER_BOT (${bot.name})`;
        logger.dev('[TopUpNotification] Found bot token from customer.bot_id:', bot.name);
      } else {
        logger.error(' [TopUpNotification] Failed to get bot:', botError);
      }
    } else {
      logger.warn('[TopUpNotification] Customer has no bot_id, trying fallback...');

      const { data: defaultBot, error: botError } = await supabase.from('bots').select('id, telegram_token, name').eq('status', 'active').limit(1).single();

      if (!botError && defaultBot?.telegram_token) {
        botToken = defaultBot.telegram_token;
        botTokenSource = `DEFAULT_BOT (${defaultBot.name})`;
        logger.dev('[TopUpNotification] Using default active bot:', defaultBot.name);
      }
    }

    if (!botToken && process.env.TELEGRAM_BOT_TOKEN) {
      botToken = process.env.TELEGRAM_BOT_TOKEN;
      botTokenSource = 'ENV_DEFAULT (NOT RECOMMENDED)';
      logger.dev(' [TopUpNotification] Using ENV bot token (not recommended for multi-bot)');
    }

    logger.dev('[TopUpNotification] Bot token selection:', {
      source: botTokenSource,
      token_preview: botToken ? `${botToken.substring(0, 10)}...` : 'NULL'
    });

    if (!botToken) {
      logger.error(' [TopUpNotification] No bot token available');
      return NextResponse.json({ success: false, error: 'Bot configuration error - no bot token found' }, { status: 404 });
    }

    const safeNewBalance = typeof new_balance === 'number' ? new_balance : 0;
    const topupMsg =
      `* TOP UP SALDO BERHASIL*\n\n` +
      ` Pembayaran telah dikonfirmasi\n` +
      ` Top Up: Rp ${amount.toLocaleString('id-ID')}\n` +
      ` Saldo Baru: Rp ${safeNewBalance.toLocaleString('id-ID')}\n\n` +
      `Terima kasih! `;

    logger.dev('[TopUpNotification] Sending message to Telegram API...');

    const tgRes = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: telegram_user_id,
        text: topupMsg,
        parse_mode: 'Markdown',
        reply_markup: {
          keyboard: [['Top Up Saldo', 'Cek Saldo'], ['Belanja'], ['Kembali ke Menu']],
          resize_keyboard: true,
          one_time_keyboard: false
        }
      })
    });

    if (!tgRes.ok) {
      const errorText = await tgRes.text();
      logger.error(' [TopUpNotification] Telegram API error:', {
        status: tgRes.status,
        error: errorText,
        chatId: telegram_user_id
      });

      if (errorText.includes('chat not found')) {
        logger.error(' [TopUpNotification] Chat not found - user may need to /start the bot first:', {
          telegram_id: telegram_user_id,
          customer_id: customer.id
        });
      }

      throw new Error(`Telegram API error: ${errorText}`);
    }

    logger.dev('[TopUpNotification] Top-up notification sent successfully');

    try {
      const { data: botData, error: botError } = await supabase.from('bots').select('id, user_id').eq('telegram_token', botToken).single();

      if (!botError && botData) {
        const { data: profile, error: profileError } = await supabase.from('profiles').select('id').eq('user_id', botData.user_id).single();

        if (!profileError && profile) {
          await fetch(getInternalApiUrl('/api/bot-usage/track'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              bot_id: botData.id,
              user_id: profile.id,
              usage_type: 'message_sent',
              quantity: 1,
              metadata: {
                type: 'topup_notification',
                amount,
                new_balance: safeNewBalance,
                telegram_user_id,
                transaction_id
              }
            })
          });
          logger.dev('[TopUpNotification] Usage tracked successfully');
        }
      }
    } catch (trackingError) {
      logger.warn('[TopUpNotification] Failed to track usage:', trackingError);
    }

    return NextResponse.json({
      success: true,
      message: 'Top-up notification sent',
      telegram_user_id,
      amount,
      new_balance,
      bot_source: botTokenSource
    });
  } catch (error) {
    logger.error(' [TopUpNotification] Error:', error);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}
