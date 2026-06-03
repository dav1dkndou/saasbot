import { logger } from '../logger';
import { Telegraf, Context } from 'telegraf';
import { createClient } from '@supabase/supabase-js';
import {
  calculateBulkPrice as calculateBulkPriceDomain,
  formatBulkPricingDisplay as formatBulkPricingDisplayDomain,
  getCategoryEmoji as getCategoryEmojiDomain,
  getStockDisplay as getStockDisplayDomain
} from './manager/display';
import { loadBotIdentity as loadBotIdentityDomain } from './manager/bot-metadata';
import { trackBotUsage as trackBotUsageDomain } from './manager/bot-usage';
import {
  getBotInfo as getBotInfoDomain,
  sendMessage as sendMessageDomain,
  sendOrderConfirmation as sendOrderConfirmationDomain,
  sendPaymentReminder as sendPaymentReminderDomain,
  sendPhoto as sendPhotoDomain
} from './manager/outbound';
import { getStandardKeyboard as getStandardKeyboardDomain } from './manager/keyboard';
import { initProxyAgent as initProxyAgentDomain, launchPolling as launchPollingDomain, setupWebhook as setupWebhookDomain, startPolling as startPollingDomain } from './manager/lifecycle';
import { setupDefaultHandlers as setupDefaultHandlersDomain } from './manager/registration';
import type { DbProduct, DbVariant, DbOrder, PendingBulkUploadData, CacheEntry, VariantSelectionContext, PaymentResponseData, VariantActionData, VariantEditData, BulkVariantUploadData, ProductMap } from './types';

export type { DbBot, CategoryProductsMap, PendingOrderData, TelegramMessage, TelegramMessageOptions, PaymentProxyResult } from './types';

export const supabaseServiceRole = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);

export interface BotConfig {
  token: string;
  webhookUrl?: string;
  port?: number;
}

export interface MessageHandler {
  command?: string;
  pattern?: RegExp;
  handler: (ctx: Context) => Promise<void> | void;
}

export interface PendingOrder {
  product: DbProduct;
  variant?: DbVariant;
  quantity: number;
  total: number;
  reservedAccountIds?: string[];
}

export class TelegramBotManager {
  public bot: Telegraf;
  public config: BotConfig;
  public botId: string | null = null;
  public botSlug: string | null = null;

  public pendingPayments: Map<number, PaymentResponseData> = new Map();
  public pendingOrders = new Map<number, PendingOrder>();
  public userOrderHistory: Map<number, DbOrder[]> = new Map();
  public adminUsers = new Set<number>();
  public waitingForAdminCode: Set<number> = new Set();
  public waitingForBroadcast: Set<number> = new Set();
  public pendingStockUpdates: Map<number, string> = new Map();
  public pendingBulkUploads: Map<number, string | PendingBulkUploadData> = new Map();
  public variantMappings: Map<string, VariantSelectionContext> = new Map();
  public productMappings: Map<number, ProductMap> = new Map();
  public pendingVariantActions: Map<number, VariantActionData> = new Map();
  public pendingVariantData: Map<number, VariantEditData> = new Map();
  public pendingBulkVariantUploads: Map<number, BulkVariantUploadData> = new Map();
  public paymentMessageContext: Map<number, { messageId: number; chatId: number }> = new Map();
  public pollingTimers: Map<string, NodeJS.Timeout> = new Map();
  public pendingTopupAmounts: Map<number, boolean> = new Map();

  public productListCache: Map<string, CacheEntry<DbProduct>> = new Map();
  public variantListCache: Map<string, CacheEntry<DbVariant>> = new Map();
  public balanceCache: Map<number, { balance: number; timestamp: number }> = new Map();
  public customerDataCache: Map<number, { saved: boolean; timestamp: number }> = new Map();
  public lastTrackingTime: Map<string, number> = new Map();
  public readonly CACHE_DURATION = 60000;
  public readonly TRACKING_DEBOUNCE = 5000;

  public productPaginationState: Map<number, { category: string; page: number }> = new Map();

  public trackBotUsage = trackBotUsageDomain;

