import { SupabaseClient } from '@supabase/supabase-js';
import { createServiceRoleSupabase } from '@/lib/supabase';
import { canCreateBot } from '@/lib/plan-enforcement';
import { checkBotCreationLimit, trackUserAction } from '@/lib/subscription-middleware';
import type {
  BotId,
  Bot,
  BotWithStore,
  BotCreateData,
  BotUpdateData,
  BotServiceResult,
  BotValidationResult,
  BotAccessValidation,
  UserId,
  StoreId,
} from './types';

const BOT_NOT_FOUND_ERROR = 'Bot not found';
const BOT_ACCESS_DENIED_ERROR = 'Bot not found or access denied';
const BOT_INACTIVE_ERROR = 'Bot is not active';
const BOT_TOKEN_INVALID_ERROR = 'Invalid bot token';
const BOT_TOKEN_VALIDATION_FAILED_ERROR = 'Failed to validate bot token';

type TelegramGetMeResponse = {
  ok?: boolean;
  description?: string;
  result?: {
    id: number;
    is_bot: boolean;
    first_name: string;
    username: string;
  };
};

export class BotsService {
  constructor(private supabase: SupabaseClient) { }

  private nowIso(): string {
    return new Date().toISOString();
  }

  private buildSlug(username: string): string {
    return username.replace('@', '').toLowerCase();
  }

  private async trackBotCreated(userId: string): Promise<void> {
    trackUserAction(userId, 'bot_created').catch((err) =>
      console.warn('[BotsService] Failed to track bot creation:', err)
    );
  }

  private async enforceBotCreation(userId: string): Promise<BotServiceResult<null>> {
    const enforcement = await canCreateBot(this.supabase, userId);
    if (!enforcement.allowed) {
      return { success: false, error: enforcement.error };
    }

    const limitCheck = await checkBotCreationLimit(userId);
    if (!limitCheck.allowed) {
      return {
        success: false,
        error:
          limitCheck.reason ||
          `Bot limit reached for plan ${limitCheck.planName}. ${limitCheck.upgradeRequired ? 'Upgrade to Pro for unlimited bots.' : ''
          }`,
      };
    }

    return { success: true };
  }

  async getBotById(botId: BotId): Promise<BotServiceResult<Bot>> {
    const { data, error } = await this.supabase
      .from('bots')
      .select('*')
      .eq('id', botId)
      .single();

    if (error) {
      return { success: false, error: error.message };
    }

    return { success: true, data };
  }

  async getBotByIdForUser(botId: BotId, userId: UserId): Promise<BotServiceResult<Bot>> {
    const { data, error } = await this.supabase
      .from('bots')
      .select('*')
      .eq('id', botId)
      .eq('user_id', userId)
      .single();

    if (error) {
      return { success: false, error: BOT_ACCESS_DENIED_ERROR };
    }

    return { success: true, data };
  }

  async getBotsByUserId(userId: UserId): Promise<BotServiceResult<Bot[]>> {
    const { data, error } = await this.supabase
      .from('bots')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (error) {
      return { success: false, error: error.message };
    }

    return { success: true, data: data || [] };
  }

  async getBotWithStore(botId: BotId): Promise<BotServiceResult<BotWithStore>> {
    const { data: bot, error: botError } = await this.supabase
      .from('bots')
      .select('*')
      .eq('id', botId)
      .single();

    if (botError || !bot) {
      return { success: false, error: BOT_NOT_FOUND_ERROR };
    }

    const { data: store } = await this.supabase
      .from('stores')
      .select('id, name, description, logo_url')
      .eq('bot_id', botId)
      .single();

    return {
      success: true,
      data: {
        ...bot,
        store: store || undefined
      }
    };
  }

  async getBotBySlug(slug: string): Promise<BotServiceResult<Bot>> {
    const { data, error } = await this.supabase
      .from('bots')
      .select('*')
      .eq('slug', slug)
      .single();

    if (error) {
      return { success: false, error: error.message };
    }

    return { success: true, data };
  }

  async getBotByToken(token: string): Promise<BotServiceResult<Bot>> {
    const { data, error } = await this.supabase
      .from('bots')
      .select('*')
      .eq('telegram_token', token)
      .single();

    if (error) {
      return { success: false, error: error.message };
    }

    return { success: true, data };
  }

