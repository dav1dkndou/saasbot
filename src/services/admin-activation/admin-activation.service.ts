import { logger } from '@/lib/logger';
import { createServiceRoleSupabase, createServerSupabase } from '@/lib/supabase';
import { serverCache } from '@/lib/server-cache';
import { CacheKeys, CacheInvalidation, CACHE_TTL } from '@/lib/cache-keys';
import { randomBytes } from 'crypto';
import type { GenerateCodeParams, GenerateCodeResult, ValidateCodeParams, ValidateCodeResult } from './types';

const ACTIVATION_CODE_PREFIX = 'ADMIN';
const ACTIVATION_CODE_TTL_MS = 24 * 60 * 60 * 1000;
const INVALID_CODE_CACHE_TTL_SECONDS = 300;
const ACTIVATION_STATUS_PENDING = 'pending';
const ACTIVATION_STATUS_USED = 'used';
const ACTIVATION_STATUS_EXPIRED = 'expired';
const ACTIVATE_ADMIN_ERROR_MESSAGE = 'Failed to activate admin privileges';
const GENERATE_CODE_ERROR_MESSAGE = 'Failed to generate activation code';

class AdminActivationService {
  private generateActivationCodeValue(): string {
    const timestamp = Date.now().toString(36);
    const randomBytesValue = randomBytes(6).toString('hex').toUpperCase();
    return `${ACTIVATION_CODE_PREFIX}_${timestamp}_${randomBytesValue}`;
  }

  private nowIso(): string {
    return new Date().toISOString();
  }

  private expiresAtIso(): string {
    return new Date(Date.now() + ACTIVATION_CODE_TTL_MS).toISOString();
  }

  private toTelegramId(value: string | number): number {
    return Number(value);
  }

  private sanitizeTelegramUsername(telegramUsername: string): string {
    return telegramUsername.replace('@', '');
  }

  private async cacheCodeStatus(cacheKey: string, status: 'used' | 'expired' | 'invalid', ttl: number): Promise<void> {
    await serverCache.set(cacheKey, { status }, { ttl });
  }

  private buildActivationInstructions(botUsername: string, activationCode: string) {
    return {
      step1: 'Copy the activation code',
      step2: `Open Telegram bot @${botUsername}`,
      step3: `/admincode ${activationCode}`,
      step4: 'Admin features will be activated'
    };
  }

  private buildTempActivationData(activationCode: string, config: GenerateCodeParams['config']) {
    return {
      [activationCode]: {
        admin_telegram_id: this.toTelegramId(config.adminTelegramId),
        admin_name: config.adminName,
        features: config.features,
        expires_at: this.expiresAtIso(),
        created_at: this.nowIso(),
        status: ACTIVATION_STATUS_PENDING
      }
    };
  }

  private async saveActivationCodeToBotSettings(
    supabase: Awaited<ReturnType<typeof createServerSupabase>>,
    bot: { settings?: Record<string, unknown> },
    botId: string,
    activationCode: string,
    config: GenerateCodeParams['config']
  ): Promise<boolean> {
    const tempActivationData = this.buildTempActivationData(activationCode, config);
    const currentSettings = bot.settings || {};
    const activationCodes = (currentSettings.activation_codes as Record<string, unknown>) || {};

    const { error: updateError } = await supabase
      .from('bots')
      .update({
        settings: {
          ...currentSettings,
          activation_codes: { ...activationCodes, ...tempActivationData }
        }
      })
      .eq('id', botId);

    return !updateError;
  }

  async generateActivationCode(params: GenerateCodeParams, userId: string): Promise<GenerateCodeResult> {
    const { bot_id, config } = params;
    const supabase = await createServerSupabase();

    const { data: bot, error: botError } = await supabase.from('bots').select('*').eq('id', bot_id).eq('user_id', userId).single();

    if (botError || !bot) {
      return { success: false, error: 'Bot not found or access denied' };
    }

    const activationCode = this.generateActivationCodeValue();
    const expiresAt = this.expiresAtIso();

    try {
      const { error: insertError } = await supabase.from('admin_activation_codes').insert({
        code: activationCode,
        bot_id: bot_id,
        admin_telegram_id: this.toTelegramId(config.adminTelegramId),
        admin_name: config.adminName,
        features: config.features,
        status: ACTIVATION_STATUS_PENDING,
        expires_at: expiresAt,
        created_by: userId
      });

      if (insertError) {
        if (insertError.code === 'PGRST205') {
          const fallbackSaved = await this.saveActivationCodeToBotSettings(supabase, bot, bot_id, activationCode, config);

          if (!fallbackSaved) {
            return { success: false, error: GENERATE_CODE_ERROR_MESSAGE };
          }
        } else {
          return { success: false, error: GENERATE_CODE_ERROR_MESSAGE };
        }
      }
    } catch {
      return { success: false, error: GENERATE_CODE_ERROR_MESSAGE };
    }

    await CacheInvalidation.invalidateActivationCodes(bot_id);

    return {
      success: true,
      activation_code: activationCode,
      admin_telegram_id: config.adminTelegramId,
      admin_name: config.adminName,
      bot_username: bot.username,
      expires_in: '24 hours',
      instructions: this.buildActivationInstructions(bot.username, activationCode)
    };
  }

