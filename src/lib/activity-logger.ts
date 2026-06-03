import { logger } from './logger';
import { createServiceRoleSupabase } from './supabase';
import type { NextRequest } from 'next/server';

type ActivityLogResult = { success: boolean; error?: string };

export interface ActivityLogData {
  user_id: string;
  action: string;
  resource_type?: string;
  resource_id?: string;
  description?: string;
  metadata?: Record<string, unknown>;
}

export interface RequestInfo {
  ip_address?: string;
  user_agent?: string;
}

const IP_HEADER_KEYS = ['x-forwarded-for', 'x-real-ip', 'cf-connecting-ip', 'x-client-ip'] as const;

function extractClientIp(request: NextRequest): string {
  for (const header of IP_HEADER_KEYS) {
    const value = request.headers.get(header);
    if (!value) {
      continue;
    }

    if (header === 'x-forwarded-for') {
      return value.split(',')[0]?.trim() || 'unknown';
    }

    return value;
  }

  return 'unknown';
}

function buildLogEntry(data: ActivityLogData, profileId: string, requestInfo?: RequestInfo) {
  return {
    ...data,
    user_id: profileId,
    ip_address: requestInfo?.ip_address || null,
    user_agent: requestInfo?.user_agent || null,
    metadata: data.metadata || {},
    created_at: new Date().toISOString()
  };
}

export function extractRequestInfo(request: NextRequest): RequestInfo {
  const ip_address = extractClientIp(request);
  const user_agent = request.headers.get('user-agent') || 'unknown';

  return { ip_address, user_agent };
}

export async function logActivity(data: ActivityLogData, requestInfo?: RequestInfo): Promise<ActivityLogResult> {
  try {
    const supabase = createServiceRoleSupabase();
    const { data: profile, error: profileError } = await supabase.from('profiles').select('id').eq('user_id', data.user_id).single();

    if (profileError || !profile) {
      logger.warn(`[ActivityLog] Profile not found for user ${data.user_id}, skipping activity log`);
      return { success: false, error: 'Profile not found' };
    }

    const logEntry = buildLogEntry(data, profile.id, requestInfo);

    const { error } = await supabase.from('activity_logs').insert(logEntry);

    if (error) {
      logger.error('Failed to log activity:', error);
      return { success: false, error: error.message };
    }

    logger.dev('Activity logged:', data.action, 'for user:', data.user_id);
    return { success: true };
  } catch (error) {
    logger.error('Activity logging error:', error);
    return { success: false, error: 'Failed to log activity' };
  }
}

export async function logActivityFromRequest(request: NextRequest, data: ActivityLogData): Promise<ActivityLogResult> {
  const requestInfo = extractRequestInfo(request);
  return logActivity(data, requestInfo);
}

export const ActivityTypes = {
  LOGIN: 'user.login',
  LOGOUT: 'user.logout',
  REGISTER: 'user.register',
  PASSWORD_RESET: 'user.password_reset',

  SUPERADMIN_LOGIN: 'superadmin.login',
  SUPERADMIN_LOGOUT: 'superadmin.logout',

  SUBSCRIPTION_UPGRADE: 'subscription.upgrade',
  SUBSCRIPTION_DOWNGRADE: 'subscription.downgrade',
  SUBSCRIPTION_CANCEL: 'subscription.cancel',
  SUBSCRIPTION_RENEW: 'subscription.renew',

  BOT_CREATE: 'bot.create',
  BOT_UPDATE: 'bot.update',
  BOT_DELETE: 'bot.delete',
  BOT_ACTIVATE: 'bot.activate',
  BOT_DEACTIVATE: 'bot.deactivate',

  PAYMENT_INITIATED: 'payment.initiated',
  PAYMENT_COMPLETED: 'payment.completed',
  PAYMENT_FAILED: 'payment.failed',
  WITHDRAWAL_REQUEST: 'withdrawal.request',
  WITHDRAWAL_APPROVE: 'withdrawal.approve',
  WITHDRAWAL_REJECT: 'withdrawal.reject',

  PRODUCT_CREATE: 'product.create',
  PRODUCT_UPDATE: 'product.update',
  PRODUCT_DELETE: 'product.delete',
  PRODUCT_STOCK_UPDATE: 'product.stock_update',
  PRODUCT_EXPORT: 'product.export',

  STOCK_IMPORT: 'stock.import',
  STOCK_UPDATE: 'stock.update',
  STOCK_DELETE: 'stock.delete',
  STOCK_BULK_DELETE: 'stock.bulk_delete',
  STOCK_EXPORT: 'stock.export',
  STOCK_BULK_STATUS_CHANGE: 'stock.bulk_status_change',

  STORE_CREATE: 'store.create',
  STORE_UPDATE: 'store.update',
  STORE_DELETE: 'store.delete',

  PROFILE_UPDATE: 'profile.update',
  PROFILE_AVATAR_UPDATE: 'profile.avatar_update',
  PROFILE_AVATAR_DELETE: 'profile.avatar_delete',

  SYSTEM_SETTINGS_UPDATE: 'system.settings_update',
  SYSTEM_FILE_UPLOAD: 'system.file_upload',
  ADMIN_ACTION: 'admin.action',

  SECURITY_VIOLATION: 'security.violation',
  RATE_LIMIT_EXCEEDED: 'security.rate_limit_exceeded',
  UNAUTHORIZED_ACCESS: 'security.unauthorized_access'
} as const;

