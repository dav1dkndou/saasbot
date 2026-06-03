import { logger } from '@/lib/logger';
import { NextRequest, NextResponse } from 'next/server';
import { createTelegramBot } from '@/lib/telegram';
import { createServerSupabase } from '@/lib/supabase';
import { getBaseUrl } from '@/lib/url-utils';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type BotAction =
  | 'send_message'
  | 'get_bot_info'
  | 'setup_webhook'
  | 'remove_webhook'
  | 'start_polling'
  | 'stop_polling'
  | 'get_status';

type BotRequestBody = {
  action?: BotAction;
  chatId?: string | number;
  message?: string;
  token?: string;
};

type PollingBotInstance = {
  stop: (reason?: string) => Promise<unknown>;
};

type ActiveBotState = {
  instance: PollingBotInstance | null;
  status: 'starting' | 'running' | 'stopping';
};

const activeBots = new Map<string, ActiveBotState>();
const nowIso = (): string => new Date().toISOString();

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as BotRequestBody;
    const { action, chatId, message, token } = body;
    let serverSupabaseCache: Awaited<ReturnType<typeof createServerSupabase>> | null = null;

    const getServerSupabase = async () => {
      if (serverSupabaseCache) {
        return serverSupabaseCache;
      }
      serverSupabaseCache = await createServerSupabase();
      return serverSupabaseCache;
    };

    const updateBotRecord = async (payload: Record<string, unknown>) => {
      const serverSupabase = await getServerSupabase();
      await serverSupabase
        .from('bots')
        .update({ ...payload, updated_at: nowIso() })
        .eq('telegram_token', token);
    };

    if (!token) {
      return NextResponse.json({ success: false, error: 'Bot token required' }, { status: 400 });
    }

    switch (action) {
      case 'send_message': {
        const bot = createTelegramBot({ token });
        if (!chatId || !message) {
          return NextResponse.json({ success: false, error: 'chatId and message required' }, { status: 400 });
        }
        await bot.sendMessage(chatId, message);
        return NextResponse.json({ success: true, message: 'Message sent' });
      }

      case 'get_bot_info': {
        const bot = createTelegramBot({ token });
        const botInfo = await bot.getBotInfo();
        return NextResponse.json({ success: true, data: botInfo });
      }

      case 'setup_webhook': {
        const appUrl = getBaseUrl();
        if (!appUrl) {
          return NextResponse.json({ success: false, error: 'App URL not configured' }, { status: 500 });
        }
        const webhookUrl = `${appUrl}/api/telegram/webhook?token=${encodeURIComponent(token)}`;
        const bot = createTelegramBot({ token, webhookUrl });
        await bot.setupWebhook();
        await updateBotRecord({ webhook_url: webhookUrl, status: 'active' });
        return NextResponse.json({ success: true, message: 'Webhook configured', webhookUrl });
      }

      case 'remove_webhook': {
        let deleteResult = { ok: false, description: 'Request not attempted' };
        let lastError: Error | null = null;
        const MAX_RETRIES = 3;
        const TIMEOUT_MS = 15000;
        
        for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
          try {
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), TIMEOUT_MS);
            
            const deleteResponse = await fetch(
              `https://api.telegram.org/bot${token}/deleteWebhook?drop_pending_updates=true`,
              { signal: controller.signal }
            );
            clearTimeout(timeoutId);
            
            deleteResult = await deleteResponse.json();
            lastError = null;
            break;
          } catch (fetchError) {
            lastError = fetchError as Error;
            logger.error(`[remove_webhook] Attempt ${attempt}/${MAX_RETRIES} failed:`, fetchError);
            
            if (attempt < MAX_RETRIES) {
              await new Promise((resolve) => setTimeout(resolve, attempt * 1000));
            }
          }
        }

        if (lastError) {
          logger.error('[remove_webhook] All retry attempts failed:', lastError.message);
        }

        if (!deleteResult.ok && !lastError) {
          logger.error('Failed to delete webhook from Telegram:', deleteResult);
        }

        await updateBotRecord({ webhook_url: null });

        return NextResponse.json({
          success: true,
          message: 'Webhook removed for security',
          telegram_result: deleteResult
        });
      }

      case 'start_polling': {
        const existingBot = activeBots.get(token);
        if (existingBot) {
          if (existingBot.status === 'running') {
            logger.dev(' [BotAPI] Bot already running, skipping start');
            return NextResponse.json({
              success: true,
              message: 'Bot is already running in polling mode',
              already_running: true
            });
          } else if (existingBot.status === 'starting') {
            logger.dev(' [BotAPI] Bot is starting, please wait');
            return NextResponse.json({
              success: true,
              message: 'Bot is currently starting, please wait a moment',
              status: 'starting',
              is_starting: true
            });
          }
        }

        logger.dev('[BotAPI] Starting new bot instance for polling mode');

        activeBots.set(token, { instance: null, status: 'starting' });

        try {
          const bot = createTelegramBot({ token });
          await bot.startPolling();

          activeBots.set(token, { instance: bot as unknown as PollingBotInstance, status: 'running' });
          logger.dev('[BotAPI] Bot instance stored and marked as running');

          await updateBotRecord({ status: 'active', webhook_url: null });

          return NextResponse.json({ success: true, message: 'Bot started in polling mode (development)' });
        } catch (startError) {
          activeBots.delete(token);
          throw startError;
        }
      }

      case 'stop_polling': {
        const existingBot = activeBots.get(token);
        if (!existingBot || !existingBot.instance) {
          return NextResponse.json(
            {
              success: false,
              error: 'No active bot instance found'
            },
            { status: 404 }
          );
        }

        logger.dev('[BotAPI] Stopping bot instance');
        activeBots.set(token, { ...existingBot, status: 'stopping' });

        try {
          await existingBot.instance.stop('Manual stop requested');
          activeBots.delete(token);

          await updateBotRecord({ status: 'inactive' });

          logger.dev('[BotAPI] Bot stopped successfully');
          return NextResponse.json({ success: true, message: 'Bot stopped successfully' });
        } catch (stopError) {
          activeBots.delete(token);
          throw stopError;
        }
      }

      case 'get_status': {
        const existingBot = activeBots.get(token);
        return NextResponse.json({
          success: true,
          running: existingBot?.status === 'running',
          status: existingBot?.status || 'stopped'
        });
      }

      default:
        return NextResponse.json({ success: false, error: 'Invalid action' }, { status: 400 });
    }
  } catch (error) {
    logger.error('Bot API error:', error);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}

export async function GET() {
  return NextResponse.json({
    endpoints: {
      'POST /api/telegram/bot': 'Bot management operations',
      'POST /api/telegram/webhook': 'Webhook endpoint for Telegram'
    },
    actions: ['send_message', 'get_bot_info', 'setup_webhook', 'start_polling']
  });
}