  async validateActivationCode(params: ValidateCodeParams): Promise<ValidateCodeResult> {
    const { activation_code, telegram_id, telegram_username, bot_token } = params;
    logger.dev('[AdminActivation] Validating:', { activation_code, telegram_id, telegram_username: telegram_username || 'none', bot_token: bot_token?.substring(0, 10) + '...' });

    const cacheKey = CacheKeys.adminActivationCode(activation_code);

    const cached = await serverCache.get<{ status: string }>(cacheKey);
    if (cached?.status === ACTIVATION_STATUS_USED) {
      logger.dev('[AdminActivation] Code already used (cached)');
      return { success: false, error: 'Activation code already used' };
    }
    if (cached?.status === ACTIVATION_STATUS_EXPIRED) {
      logger.dev('[AdminActivation] Code expired (cached)');
      return { success: false, error: 'Activation code has expired' };
    }

    const supabase = createServiceRoleSupabase();

    const { data: bot, error: botError } = await supabase.from('bots').select('id, user_id').eq('telegram_token', bot_token).single();

    if (botError || !bot) {
      logger.dev('[AdminActivation] Invalid bot token:', botError);
      return { success: false, error: 'Invalid bot token' };
    }
    logger.dev('[AdminActivation] Bot found:', bot.id);

    const { data: activationCode, error: codeError } = await supabase
      .from('admin_activation_codes')
      .select('*')
      .eq('code', activation_code)
      .eq('bot_id', bot.id)
      .eq('status', ACTIVATION_STATUS_PENDING)
      .single();

    if (codeError || !activationCode) {
      logger.dev('[AdminActivation] Code not found or not pending:', codeError);
      await this.cacheCodeStatus(cacheKey, 'invalid', INVALID_CODE_CACHE_TTL_SECONDS);
      return { success: false, error: 'Invalid or expired activation code' };
    }
    logger.dev('[AdminActivation] Found activation code:', { id: activationCode.id, admin_telegram_id: activationCode.admin_telegram_id, status: activationCode.status });

    if (new Date(activationCode.expires_at) < new Date()) {
      logger.dev('[AdminActivation] Code expired at:', activationCode.expires_at);
      await supabase.from('admin_activation_codes').update({ status: ACTIVATION_STATUS_EXPIRED }).eq('id', activationCode.id);

      await this.cacheCodeStatus(cacheKey, 'expired', CACHE_TTL.ACTIVATION_CODE);
      return { success: false, error: 'Activation code has expired' };
    }

    const storedTelegramId = Number(activationCode.admin_telegram_id);
    const providedTelegramId = this.toTelegramId(telegram_id);
    logger.dev('[AdminActivation] Telegram ID check:', { storedTelegramId, providedTelegramId, match: storedTelegramId === providedTelegramId });

    if (storedTelegramId !== providedTelegramId) {
      logger.dev('[AdminActivation] Telegram ID mismatch - Unauthorized');
      return { success: false, error: 'Unauthorized' };
    }

    const updateData: Record<string, unknown> = {
      status: ACTIVATION_STATUS_USED,
      used_at: this.nowIso()
    };

    if (telegram_username) {
      updateData.admin_telegram_username = this.sanitizeTelegramUsername(telegram_username);
    }

    await supabase.from('admin_activation_codes').update(updateData).eq('id', activationCode.id);

    const { error: customerError } = await supabase.from('customers').upsert(
      {
        bot_id: bot.id,
        telegram_id: this.toTelegramId(telegram_id),
        first_name: activationCode.admin_name || 'Admin User',
        is_admin: true,
        admin_since: this.nowIso(),
        status: 'active'
      },
      {
        onConflict: 'telegram_id,bot_id'
      }
    );

    if (customerError) {
      return { success: false, error: ACTIVATE_ADMIN_ERROR_MESSAGE };
    }

    await this.cacheCodeStatus(cacheKey, 'used', CACHE_TTL.ACTIVATION_CODE);

    await CacheInvalidation.invalidateActivationCodes(bot.id);

    return {
      success: true,
      message: 'Admin privileges activated successfully',
      admin_name: activationCode.admin_name,
      features: activationCode.features,
      activated_at: this.nowIso()
    };
  }
}

export const adminActivationService = new AdminActivationService();
