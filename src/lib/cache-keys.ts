import { logger } from './logger';
import { serverCache } from './server-cache'

export const CACHE_TTL = {
  STOCK: 60,
  BALANCE: 30,
  HEARTBEAT: 60,

  SESSION: 120,
  VARIANTS: 120,
  STOCK_SUMMARY: 120,
  WITHDRAWAL_LIST: 30,
  WITHDRAWAL_STATS: 120,

  PROFILE: 300,
  SUBSCRIPTION: 300,
  USER_STATS: 300,
  STORES_LIST: 300,
  CATEGORIES: 300,
  DEBUG_DATA: 300,
  WEBHOOK_STATUS: 300,

  PRODUCTS_LIST: 120,
  BOT_PLANS: 600,
  ACTIVATION_CODE: 3600,
  DASHBOARD_STATS: 300,

  SYSTEM_SETTINGS: 1800,
  PLANS: 1800,
  SOLD_COUNTS: 60,
}

export const CacheKeys = {
  profile: (userId: string) => `profile:${userId}`,
  userStats: (userId: string) => `stats:user:${userId}`,
  userSubscription: (userId: string) => `subscription:${userId}`,

  bots: (userId: string) => `bots:${userId}`,
  botStats: (userId: string) => `stats:bots:${userId}`,

  dashboardStats: (userId: string) => `stats:dashboard:${userId}`,
  recentOrders: (userId: string) => `orders:recent:${userId}`,

  transactions: (userId: string) => `transactions:${userId}`,

  revenue: (userId: string) => `revenue:${userId}`,
  withdrawals: (userId: string) => `withdrawals:${userId}`,

  superAdminStats: () => 'stats:super-admin',
  allUsers: () => 'users:all',

  adminWithdrawals: (status?: string, page?: number) =>
    `admin:withdrawals:${status || 'all'}:page:${page || 1}`,
  adminWithdrawalStats: (userId?: string) =>
    userId ? `admin:withdrawal-stats:${userId}` : 'admin:withdrawal-stats:all',

  adminWebhooksStatus: () => 'admin:webhooks:status',

  adminUserStats: (userId: string) => `admin:user-stats:${userId}`,

  adminSubscriptionDebug: (userId: string) => `admin:subscription-debug:${userId}`,

  adminBotPlans: () => 'admin:bot-plans',

  adminActivationCode: (code: string) => `admin-activation:code:${code}`,
  adminActivationCodes: (botId: string) => `admin-activation:bot:${botId}`,

  storesList: (search?: string) => `stores:list:${search || 'all'}`,
  productsList: (category?: string, sort?: string, search?: string) =>
    `products:list:${category || 'all'}:${sort || 'sold'}:${search || 'all'}`,
  productsCategories: () => 'products:categories',

  stockSummary: (userId: string, ids?: string) => `stock-summary:${userId}:${ids || 'all'}`,
  variants: (userId: string) => `variants:${userId}`,

  userData: (userId: string) => `user-data:${userId}`,
}

async function deleteCacheKeys(keys: string[]): Promise<void> {
  await Promise.all(keys.map((key) => serverCache.delete(key)))
}

async function deleteCachePatterns(patterns: string[]): Promise<void> {
  await Promise.all(patterns.map((pattern) => serverCache.deletePattern(pattern)))
}