  async getStoreIdsByUserId(userId: UserId): Promise<StoreId[]> {
    const { data, error } = await this.supabase
      .from('stores')
      .select('id')
      .eq('user_id', userId);

    if (error) {
      console.error('Error fetching stores:', error);
      return [];
    }

    return (data || []).map((store) => store.id);
  }

  async getStoresByBotToken(token: string): Promise<BotServiceResult<StoreId[]>> {
    const botResult = await this.getBotByToken(token);

    if (!botResult.success || !botResult.data) {
      return { success: false, error: botResult.error };
    }

    const storeIds = await this.getStoreIdsByUserId(botResult.data.user_id);
    return { success: true, data: storeIds };
  }

  async validateBotAccess(token: string): Promise<BotServiceResult<BotAccessValidation>> {
    const botResult = await this.getBotByToken(token);

    if (!botResult.success || !botResult.data) {
      return { success: false, error: botResult.error || BOT_NOT_FOUND_ERROR };
    }

    const bot = botResult.data;

    if (bot.status !== 'active') {
      return { success: false, error: BOT_INACTIVE_ERROR };
    }

    const storeIds = await this.getStoreIdsByUserId(bot.user_id);

    return {
      success: true,
      data: {
        bot,
        userId: bot.user_id,
        storeIds,
      }
    };
  }

  async isBotOwnedByUser(token: string, userId: UserId): Promise<boolean> {
    const botResult = await this.getBotByToken(token);

    if (!botResult.success || !botResult.data) {
      return false;
    }

    return botResult.data.user_id === userId;
  }

  async createBot(botData: BotCreateData): Promise<BotServiceResult<Bot>> {
    const enforcementResult = await this.enforceBotCreation(botData.user_id);
    if (!enforcementResult.success) {
      return { success: false, error: enforcementResult.error };
    }

    const slug = this.buildSlug(botData.username);

    const { data, error } = await this.supabase
      .from('bots')
      .insert([{
        ...botData,
        slug,
        status: 'active'
      }])
      .select()
      .single();

    if (error) {
      return { success: false, error: error.message };
    }

    await this.trackBotCreated(botData.user_id);

    return { success: true, data };
  }

  async updateBot(botId: BotId, updateData: BotUpdateData): Promise<BotServiceResult<Bot>> {
    const { data, error } = await this.supabase
      .from('bots')
      .update({
        ...updateData,
        updated_at: this.nowIso()
      })
      .eq('id', botId)
      .select()
      .single();

    if (error) {
      return { success: false, error: error.message };
    }

    return { success: true, data };
  }

  async deleteBot(botId: BotId, userId: UserId): Promise<BotServiceResult<null>> {
    const { error } = await this.supabase
      .from('bots')
      .delete()
      .eq('id', botId)
      .eq('user_id', userId);

    if (error) {
      return { success: false, error: error.message };
    }

    return { success: true };
  }

  async validateBotToken(token: string): Promise<BotValidationResult> {
    try {
      const response = await fetch(`https://api.telegram.org/bot${token}/getMe`);
      const data = (await response.json()) as TelegramGetMeResponse;

      if (!data.ok) {
        return {
          valid: false,
          error: data.description || BOT_TOKEN_INVALID_ERROR
        };
      }

      return {
        valid: true,
        bot_info: data.result
      };
    } catch (_error) {
      return {
        valid: false,
        error: BOT_TOKEN_VALIDATION_FAILED_ERROR
      };
    }
  }

  async isBotUsernameTaken(username: string, excludeBotId?: BotId): Promise<boolean> {
    let query = this.supabase
      .from('bots')
      .select('id')
      .eq('username', username);

    if (excludeBotId) {
      query = query.neq('id', excludeBotId);
    }

    const { data } = await query;
    return (data?.length || 0) > 0;
  }

  async isSlugAvailable(slug: string, excludeBotId?: BotId): Promise<boolean> {
    let query = this.supabase
      .from('bots')
      .select('id')
      .eq('slug', slug);

    if (excludeBotId) {
      query = query.neq('id', excludeBotId);
    }

    const { data } = await query;
    return (data?.length || 0) === 0;
  }
}

export const botsService = new BotsService(createServiceRoleSupabase());