  constructor(config: BotConfig) {
    this.config = config;
    this.bot = new Telegraf(config.token);
    void this.initProxyAgent();
    void this.initBotId();
    this.setupDefaultHandlers();
  }

  private async initProxyAgent(): Promise<void> {
    return initProxyAgentDomain(this.bot);
  }

  private async initBotId(): Promise<void> {
    const identity = await loadBotIdentityDomain(supabaseServiceRole, this.config.token);
    this.botId = identity.botId;
    this.botSlug = identity.botSlug;
  }

  public async getBotId(): Promise<string | null> {
    if (this.botId) {
      return this.botId;
    }

    await this.initBotId();
    return this.botId;
  }

  public getCachedProducts(cacheKey: string): DbProduct[] | null {
    const cached = this.productListCache.get(cacheKey);
    if (cached && Date.now() - cached.timestamp < this.CACHE_DURATION) {
      logger.dev('[Cache] Using cached product list:', cacheKey);
      return cached.data;
    }
    return null;
  }

  public setCachedProducts(cacheKey: string, data: DbProduct[]): void {
    this.productListCache.set(cacheKey, { data, timestamp: Date.now() });
    logger.dev('[Cache] Stored product list:', cacheKey, `(${data.length} items)`);
  }

  public getCachedVariants(productId: string): DbVariant[] | null {
    const cached = this.variantListCache.get(productId);
    if (cached && Date.now() - cached.timestamp < this.CACHE_DURATION) {
      logger.dev('[Cache] Using cached variants for product:', productId);
      return cached.data;
    }
    return null;
  }

  public setCachedVariants(productId: string, data: DbVariant[]): void {
    this.variantListCache.set(productId, { data, timestamp: Date.now() });
    logger.dev('[Cache] Stored variants for product:', productId, `(${data.length} items)`);
  }

  private setupDefaultHandlers() {
    setupDefaultHandlersDomain(this, supabaseServiceRole);
  }

  public async getStandardKeyboard(ctx: Context) {
    return getStandardKeyboardDomain(ctx, supabaseServiceRole, () => this.getBotId());
  }

  public getCategoryEmoji(category: string): string {
    return getCategoryEmojiDomain(category);
  }

  public getStockDisplay(product: DbProduct): string {
    return getStockDisplayDomain(product);
  }

  public calculateBulkPrice(
    variant: DbVariant,
    quantity: number
  ): {
    unitPrice: number;
    totalPrice: number;
    appliedTier: { min_qty: number; price: number } | null;
  } {
    return calculateBulkPriceDomain(variant, quantity);
  }

  public formatBulkPricingDisplay(variant: DbVariant, currentQty: number): string {
    return formatBulkPricingDisplayDomain(variant, currentQty);
  }

  async setupWebhook() {
    return setupWebhookDomain(this.bot, this.config.webhookUrl);
  }

  async startPolling() {
    return startPollingDomain(this.bot);
  }

  async launchPolling() {
    return launchPollingDomain(this.bot);
  }

  getBotInstance() {
    return this.bot;
  }

  async sendOrderConfirmation(telegramId: number, orderData: { id: string; total_amount: number; created_at: string; status: string }) {
    return sendOrderConfirmationDomain(this.bot, telegramId, orderData);
  }

  async sendPaymentReminder(telegramId: number, orderData: { id: string; total_amount: number }) {
    return sendPaymentReminderDomain(this.bot, telegramId, orderData);
  }

  async sendMessage(chatId: string | number, message: string) {
    return sendMessageDomain(this.bot, this.config.token, chatId, message, trackBotUsageDomain);
  }

  async sendPhoto(chatId: string | number, photo: string, caption?: string) {
    return sendPhotoDomain(this.bot, this.config.token, chatId, photo, caption, trackBotUsageDomain);
  }

  async getBotInfo() {
    return getBotInfoDomain(this.bot);
  }
}

const botInstances = new Map<string, TelegramBotManager>();

export function createTelegramBot(config: BotConfig): TelegramBotManager {
  if (botInstances.has(config.token)) return botInstances.get(config.token)!;
  const instance = new TelegramBotManager(config);
  botInstances.set(config.token, instance);
  return instance;
}