export const CacheInvalidation = {
  async invalidateUser(userId: string) {
    await deleteCacheKeys([
      CacheKeys.profile(userId),
      CacheKeys.userStats(userId),
      CacheKeys.userSubscription(userId),
    ])
    logger.dev(`[Cache] Invalidated user cache: ${userId}`)
  },

  async invalidateBots(userId: string) {
    await deleteCacheKeys([
      CacheKeys.bots(userId),
      CacheKeys.botStats(userId),
      CacheKeys.dashboardStats(userId),
    ])
    logger.dev(`[Cache] Invalidated bots cache: ${userId}`)
  },

  async invalidateDashboard(userId: string) {
    await deleteCacheKeys([
      CacheKeys.dashboardStats(userId),
      CacheKeys.recentOrders(userId),
      CacheKeys.userStats(userId),
    ])
    logger.dev(`[Cache] Invalidated dashboard cache: ${userId}`)
  },

  async invalidateRevenue(userId: string) {
    await deleteCacheKeys([
      CacheKeys.revenue(userId),
      CacheKeys.withdrawals(userId),
      CacheKeys.profile(userId),
      CacheKeys.dashboardStats(userId),
    ])
    logger.dev(`[Cache] Invalidated revenue cache: ${userId}`)
  },

  async invalidateSubscription(userId: string) {
    await deleteCacheKeys([
      CacheKeys.userSubscription(userId),
      CacheKeys.profile(userId),
      CacheKeys.dashboardStats(userId),
    ])
    logger.dev(`[Cache] Invalidated subscription cache: ${userId}`)
  },

  async invalidateAllUser(userId: string) {
    await serverCache.deletePattern(`*:${userId}*`)
    logger.dev(`[Cache] Invalidated all cache for user: ${userId}`)
  },

  async invalidateSuperAdmin() {
    await deleteCacheKeys([
      CacheKeys.superAdminStats(),
      CacheKeys.allUsers(),
    ])
    logger.dev('[Cache] Invalidated super admin cache')
  },

  async invalidateWithdrawals(userId?: string) {
    const patterns = [
      'admin:withdrawals:*',
      'admin:withdrawal-stats:*',
    ]

    if (userId) {
      patterns.push(`withdrawals:${userId}`)
      patterns.push(`revenue:${userId}`)
      patterns.push(`admin:withdrawal-stats:${userId}`)
      patterns.push(`admin:user-stats:${userId}`)
    }

    await deleteCachePatterns(patterns)
    logger.dev(`[Cache] Invalidated withdrawal cache${userId ? ` for user: ${userId}` : ''}`)
  },

  async invalidateWebhooks() {
    await serverCache.deletePattern('admin:webhooks:*')
    logger.dev('[Cache] Invalidated webhooks cache')
  },

  async invalidateUserStats(userId: string) {
    await serverCache.delete(CacheKeys.adminUserStats(userId))
    logger.dev(`[Cache] Invalidated user stats cache: ${userId}`)
  },

  async invalidateSubscriptionDebug(userId: string) {
    await deleteCacheKeys([
      CacheKeys.adminSubscriptionDebug(userId),
      CacheKeys.userSubscription(userId),
    ])
    logger.dev(`[Cache] Invalidated subscription debug cache: ${userId}`)
  },

  async invalidateBotPlans() {
    await serverCache.delete(CacheKeys.adminBotPlans())
    logger.dev('[Cache] Invalidated bot plans cache')
  },

  async invalidateActivationCodes(botId?: string) {
    if (botId) {
      await serverCache.delete(CacheKeys.adminActivationCodes(botId))
      logger.dev(`[Cache] Invalidated activation codes for bot: ${botId}`)
    } else {
      await serverCache.deletePattern('admin-activation:*')
      logger.dev('[Cache] Invalidated all activation codes')
    }
  },

  async invalidatePublicMarketplace() {
    await deleteCachePatterns(['stores:list:*', 'products:list:*'])
    await serverCache.delete(CacheKeys.productsCategories())
    logger.dev('[Cache] Invalidated public marketplace cache')
  },

  async invalidateStoresList() {
    await serverCache.deletePattern('stores:list:*')
    logger.dev('[Cache] Invalidated stores list cache')
  },

  async invalidateProductsList() {
    await serverCache.deletePattern('products:list:*')
    await serverCache.delete(CacheKeys.productsCategories())
    logger.dev('[Cache] Invalidated products list cache')
  },

  async invalidateStockSummary(userId: string) {
    await serverCache.deletePattern(`stock-summary:${userId}:*`)
    logger.dev(`[Cache] Invalidated stock summary for user: ${userId}`)
  },

  async invalidateVariants(userId: string) {
    await serverCache.deletePattern(`variants:${userId}:*`)
    logger.dev(`[Cache] Invalidated variants cache for user: ${userId}`)
  },

  async invalidateUserData(userId: string) {
    await serverCache.delete(CacheKeys.userData(userId))
    logger.dev(`[Cache] Invalidated user data cache: ${userId}`)
  },
}

export default CacheKeys