export const ResourceTypes = {
  USER: 'user',
  BOT: 'bot',
  STORE: 'store',
  PRODUCT: 'product',
  STOCK: 'stock',
  ORDER: 'order',
  PAYMENT: 'payment',
  SUBSCRIPTION: 'subscription',
  WITHDRAWAL: 'withdrawal',
  SYSTEM: 'system',
  AUTHENTICATION: 'authentication'
} as const;

export class ActivityLogger {
  private request?: NextRequest;
  private requestInfo?: RequestInfo;

  constructor(request?: NextRequest) {
    this.request = request;
    if (request) {
      this.requestInfo = extractRequestInfo(request);
    }
  }

  private async logAction(data: ActivityLogData): Promise<ActivityLogResult> {
    return logActivity(data, this.requestInfo);
  }

  async log(data: ActivityLogData): Promise<ActivityLogResult> {
    return this.logAction(data);
  }

  async logLogin(userId: string, metadata?: Record<string, unknown>) {
    return this.logAction({
      user_id: userId,
      action: ActivityTypes.LOGIN,
      resource_type: ResourceTypes.AUTHENTICATION,
      description: 'User logged in',
      metadata
    });
  }

  async logLogout(userId: string, metadata?: Record<string, unknown>) {
    return this.logAction({
      user_id: userId,
      action: ActivityTypes.LOGOUT,
      resource_type: ResourceTypes.AUTHENTICATION,
      description: 'User logged out',
      metadata
    });
  }

  async logBotCreate(userId: string, botId: string, botName: string, metadata?: Record<string, unknown>) {
    return this.logAction({
      user_id: userId,
      action: ActivityTypes.BOT_CREATE,
      resource_type: ResourceTypes.BOT,
      resource_id: botId,
      description: `Created bot: ${botName}`,
      metadata
    });
  }

  async logBotUpdate(userId: string, botId: string, botName: string, metadata?: Record<string, unknown>) {
    return this.logAction({
      user_id: userId,
      action: ActivityTypes.BOT_UPDATE,
      resource_type: ResourceTypes.BOT,
      resource_id: botId,
      description: `Updated bot: ${botName}`,
      metadata
    });
  }

  async logBotDelete(userId: string, botId: string, botName: string, metadata?: Record<string, unknown>) {
    return this.logAction({
      user_id: userId,
      action: ActivityTypes.BOT_DELETE,
      resource_type: ResourceTypes.BOT,
      resource_id: botId,
      description: `Deleted bot: ${botName}`,
      metadata
    });
  }

  async logSubscriptionUpgrade(userId: string, fromPlan: string, toPlan: string, metadata?: Record<string, unknown>) {
    return this.logAction({
      user_id: userId,
      action: ActivityTypes.SUBSCRIPTION_UPGRADE,
      resource_type: ResourceTypes.SUBSCRIPTION,
      description: `Upgraded subscription from ${fromPlan} to ${toPlan}`,
      metadata: { from_plan: fromPlan, to_plan: toPlan, ...metadata }
    });
  }

  async logPaymentCompleted(userId: string, paymentId: string, amount: number, metadata?: Record<string, unknown>) {
    return this.logAction({
      user_id: userId,
      action: ActivityTypes.PAYMENT_COMPLETED,
      resource_type: ResourceTypes.PAYMENT,
      resource_id: paymentId,
      description: `Payment completed: Rp ${amount.toLocaleString('id-ID')}`,
      metadata: { amount, ...metadata }
    });
  }

  async logProductCreate(userId: string, productId: string, productName: string, metadata?: Record<string, unknown>) {
    return this.logAction({
      user_id: userId,
      action: ActivityTypes.PRODUCT_CREATE,
      resource_type: ResourceTypes.PRODUCT,
      resource_id: productId,
      description: `Created product: ${productName}`,
      metadata
    });
  }

  async logSystemSettingsUpdate(userId: string, settingKey: string, metadata?: Record<string, unknown>) {
    return this.logAction({
      user_id: userId,
      action: ActivityTypes.SYSTEM_SETTINGS_UPDATE,
      resource_type: ResourceTypes.SYSTEM,
      description: `Updated system setting: ${settingKey}`,
      metadata: { setting_key: settingKey, ...metadata }
    });
  }

  async logSecurityViolation(userId: string, violation: string, metadata?: Record<string, unknown>) {
    return this.logAction({
      user_id: userId,
      action: ActivityTypes.SECURITY_VIOLATION,
      resource_type: ResourceTypes.SYSTEM,
      description: `Security violation: ${violation}`,
      metadata
    });
  }
}

export default ActivityLogger;
