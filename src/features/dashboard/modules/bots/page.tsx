'use client';

import { logger } from '@/lib/logger';
import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { TrendingUp, Users, Activity, Settings, Plus, Power, PowerOff, MessageSquare, Trash2, Copy, ExternalLink, X, Loader2, Play, Code, Crown, Lock, AlertTriangle, HelpCircle, Upload, Image as ImageIcon, Trash, RefreshCw, CheckCircle2, XCircle } from 'lucide-react';
import { createClientComponentSupabase } from '@/lib/supabase';
import { useSubscription } from '@/hooks/useSubscription';
import { formatCurrency, formatNumber } from '@/lib/formatters';
import { GenerateAdminCodeModal } from '@/components/GenerateAdminCodeModal';
import { TransactionLimitsCard } from '@/components/TransactionLimitsCard';
import { SubscriptionErrorMessage } from '@/components/SubscriptionErrorMessage';
import { useTrial } from '@/hooks/useTrial';
import { TrialExpiredModal } from '@/components/TrialExpiredModal';
import { UpgradeModal } from '@/components/UpgradeModal';
import { ResponsiveModal } from '@/components/ResponsiveModal';
import { validateUsername, validateBotToken, validateUrl, sanitizeName, sanitizeDescription } from '@/lib/security';
import { generateSlug } from '@/lib/slug-generator';
import { toast } from 'sonner';
import Image from 'next/image';
import { useAuth } from '@/contexts/auth';
import { withAppBasePath } from '@/lib/url-utils';
import { withTimeout } from '@/lib/async-timeout';
import { useSetupWebhook, useRemoveWebhook, useStartPolling, useCheckTrialExpiry, useUploadStoreImage, useDeleteStoreImage } from './hooks';

interface BotWithStats {
  id: string;
  user_id: string;
  name: string;
  username: string;
  telegram_token: string;
  description?: string | null;
  status: 'active' | 'inactive' | 'suspended' | 'error';
  webhook_url?: string | null;
  settings?: Record<string, unknown>;
  usage_count?: number;
  last_activity_at?: string | null;
  created_at: string;
  updated_at: string;
  totalOrders?: number;
  logo_url?: string | null;
  banner_url?: string | null;
  show_banner?: boolean;
  totalRevenue?: number;
  activeUsers?: number;
  responseRate?: number;
  ordersProcessed?: number;
  productsDelivered?: number;
}

interface NewBotForm {
  name: string;
  username: string;
  telegram_token: string;
  description: string;
  slug: string;
}

interface EditBotForm {
  id: string;
  name: string;
  username: string;
  description: string;
  webhook_url: string;
  slug: string;
}

interface SlugValidationState {
  valid: boolean;
  message?: string;
  checkedSlug?: string | null;
  checkedUniqueness?: boolean;
}

type BotWithOptionalSlug = BotWithStats & {
  slug?: string;
};

type BotStatsSnapshot = {
  data: Pick<BotWithStats, 'last_activity_at' | 'totalOrders' | 'totalRevenue' | 'activeUsers' | 'responseRate' | 'ordersProcessed' | 'productsDelivered' | 'logo_url' | 'banner_url' | 'show_banner'>;
  fetchedAt: number;
};

type BotsListSnapshot = {
  bots: BotWithStats[];
  fetchedAt: number;
};

const BOTS_LIST_CACHE_TTL_MS = 60_000;
const BOT_STATS_CACHE_TTL_MS = 90_000;
const BOT_LIST_QUERY_TIMEOUT_MS = 30_000;
const BOT_LIST_RETRY_ATTEMPTS = 2;
const BOT_LIST_RETRY_BASE_DELAY_MS = 1_200;
const BOT_LIST_RECOVERY_RETRY_DELAY_MS = 2_500;
const BOT_STATUS_POLL_INTERVAL_MS = 12_000;
const BOT_STATUS_QUERY_TIMEOUT_MS = 10_000;
const BOT_STATUS_UPDATE_TIMEOUT_MS = 12_000;
const SUCCESS_ORDER_PAYMENT_STATUSES = ['paid', 'confirmed'];

const botsListCacheByUser = new Map<string, BotsListSnapshot>();
const botStatsCacheByBotId = new Map<string, BotStatsSnapshot>();

const isCacheFresh = (fetchedAt: number, ttlMs: number) => Date.now() - fetchedAt < ttlMs;

const wait = (delayMs: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, delayMs);
  });

const getErrorMessage = (error: unknown) =>
  error instanceof Error ? error.message : typeof error === 'string' ? error : '';

const isRetryableListError = (error: unknown) => {
  const message = getErrorMessage(error).toLowerCase();
  return message.includes('timeout') || message.includes('network') || message.includes('fetch') || message.includes('abort');
};

const toReadableListError = (error: unknown) => {
  const message = getErrorMessage(error);
  if (!message) {
    return 'Gagal memuat data bot';
  }

  if (message.includes('Request bot list timeout')) {
    return 'Koneksi ke server bot sedang lambat. Menampilkan data terakhir jika tersedia.';
  }

  return message;
};

export default function BotManagementPage() {
  const { user } = useAuth();
  const [bots, setBots] = useState<BotWithStats[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAddModal, setShowAddModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [showGenerateAdminModal, setShowGenerateAdminModal] = useState(false);
  const [selectedBot, setSelectedBot] = useState<BotWithStats | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copySuccess, setCopySuccess] = useState<string | null>(null);
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);
  const [upgradeTarget, setUpgradeTarget] = useState<'basic' | 'pro'>('pro');
  const [showTutorialModal, setShowTutorialModal] = useState(false);
  const [showImageUploadModal, setShowImageUploadModal] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);

  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [bannerPreview, setBannerPreview] = useState<string | null>(null);
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [bannerFile, setBannerFile] = useState<File | null>(null);

  const [addSlugValidation, setAddSlugValidation] = useState<SlugValidationState>({ valid: true, checkedSlug: null, checkedUniqueness: false });
  const [editSlugValidation, setEditSlugValidation] = useState<SlugValidationState>({ valid: true, checkedSlug: null, checkedUniqueness: false });
  const [isCheckingAddSlug, setIsCheckingAddSlug] = useState(false);
  const [isCheckingEditSlug, setIsCheckingEditSlug] = useState(false);
  const [statusUpdatingByBotId, setStatusUpdatingByBotId] = useState<Record<string, boolean>>({});
  const loadRequestIdRef = useRef(0);
  const refetchSubscriptionRef = useRef<() => Promise<void>>(async () => {});
  const listRecoveryRetryRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const { shouldShowModal: showTrialExpiredModal } = useTrial();

  const { checkLimit, planName, isOnTrial, daysUntilTrialEnd, refetch: refetchSubscription } = useSubscription();

  const botLimits = checkLimit('bots');
  const effectiveBotCurrent = bots.length;
  const effectiveBotLimit = botLimits.limit;
  const effectiveBotPercentage =
    effectiveBotLimit <= 0 || effectiveBotLimit === -1
      ? 0
      : Math.round((effectiveBotCurrent / effectiveBotLimit) * 100);
  const canCreateBot = effectiveBotLimit === -1 ? true : effectiveBotLimit > 0 && effectiveBotCurrent < effectiveBotLimit;
  const isApproachingBotLimit = effectiveBotLimit !== -1 && effectiveBotLimit > 0 && effectiveBotPercentage >= 80;
  const isProPlan = (planName || '').toLowerCase().includes('pro');
  const shouldShowSubscriptionRefresh =
    !canCreateBot &&
    effectiveBotLimit !== -1 &&
    effectiveBotLimit > 0 &&
    effectiveBotCurrent < effectiveBotLimit;

  const dashboardSummary = useMemo(() => {
    const activeBotsCount = bots.filter(bot => bot.status === 'active').length;
    const totalRevenue = bots.reduce((sum, bot) => sum + (bot.totalRevenue || 0), 0);
    const totalActiveUsers = bots.reduce((sum, bot) => sum + (bot.activeUsers || 0), 0);
    const averageResponseRate = bots.length > 0
      ? Math.round(bots.reduce((sum, bot) => sum + (bot.responseRate || 0), 0) / bots.length)
      : 0;

    return {
      activeBotsCount,
      totalRevenue,
      totalActiveUsers,
      averageResponseRate
    };
  }, [bots]);

  useEffect(() => {
    refetchSubscriptionRef.current = refetchSubscription;
  }, [refetchSubscription]);

  useEffect(() => {
    if (!user?.id) {
      return;
    }

    const refreshTimer = setTimeout(() => {
      void refetchSubscriptionRef.current();
    }, 500);

    return () => clearTimeout(refreshTimer);
  }, [user?.id]);

  const [formData, setFormData] = useState<NewBotForm>({
    name: '',
    username: '',
    telegram_token: '',
    description: '',
    slug: ''
  });
  const [editFormData, setEditFormData] = useState<EditBotForm>({
    id: '',
    name: '',
    username: '',
    description: '',
    webhook_url: '',
    slug: ''
  });

  const supabase = useMemo(() => createClientComponentSupabase(), []);

  const resetAddSlugValidationState = () => {
    setIsCheckingAddSlug(false);
    setAddSlugValidation({ valid: true, checkedSlug: null, checkedUniqueness: false });
  };

  const resetEditSlugValidationState = () => {
    setIsCheckingEditSlug(false);
    setEditSlugValidation({ valid: true, checkedSlug: null, checkedUniqueness: false });
  };

  const resetAddModalState = () => {
    setFormData({
      name: '',
      username: '',
      telegram_token: '',
      description: '',
      slug: ''
    });
    clearImagePreviews();
    resetAddSlugValidationState();
    setError(null);
  };

  const buildSlugValidationState = (result: { valid: boolean; message?: string }, slug: string, checkedUniqueness = false): SlugValidationState => ({
    valid: result.valid,
    message: result.message,
    checkedSlug: slug,
    checkedUniqueness
  });

  const getBaseBotState = useCallback((bot: BotWithStats): BotWithStats => ({
    ...bot,
    totalOrders: bot.totalOrders ?? 0,
    totalRevenue: bot.totalRevenue ?? 0,
    activeUsers: bot.activeUsers ?? 0,
    responseRate: bot.responseRate ?? 0,
    ordersProcessed: bot.ordersProcessed ?? 0,
    productsDelivered: bot.productsDelivered ?? 0,
    logo_url: bot.logo_url ?? null,
    banner_url: bot.banner_url ?? null,
    show_banner: bot.show_banner ?? false,
    last_activity_at: bot.last_activity_at ?? null
  }), []);

  const setupWebhookMutation = useSetupWebhook();
  const removeWebhookMutation = useRemoveWebhook();
  const startPollingMutation = useStartPolling();
  const checkTrialExpiryMutation = useCheckTrialExpiry();
  const uploadImageMutation = useUploadStoreImage();
  const deleteImageMutation = useDeleteStoreImage();

  const RESERVED_SLUGS = ['admin', 'api', 'store', 'shop', 'bot', 'webhook', 'dashboard', 'auth', 'login', 'register', 'checkout', 'payment', 'profile', 'settings', 'help', 'support', 'terms', 'privacy', 'about', 'contact', 'billing', 'invoice'];

  const validateSlugFormat = (slug: string): { valid: boolean; message?: string } => {
    if (!slug || slug.trim().length === 0) {
      return { valid: false, message: 'Slug wajib diisi' };
    }
    if (slug.trim().length < 3) {
      return { valid: false, message: 'Minimal 3 karakter' };
    }
    if (slug.length > 50) {
      return { valid: false, message: 'Maksimal 50 karakter' };
    }
    if (!/^[a-z0-9-]+$/.test(slug)) {
      return { valid: false, message: 'Hanya huruf kecil (a-z), angka (0-9), dan dash (-)' };
    }
    if (/^-|-$/.test(slug)) {
      return { valid: false, message: 'Tidak boleh diawali atau diakhiri dengan dash (-)' };
    }
    if (RESERVED_SLUGS.includes(slug.toLowerCase())) {
      return { valid: false, message: 'Slug ini sudah direserved oleh sistem' };
    }
    return { valid: true };
  };

  const normalizeSlugInput = (value: string): string => value.toLowerCase().replace(/[^a-z0-9-]/g, '');

  const validateSlugWithUniqueness = async (
    slug: string,
    options?: {
      excludeBotId?: string;
      validationState?: SlugValidationState;
      setValidationState?: React.Dispatch<React.SetStateAction<SlugValidationState>>;
      setCheckingState?: React.Dispatch<React.SetStateAction<boolean>>;
    }
  ): Promise<boolean> => {
    const formatValidation = validateSlugFormat(slug);
    const setValidationState = options?.setValidationState ?? setAddSlugValidation;

    if (!formatValidation.valid) {
      setValidationState(buildSlugValidationState(formatValidation, slug, false));
      return false;
    }

    if (options?.validationState?.checkedUniqueness && options.validationState.checkedSlug === slug) {
      return options.validationState.valid;
    }

    setValidationState(buildSlugValidationState({ valid: true }, slug, true));
    return true;
  };

  const hydrateBotsStats = useCallback(async (baseBots: BotWithStats[], requestId: number) => {
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();

    const botsWithStats = await Promise.all(
      baseBots.map(async bot => {
        const cachedStats = botStatsCacheByBotId.get(bot.id);
        if (cachedStats && isCacheFresh(cachedStats.fetchedAt, BOT_STATS_CACHE_TTL_MS)) {
          return {
            ...bot,
            ...cachedStats.data
          };
        }

        const [{ data: stores, error: storesError }, { data: lastUsageData }, { data: botUsageStats }, { data: statsData }] = await Promise.all([
          supabase.from('stores').select('*').eq('bot_id', bot.id),
          supabase.from('bot_usage').select('created_at, usage_type').eq('bot_id', bot.id).order('created_at', { ascending: false }).limit(1),
          supabase.from('bot_usage').select('usage_type, count').eq('bot_id', bot.id).gte('date', thirtyDaysAgo.slice(0, 10)),
          supabase.from('daily_stats').select('messages_sent, messages_received').eq('bot_id', bot.id).gte('date', thirtyDaysAgo.slice(0, 10))
        ]);

        if (storesError) {
          console.error(' [Dashboard] Stores query error details:', {
            message: storesError.message,
            details: storesError.details,
            hint: storesError.hint,
            code: storesError.code
          });
        }

        const storeIds = (stores || []).map((store: { id: string }) => store.id);
        const firstStore = stores && stores.length > 0 ? stores[0] : null;
        let totalOrders = 0;
        let totalRevenue = 0;
        let recentOrders: { telegram_user_id: number }[] = [];

        if (storeIds.length > 0) {
          const [{ count }, { data: paidOrders }, { data: recentOrdersData }] = await Promise.all([
            supabase
              .from('orders')
              .select('id', { count: 'exact', head: true })
              .in('store_id', storeIds)
              .in('payment_status', SUCCESS_ORDER_PAYMENT_STATUSES),
            supabase
              .from('orders')
              .select('total_amount')
              .in('store_id', storeIds)
              .in('payment_status', SUCCESS_ORDER_PAYMENT_STATUSES),
            supabase
              .from('orders')
              .select('telegram_user_id')
              .in('store_id', storeIds)
              .in('payment_status', SUCCESS_ORDER_PAYMENT_STATUSES)
              .gte('created_at', thirtyDaysAgo)
          ]);

          totalOrders = count || 0;
          totalRevenue = (paidOrders || []).reduce((sum, order) => sum + Number(order.total_amount || 0), 0);
          recentOrders = (recentOrdersData || []) as { telegram_user_id: number }[];
        }

        const uniqueCustomers = new Set<string>();
        recentOrders.forEach(order => {
          const tgId = order.telegram_user_id ? String(order.telegram_user_id).trim() : '';
          if (tgId) uniqueCustomers.add(`tg:${tgId}`);
        });

        const lastActivityAt = lastUsageData && lastUsageData.length > 0 && lastUsageData[0] ? lastUsageData[0].created_at : null;
        let ordersProcessedCount = 0;
        let productsDeliveredCount = 0;

        if (botUsageStats && botUsageStats.length > 0) {
          ordersProcessedCount = botUsageStats.filter(stat => stat.usage_type === 'order_processed').reduce((sum, stat) => sum + (stat.count || 0), 0);
          productsDeliveredCount = botUsageStats.filter(stat => stat.usage_type === 'product_delivered').reduce((sum, stat) => sum + (stat.count || 0), 0);
        }

        let responseRate = 0;
        if (statsData && statsData.length > 0) {
          const totalSent = statsData.reduce((sum, stat) => sum + (stat.messages_sent || 0), 0);
          const totalReceived = statsData.reduce((sum, stat) => sum + (stat.messages_received || 0), 0);
          responseRate = totalReceived > 0 ? (totalSent / totalReceived) * 100 : 0;
        }

        const logoUrl = firstStore?.logo_url || firstStore?.logoUrl || null;
        const bannerUrl = firstStore?.banner_url || firstStore?.bannerUrl || null;
        const showBanner = firstStore?.show_banner ?? firstStore?.showBanner ?? false;

        const computedStats: BotStatsSnapshot['data'] = {
          last_activity_at: lastActivityAt,
          totalOrders,
          totalRevenue,
          activeUsers: uniqueCustomers.size,
          responseRate: Math.round(responseRate * 10) / 10,
          ordersProcessed: ordersProcessedCount,
          logo_url: logoUrl,
          banner_url: bannerUrl,
          show_banner: showBanner,
          productsDelivered: productsDeliveredCount
        };

        botStatsCacheByBotId.set(bot.id, {
          data: computedStats,
          fetchedAt: Date.now()
        });

        return {
          ...bot,
          ...computedStats
        };
      })
    );

    if (loadRequestIdRef.current !== requestId) {
      return;
    }

    setBots(botsWithStats);

    if (user?.id) {
      botsListCacheByUser.set(user.id, {
        bots: botsWithStats,
        fetchedAt: Date.now()
      });
    }
  }, [supabase, user?.id]);

  const syncBotStatuses = useCallback(async () => {
    if (!user?.id) {
      return;
    }

    const { data: statusRows, error: statusError } = await withTimeout(
      Promise.resolve(
        supabase
          .from('bots')
          .select('id, user_id, name, username, telegram_token, description, status, webhook_url, slug, settings, created_at, updated_at')
          .eq('user_id', user.id)
      ),
      BOT_STATUS_QUERY_TIMEOUT_MS,
      'Request bot status timeout'
    );

    if (statusError || !statusRows) {
      return;
    }

    const normalizedRows = statusRows as BotWithStats[];

    const rowsById = new Map(normalizedRows.map((row) => [row.id, row]));

    setBots((previousBots) => {
      if (previousBots.length === 0 && normalizedRows.length > 0) {
        const seededBots = normalizedRows.map((row) => getBaseBotState(row));

        botsListCacheByUser.set(user.id, {
          bots: seededBots,
          fetchedAt: Date.now()
        });

        return seededBots;
      }

      let hasChanges = false;

      const nextBots = previousBots.map((bot) => {
        const row = rowsById.get(bot.id);
        if (!row) {
          return bot;
        }

        const nextStatus = row.status ?? bot.status;
        const nextWebhookUrl = row.webhook_url ?? bot.webhook_url ?? null;
        const nextUpdatedAt = row.updated_at ?? bot.updated_at;

        if (
          nextStatus === bot.status &&
          nextWebhookUrl === (bot.webhook_url ?? null) &&
          nextUpdatedAt === bot.updated_at
        ) {
          return bot;
        }

        hasChanges = true;
        return {
          ...bot,
          status: nextStatus,
          webhook_url: nextWebhookUrl,
          updated_at: nextUpdatedAt
        };
      });

      if (!hasChanges) {
        return previousBots;
      }

      botsListCacheByUser.set(user.id, {
        bots: nextBots,
        fetchedAt: Date.now()
      });

      return nextBots;
    });
  }, [getBaseBotState, supabase, user?.id]);

  const applyLocalBotStatus = useCallback((botId: string, status: BotWithStats['status']) => {
    setBots((previousBots) => {
      const nextBots = previousBots.map((bot) =>
        bot.id === botId
          ? {
            ...bot,
            status,
            updated_at: new Date().toISOString()
          }
          : bot
      );

      if (user?.id) {
        botsListCacheByUser.set(user.id, {
          bots: nextBots,
          fetchedAt: Date.now()
        });
      }

      return nextBots;
    });
  }, [user?.id]);

  const loadBots = useCallback(async (options?: { background?: boolean }) => {
    if (!user?.id) {
      setLoading(false);
      return;
    }

    const requestId = ++loadRequestIdRef.current;

    try {
      if (!options?.background) {
        setLoading(true);
      }
      setError(null);

      const userId = user.id;

      if (!options?.background) {
        const cachedList = botsListCacheByUser.get(userId);
        if (cachedList && isCacheFresh(cachedList.fetchedAt, BOTS_LIST_CACHE_TTL_MS)) {
          setBots(cachedList.bots);
          setLoading(false);
          return;
        }
      }

      let botsData: BotWithStats[] | null = null;
      let botsError: Error | null = null;

      for (let attempt = 1; attempt <= BOT_LIST_RETRY_ATTEMPTS; attempt += 1) {
        try {
          const { data, error } = await withTimeout(
            Promise.resolve(
              supabase
                .from('bots')
                .select('id, user_id, name, username, telegram_token, description, status, webhook_url, slug, settings, created_at, updated_at')
                .eq('user_id', userId)
                .order('created_at', { ascending: false })
            ),
            BOT_LIST_QUERY_TIMEOUT_MS,
            'Request bot list timeout'
          );

          if (error) {
            throw error;
          }

          botsData = (data || []) as BotWithStats[];
          botsError = null;
          break;
        } catch (error) {
          botsError = error instanceof Error ? error : new Error(getErrorMessage(error) || 'Request bot list failed');

          if (attempt < BOT_LIST_RETRY_ATTEMPTS && isRetryableListError(error)) {
            await wait(BOT_LIST_RETRY_BASE_DELAY_MS * attempt);
            continue;
          }

          break;
        }
      }

      if (botsError) {
        throw botsError;
      }

      const baseBots = (botsData || []).map((bot) => getBaseBotState(bot));
      setBots(baseBots);

      botsListCacheByUser.set(userId, {
        bots: baseBots,
        fetchedAt: Date.now()
      });

      if (listRecoveryRetryRef.current) {
        clearTimeout(listRecoveryRetryRef.current);
        listRecoveryRetryRef.current = null;
      }

      if (!options?.background) {
        setLoading(false);
      }

      void hydrateBotsStats(baseBots, requestId);
    } catch (err) {
      const userId = user.id;
      const cachedList = botsListCacheByUser.get(userId);
      const readableError = toReadableListError(err);
      const retryableError = isRetryableListError(err);

      if (cachedList) {
        setBots(cachedList.bots);
        if (!options?.background) {
          setLoading(false);
        }
        if (!options?.background) {
          setError(null);
          if (retryableError) {
            toast.warning('Koneksi lambat, menampilkan data bot terakhir.', { duration: 3500 });
          }
        }

        if (retryableError && !listRecoveryRetryRef.current) {
          listRecoveryRetryRef.current = setTimeout(() => {
            listRecoveryRetryRef.current = null;
            void loadBots({ background: true });
          }, BOT_LIST_RECOVERY_RETRY_DELAY_MS);
        }
        return;
      }

      setError(readableError);
      if (!options?.background) {
        setLoading(false);
      }

      if (retryableError && !listRecoveryRetryRef.current) {
        listRecoveryRetryRef.current = setTimeout(() => {
          listRecoveryRetryRef.current = null;
          void loadBots({ background: true });
        }, BOT_LIST_RECOVERY_RETRY_DELAY_MS);
      }
    }
  }, [getBaseBotState, hydrateBotsStats, supabase, user?.id]);

  useEffect(() => {
    return () => {
      if (listRecoveryRetryRef.current) {
        clearTimeout(listRecoveryRetryRef.current);
        listRecoveryRetryRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!user?.id) {
      return;
    }

    const syncNow = () => {
      void syncBotStatuses();
    };

    syncNow();
    const pollTimer = window.setInterval(syncNow, BOT_STATUS_POLL_INTERVAL_MS);

    return () => {
      window.clearInterval(pollTimer);
    };
  }, [syncBotStatuses, user?.id]);

  const handleAddBot = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setError(null);

    try {
      if (!canCreateBot) {
        setError(`limit_reached:bot:${effectiveBotLimit}:${effectiveBotCurrent}`);
        setIsSubmitting(false);
        return;
      }

      const usernameValidation = validateUsername(formData.username);
      if (!usernameValidation.valid) {
        setError(usernameValidation.error || 'Username tidak valid');
        setIsSubmitting(false);
        return;
      }

      const tokenValidation = validateBotToken(formData.telegram_token);
      if (!tokenValidation.valid) {
        setError(tokenValidation.error || 'Token tidak valid');
        setIsSubmitting(false);
        return;
      }

      const sanitizedName = sanitizeName(formData.name);
      const sanitizedDescription = formData.description ? sanitizeDescription(formData.description) : null;
      const sanitizedUsername = usernameValidation.sanitized!;

      if (!sanitizedName) {
        setError('Nama bot tidak boleh kosong');
        setIsSubmitting(false);
        return;
      }

      if (!user?.id) {
        throw new Error('User tidak terautentikasi');
      }


      const slugFormatValidation = validateSlugFormat(formData.slug);
      if (!slugFormatValidation.valid) {
        setError(slugFormatValidation.message || 'Slug tidak valid');
        setIsSubmitting(false);
        return;
      }

      const isSlugUnique = await validateSlugWithUniqueness(formData.slug, {
        validationState: addSlugValidation,
        setValidationState: setAddSlugValidation,
        setCheckingState: setIsCheckingAddSlug
      });
      if (!isSlugUnique) {
        setError('Slug sudah digunakan. Pilih slug yang berbeda.');
        setIsSubmitting(false);
        return;
      }

      const createResponse = await fetch(withAppBasePath('/api/dashboard/bots'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          name: sanitizedName,
          username: sanitizedUsername,
          telegram_token: formData.telegram_token,
          description: sanitizedDescription,
          slug: formData.slug
        })
      });

      const createResult = (await createResponse.json()) as {
        success: boolean;
        error?: string;
        warning?: string;
        bot?: BotWithStats;
        store?: { id: string } | null;
      };

      if (!createResponse.ok || !createResult.success || !createResult.bot) {
        throw new Error(createResult.error || 'Gagal membuat bot. Silakan coba lagi.');
      }

      const newBot = createResult.bot;
      if (!newBot) {
        throw new Error('Gagal membuat bot. Silakan coba lagi.');
      }

      const optimisticBot = getBaseBotState({
        id: newBot.id,
        user_id: user.id,
        name: sanitizedName,
        slug: formData.slug,
        username: sanitizedUsername,
        telegram_token: formData.telegram_token,
        description: sanitizedDescription,
        status: 'inactive',
        webhook_url: null,
        settings: {},
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      } as BotWithStats);

      setBots(prev => [optimisticBot, ...prev.filter(bot => bot.id !== optimisticBot.id)]);
      setFormData({ name: '', username: '', telegram_token: '', description: '', slug: '' });
      clearImagePreviews();
      resetAddSlugValidationState();
      setShowAddModal(false);

      toast.success('Bot berhasil dibuat!', {
        description: 'Sedang setup webhook dan store di background...',
        duration: 3000
      });

      setupWebhookMutation.mutate({ token: newBot.telegram_token });
      void refetchSubscription();

      (async () => {
        try {
          if (createResult.warning) {
            toast.warning(createResult.warning, {
              duration: 5000
            });
          }

          if (createResult.store && (logoFile || bannerFile)) {
            try {
              await uploadStoreImages(createResult.store.id);
              logger.dev('[Bot] Store images uploaded');
            } catch (uploadError) {
              console.error(' [Bot] Image upload error:', uploadError);
              toast.warning('Gagal upload gambar store', {
                description: 'Store berhasil dibuat tanpa gambar',
                duration: 4000
              });
            }
          }

          if (createResult.store) {
            logger.dev('[Bot] Store created successfully:', createResult.store.id);
          }

          await loadBots({ background: true });
        } catch (e) {
          console.error(' [Bot] Background store creation error:', e);
          toast.error('Gagal membuat store', {
            description: e instanceof Error ? e.message : 'Unknown error',
            duration: 5000
          });
        }
      })();
    } catch (err) {
      console.error(' [Add Bot] Error:', err);

      let errorMessage = 'Terjadi kesalahan saat menambahkan bot. Silakan coba lagi.';

      if (err instanceof Error) {
        errorMessage = err.message;
        setError(err.message);
      } else if (typeof err === 'object' && err !== null && 'message' in err) {
        const errorWithMessage = err as { message?: unknown };
        errorMessage = String(errorWithMessage.message ?? errorMessage);
        setError(errorMessage);
      } else {
        setError(errorMessage);
      }

      toast.error(errorMessage, {
        duration: 5000,
        position: 'top-right'
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const toggleBotStatus = async (botId: string) => {
    if (statusUpdatingByBotId[botId]) {
      return;
    }

    let previousStatus: BotWithStats['status'] | null = null;

    setStatusUpdatingByBotId((previous) => ({
      ...previous,
      [botId]: true
    }));

    try {
      const bot = bots.find(b => b.id === botId);
      if (!bot) return;

      previousStatus = bot.status;
      const newStatus = bot.status === 'active' ? 'inactive' : 'active';

      if (newStatus === 'active') {
        if (!user?.id) throw new Error('User tidak terautentikasi');

        const trialStatus = await checkTrialExpiryMutation.mutateAsync(user.id);

        if (trialStatus.expired) {
          if (trialStatus.action === 'upgrade_required' || trialStatus.action === 'deactivate_other') {
            const errorMsg = `Tidak dapat mengaktifkan bot: ${trialStatus.reason}`;
            setError(errorMsg);
            toast.error(errorMsg, {
              description: 'Nonaktifkan bot lain terlebih dahulu atau upgrade plan Anda.',
              duration: 5000
            });
          } else {
            const errorMsg = `${trialStatus.reason}`;
            setError(errorMsg);
            toast.error('Upgrade Diperlukan', {
              description: errorMsg,
              duration: 5000
            });
          }
          return;
        }
      }

      loadRequestIdRef.current += 1;
      applyLocalBotStatus(botId, newStatus);

      const { error } = await withTimeout(
        Promise.resolve(
          supabase
            .from('bots')
            .update({ status: newStatus, updated_at: new Date().toISOString() })
            .eq('id', botId)
        ),
        BOT_STATUS_UPDATE_TIMEOUT_MS,
        'Update bot status timeout'
      );

      if (error) throw error;

      if (newStatus === 'active' && !bot.webhook_url) {
        try {
          await setupWebhookMutation.mutateAsync({ token: bot.telegram_token });
          toast.success('Bot Diaktifkan', {
            description: 'Bot berhasil diaktifkan dan webhook telah disetup.',
            duration: 3000
          });
        } catch {
          toast.warning('Bot Diaktifkan', {
            description: 'Bot aktif, namun webhook setup gagal. Silakan setup manual.',
            duration: 4000
          });
        }
      } else if (newStatus === 'active') {
        toast.success('Bot Diaktifkan', {
          description: 'Bot berhasil diaktifkan.',
          duration: 3000
        });
      }

      if (newStatus === 'inactive') {
        try {
          await removeWebhookMutation.mutateAsync({ token: bot.telegram_token });
          toast.info('Bot Dinonaktifkan', {
            description: 'Bot dan webhook telah dinonaktifkan untuk keamanan.',
            duration: 3000
          });
        } catch {
          toast.warning('Bot Dinonaktifkan', {
            description: 'Bot dinonaktifkan, namun webhook removal gagal.',
            duration: 4000
          });
        }
      }

      await syncBotStatuses();
    } catch (err) {
      if (previousStatus) {
        loadRequestIdRef.current += 1;
        applyLocalBotStatus(botId, previousStatus);
      }

      const errorMsg = err instanceof Error ? err.message : 'Gagal mengubah status bot';
      setError(errorMsg);
      toast.error('Error', {
        description: errorMsg,
        duration: 4000
      });
    } finally {
      setStatusUpdatingByBotId((previous) => {
        const next = { ...previous };
        delete next[botId];
        return next;
      });
    }
  };

  const startPollingMode = async (token: string) => {
    try {
      const result = await startPollingMutation.mutateAsync({ token });

      if (result.already_running) {
        setError(null);
      } else if (result.is_starting) {
        setError(null);
      } else {
        setError(null);
      }

      await loadBots({ background: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memulai polling mode');
    }
  };

  const copyToken = async (token: string) => {
    try {
      await navigator.clipboard.writeText(token);
      setCopySuccess('Token berhasil disalin!');
      setTimeout(() => setCopySuccess(null), 3000);
    } catch (_err) {
      setCopySuccess('Gagal menyalin token');
      setTimeout(() => setCopySuccess(null), 3000);
    }
  };

  const openEditModal = (bot: BotWithStats) => {
    setSelectedBot(bot);
    setEditFormData({
      id: bot.id,
      name: bot.name,
      username: bot.username,
      description: bot.description || '',
      webhook_url: bot.webhook_url || '',
      slug: (bot as BotWithOptionalSlug).slug || ''
    });
    setEditSlugValidation({ valid: true, checkedSlug: (bot as { slug?: string }).slug || '', checkedUniqueness: false });
    setLogoPreview(bot.logo_url || null);
    setBannerPreview(bot.banner_url || null);
    setShowEditModal(true);
  };

  const handleEditBot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBot) return;

    setIsSubmitting(true);
    setError(null);

    try {
      const usernameValidation = validateUsername(editFormData.username);
      if (!usernameValidation.valid) {
        setError(usernameValidation.error || 'Username tidak valid');
        setIsSubmitting(false);
        return;
      }

      if (editFormData.webhook_url) {
        const urlValidation = validateUrl(editFormData.webhook_url);
        if (!urlValidation.valid) {
          setError(urlValidation.error || 'URL webhook tidak valid');
          setIsSubmitting(false);
          return;
        }
      }

      const sanitizedName = sanitizeName(editFormData.name);
      const sanitizedDescription = editFormData.description ? sanitizeDescription(editFormData.description) : null;
      const sanitizedUsername = usernameValidation.sanitized!;

      if (!sanitizedName) {
        setError('Nama bot tidak boleh kosong');
        setIsSubmitting(false);
        return;
      }

      const slugFormatValidation = validateSlugFormat(editFormData.slug);
      if (!slugFormatValidation.valid) {
        setError(slugFormatValidation.message || 'Slug tidak valid');
        setIsSubmitting(false);
        return;
      }

      const isSlugUnique = await validateSlugWithUniqueness(editFormData.slug, {
        excludeBotId: editFormData.id,
        validationState: editSlugValidation,
        setValidationState: setEditSlugValidation,
        setCheckingState: setIsCheckingEditSlug
      });
      if (!isSlugUnique) {
        setError('Slug sudah digunakan. Pilih slug yang berbeda.');
        setIsSubmitting(false);
        return;
      }

      const { error } = await supabase
        .from('bots')
        .update({
          name: sanitizedName,
          slug: editFormData.slug,
          username: sanitizedUsername,
          description: sanitizedDescription,
          webhook_url: editFormData.webhook_url || null,
          updated_at: new Date().toISOString()
        })
        .eq('id', editFormData.id);

      if (error) {
        console.error(' [Edit Bot] Update error:', error);

        if (error.code === '23505') {
          if (error.message.includes('slug') || error.message.includes('idx_bots_slug')) {
            throw new Error('Slug sudah digunakan oleh bot lain. Pilih slug yang berbeda.');
          } else if (error.message.includes('username')) {
            throw new Error('Username bot sudah digunakan. Gunakan username yang berbeda.');
          } else {
            throw new Error('Data sudah ada. Periksa username dan slug bot Anda.');
          }
        }

        throw error;
      }

      try {
        const { error: storeUpdateError } = await supabase
          .from('stores')
          .update({
            name: sanitizedName,
            description: sanitizedDescription,
            show_banner: selectedBot.show_banner ?? false,
            updated_at: new Date().toISOString()
          })
          .eq('bot_id', selectedBot.id);

        if (storeUpdateError) {
          console.warn('Failed to update store:', storeUpdateError);
        } else {
        }
      } catch (storeError) {
        console.warn('Store update error:', storeError);
      }

      if (logoFile || bannerFile) {
        try {
          const { data: store, error: storeError } = await supabase.from('stores').select('id').eq('bot_id', selectedBot.id).single();

          if (!storeError && store) {
            await uploadStoreImages(store.id);
          }
        } catch (uploadError) {
          console.error('Image upload error:', uploadError);
          setError(`Bot berhasil diupdate, tapi gagal upload gambar: ${uploadError instanceof Error ? uploadError.message : 'Unknown error'}`);
        }
      }

      await loadBots({ background: true });

      clearImagePreviews();
      setShowEditModal(false);
      setSelectedBot(null);
      resetEditSlugValidationState();
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Gagal mengupdate bot';
      setError(errorMessage);

      toast.error(errorMessage, {
        duration: 5000,
        position: 'top-right'
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const openDeleteModal = (bot: BotWithStats) => {
    setSelectedBot(bot);
    setShowDeleteModal(true);
  };

  const handleDeleteBot = async () => {
    if (!selectedBot) return;

    setIsSubmitting(true);
    setError(null);

    try {
      const { error } = await supabase.from('bots').delete().eq('id', selectedBot.id);

      if (error) throw error;

      setBots(prev => prev.filter(bot => bot.id !== selectedBot.id));
      setShowDeleteModal(false);
      setSelectedBot(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus bot');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleImageUpload = async (file: File, imageType: 'logo' | 'banner') => {
    if (!selectedBot) return;

    setUploadingImage(true);
    setError(null);

    try {
      const { data: store, error: storeError } = await supabase.from('stores').select('id').eq('bot_id', selectedBot.id).single();

      if (storeError || !store) {
        throw new Error('Store not found for this bot');
      }

      await uploadImageMutation.mutateAsync({
        file,
        storeId: store.id,
        imageType
      });

      await loadBots({ background: true });
      setShowImageUploadModal(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal upload gambar');
    } finally {
      setUploadingImage(false);
    }
  };

  const handleRemoveImage = async (imageType: 'logo' | 'banner') => {
    if (!selectedBot) return;

    setUploadingImage(true);
    setError(null);

    try {
      const { data: store, error: storeError } = await supabase.from('stores').select('id').eq('bot_id', selectedBot.id).single();

      if (storeError || !store) {
        throw new Error('Store not found for this bot');
      }

      await deleteImageMutation.mutateAsync({
        storeId: store.id,
        imageType
      });

      await loadBots({ background: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal hapus gambar');
    } finally {
      setUploadingImage(false);
    }
  };

  const handleFileSelect = (file: File, type: 'logo' | 'banner') => {
    const allowedTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    if (!allowedTypes.includes(file.type)) {
      setError('Format file tidak didukung. Gunakan JPEG, PNG, atau WebP.');
      return;
    }

    const maxSize = 5 * 1024 * 1024;
    if (file.size > maxSize) {
      setError('Ukuran file terlalu besar. Maksimal 5MB.');
      return;
    }

    const previewUrl = URL.createObjectURL(file);

    if (type === 'logo') {
      setLogoFile(file);
      setLogoPreview(previewUrl);
    } else {
      setBannerFile(file);
      setBannerPreview(previewUrl);
    }

    setError(null);
  };

  const clearImagePreviews = () => {
    if (logoPreview) URL.revokeObjectURL(logoPreview);
    if (bannerPreview) URL.revokeObjectURL(bannerPreview);
    setLogoPreview(null);
    setBannerPreview(null);
    setLogoFile(null);
    setBannerFile(null);
  };

  const uploadStoreImages = async (storeId: string) => {
    const uploadPromises = [];

    if (logoFile) {
      uploadPromises.push(
        uploadImageMutation.mutateAsync({
          file: logoFile,
          storeId,
          imageType: 'logo'
        })
      );
    }

    if (bannerFile) {
      uploadPromises.push(
        uploadImageMutation.mutateAsync({
          file: bannerFile,
          storeId,
          imageType: 'banner'
        })
      );
    }

    if (uploadPromises.length > 0) {
      await Promise.all(uploadPromises);
    }
  };

  useEffect(() => {
    loadBots();
  }, [loadBots]);

  useEffect(() => {
    const handleUpgradeModal = (event: Event) => {
      const customEvent = event as CustomEvent<{ targetPlan?: 'basic' | 'pro' }>;
      const targetPlan = customEvent.detail?.targetPlan || 'pro';
      setUpgradeTarget(targetPlan);
      setShowUpgradeModal(true);
    };

    window.addEventListener('openUpgradeModal', handleUpgradeModal);

    return () => {
      window.removeEventListener('openUpgradeModal', handleUpgradeModal);
    };
  }, []);

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'active':
        return 'bg-green-100 text-green-800 border-green-200';
      case 'inactive':
        return 'bg-gray-100 text-gray-800 border-gray-200';
      case 'error':
        return 'bg-red-100 text-red-800 border-red-200';
      default:
        return 'bg-gray-100 text-gray-800 border-gray-200';
    }
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'active':
        return <Power className="w-3 h-3" />;
      case 'inactive':
        return <PowerOff className="w-3 h-3" />;
      case 'error':
        return <Activity className="w-3 h-3" />;
      default:
        return <PowerOff className="w-3 h-3" />;
    }
  };

  if (loading) {
    return (
      <div className="p-6 space-y-6">
        <div className="flex items-center justify-center min-h-64">
          <Loader2 className="w-8 h-8 text-blue-400 animate-spin" />
          <span className="ml-3 text-white">Memuat data bot...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 space-y-4 sm:space-y-6 overflow-x-hidden">

      {error && (() => {
        const limitMatch = error.match(/^limit_reached:(.+):(\d+):(\d+)$/);
        if (limitMatch) {
          return (
            <SubscriptionErrorMessage
              type="limit_reached"
              feature={limitMatch[1]}
              limit={parseInt(limitMatch[2])}
              current={parseInt(limitMatch[3])}
            />
          );
        }
        return <div className="bg-red-500/20 border border-red-500/30 rounded-xl p-3 sm:p-4 text-red-300 text-sm sm:text-base">{error}</div>;
      })()}


      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 sm:gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white">Bot Management</h1>
          <p className="text-white/70 mt-1 text-sm sm:text-base">Kelola semua bot Telegram untuk toko digital Anda</p>
        </div>

        <div className="flex flex-col sm:flex-row gap-2 sm:gap-3 w-full sm:w-auto items-stretch">
          <button type="button" onClick={() => setShowTutorialModal(true)} className="bg-slate-700/60 hover:bg-slate-700/80 text-white px-4 sm:px-5 py-2.5 sm:py-3 rounded-xl font-semibold flex items-center gap-2 transition-all duration-300 shadow text-sm sm:text-base touch-target w-full sm:w-auto justify-center">
            <HelpCircle className="w-4 h-4 sm:w-5 sm:h-5" />
            <span>Tutorial</span>
          </button>


          {shouldShowSubscriptionRefresh && (
            <button
              type="button"
              onClick={async () => {
                toast.loading('Refreshing subscription...', { id: 'refresh-sub' });
                await refetchSubscription();
                toast.success('Subscription refreshed!', { id: 'refresh-sub' });
              }}
              className="bg-yellow-600/60 hover:bg-yellow-600/80 text-white px-4 sm:px-5 py-2.5 sm:py-3 rounded-xl font-semibold flex items-center gap-2 transition-all duration-300 shadow text-sm sm:text-base touch-target w-full sm:w-auto justify-center"
              title="Refresh subscription status if it seems incorrect">
              <RefreshCw className="w-4 h-4 sm:w-5 sm:h-5" />
              <span className="hidden sm:inline">Refresh</span>
            </button>
          )}

          {canCreateBot ? (
            <button
              type="button"
              onClick={() => {
                resetAddModalState();
                setShowAddModal(true);
              }}
              className="bg-gradient-to-r from-blue-500 to-blue-600 hover:from-blue-600 hover:to-blue-700 text-white px-4 sm:px-6 py-2.5 sm:py-3 rounded-xl font-semibold flex items-center gap-2 transition-all duration-300 shadow-lg text-sm sm:text-base touch-target w-full sm:w-auto justify-center">
              <Plus className="w-4 h-4 sm:w-5 sm:h-5" />
              <span className="hidden sm:inline">Tambah Bot Baru</span>
              <span className="sm:hidden">Tambah Bot</span>
            </button>
          ) : (
            <div className="flex flex-col gap-2 w-full sm:w-auto">
              <button type="button" disabled className="bg-gray-600 text-gray-400 px-4 sm:px-6 py-2.5 sm:py-3 rounded-xl font-semibold flex items-center gap-2 cursor-not-allowed text-sm sm:text-base touch-target w-full sm:w-auto justify-center">
                <Lock className="w-4 h-4 sm:w-5 sm:h-5" />
                {botLimits.limit === 0 ? (
                  <>
                    <span className="hidden sm:inline">Subscription Tidak Aktif</span>
                    <span className="sm:hidden">No Subscription</span>
                  </>
                ) : (
                  <>
                    <span className="hidden sm:inline">Limit Bot Tercapai</span>
                    <span className="sm:hidden">Limit Tercapai</span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      </div>


      {showAddModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 z-50">
          <div className="bg-slate-800 rounded-xl sm:rounded-2xl border border-slate-600/50 p-4 sm:p-6 w-full max-w-md max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-xl font-bold text-white">Tambah Bot Baru</h2>
              <button
                onClick={() => {
                  setShowAddModal(false);
                  resetAddModalState();
                }}
                className="p-2 text-gray-400 hover:text-white hover:bg-white/10 rounded-lg transition-colors"
                title="Tutup modal">
                <X className="w-5 h-5" />
              </button>
            </div>


            {error && (
              <div className="mb-4 p-4 bg-red-500/10 border border-red-500/50 rounded-lg">
                <p className="text-red-400 text-sm">{error}</p>
              </div>
            )}

            <form onSubmit={handleAddBot} className="space-y-4">

              <div>
                <label className="block text-white/80 text-sm font-medium mb-2">Logo Toko (Optional)</label>
                <div className="flex items-center gap-3">
                  <div className="w-16 h-16 bg-slate-700/50 rounded-lg flex items-center justify-center overflow-hidden flex-shrink-0">{logoPreview ? <Image width={64} height={64} src={logoPreview} alt="Logo preview" className="w-full h-full object-cover" /> : <ImageIcon className="w-8 h-8 text-slate-400" />}</div>
                  <div className="flex-1">
                    <label className="cursor-pointer">
                      <input
                        type="file"
                        accept="image/jpeg,image/jpg,image/png,image/webp"
                        onChange={e => {
                          const file = e.target.files?.[0];
                          if (file) handleFileSelect(file, 'logo');
                        }}
                        className="hidden"
                      />
                      <div className="bg-blue-500/20 hover:bg-blue-500/30 text-blue-400 px-3 py-2 rounded-lg text-sm font-medium transition-colors inline-flex items-center gap-2">
                        <Upload className="w-4 h-4" />
                        Pilih Logo
                      </div>
                    </label>
                    <p className="text-white/50 text-xs mt-1">512x512px • Max 5MB</p>
                  </div>
                </div>
              </div>


              <div>
                <label className="block text-white/80 text-sm font-medium mb-2">Banner Toko (Optional)</label>
                <div className="space-y-2">
                  <div className="w-full h-24 bg-slate-700/50 rounded-lg flex items-center justify-center overflow-hidden">{bannerPreview ? <Image width={1920} height={400} src={bannerPreview} alt="Banner preview" className="w-full h-full object-contain" /> : <ImageIcon className="w-8 h-8 text-slate-400" />}</div>
                  <label className="cursor-pointer">
                    <input
                      type="file"
                      accept="image/jpeg,image/jpg,image/png,image/webp"
                      onChange={e => {
                        const file = e.target.files?.[0];
                        if (file) handleFileSelect(file, 'banner');
                      }}
                      className="hidden"
                    />
                    <div className="bg-blue-500/20 hover:bg-blue-500/30 text-blue-400 px-3 py-2 rounded-lg text-sm font-medium transition-colors inline-flex items-center gap-2 w-full justify-center">
                      <Upload className="w-4 h-4" />
                      Pilih Banner
                    </div>
                  </label>
                  <p className="text-white/50 text-xs">1920x400px • Max 5MB</p>
                </div>
              </div>
              <div>
                <label className="block text-white/80 text-sm font-medium mb-2">Nama Bot</label>
                <input type="text" value={formData.name} onChange={e => setFormData(prev => ({ ...prev, name: e.target.value }))} className="w-full bg-slate-700/50 border border-slate-600/50 rounded-lg px-4 py-3 text-white placeholder-white/50 focus:outline-none focus:ring-2 focus:ring-blue-500/50" placeholder="Masukkan nama bot" required />
              </div>

              <div>
                <label className="block text-white/80 text-sm font-medium mb-2">Username Bot</label>
                <input type="text" value={formData.username} onChange={e => setFormData(prev => ({ ...prev, username: e.target.value }))} className="w-full bg-slate-700/50 border border-slate-600/50 rounded-lg px-4 py-3 text-white placeholder-white/50 focus:outline-none focus:ring-2 focus:ring-blue-500/50" placeholder="@username_bot" required />
              </div>

              <div>
                <label className="block text-white/80 text-sm font-medium mb-2">Token Bot</label>
                <input type="password" value={formData.telegram_token} onChange={e => setFormData(prev => ({ ...prev, telegram_token: e.target.value }))} className="w-full bg-slate-700/50 border border-slate-600/50 rounded-lg px-4 py-3 text-white placeholder-white/50 focus:outline-none focus:ring-2 focus:ring-blue-500/50" placeholder="123456:ABC-DEF1234ghIkl-zyx57W2v1u123ew11" required />
              </div>

              <div>
                <label className="block text-white/80 text-sm font-medium mb-2">Deskripsi (Optional)</label>
                <textarea value={formData.description} onChange={e => setFormData(prev => ({ ...prev, description: e.target.value }))} className="w-full bg-slate-700/50 border border-slate-600/50 rounded-lg px-4 py-3 text-white placeholder-white/50 focus:outline-none focus:ring-2 focus:ring-blue-500/50 h-20 resize-none" placeholder="Deskripsi singkat tentang bot" />
              </div>


              <div>
                <label className="block text-white/80 text-sm font-medium mb-2">
                  Slug URL (Wajib) <span className="text-blue-400">*</span>
                </label>
                <div className="space-y-2">
                  <div className="relative">
                    <input
                      type="text"
                      value={formData.slug}
                      onChange={e => {
                        const newSlug = normalizeSlugInput(e.target.value);
                        setFormData(prev => ({ ...prev, slug: newSlug }));
                        setAddSlugValidation(buildSlugValidationState(validateSlugFormat(newSlug), newSlug, false));
                      }}
                      onBlur={async () => {
                        if (formData.slug.trim().length >= 3) {
                          await validateSlugWithUniqueness(formData.slug, {
                            validationState: addSlugValidation,
                            setValidationState: setAddSlugValidation,
                            setCheckingState: setIsCheckingAddSlug
                          });
                        }
                      }}
                      className={`w-full bg-slate-700/50 border ${formData.slug && !addSlugValidation.valid ? 'border-red-500/50' : formData.slug && addSlugValidation.valid ? 'border-green-500/50' : 'border-slate-600/50'} rounded-lg px-4 py-3 pr-10 text-white placeholder-white/50 focus:outline-none focus:ring-2 focus:ring-blue-500/50`}
                      placeholder="toko-saya"
                      required
                    />
                    {isCheckingAddSlug && (
                      <div className="absolute right-3 top-1/2 -translate-y-1/2">
                        <Loader2 className="w-4 h-4 animate-spin text-blue-400" />
                      </div>
                    )}
                    {!isCheckingAddSlug && formData.slug && addSlugValidation.checkedUniqueness && addSlugValidation.valid && (
                      <div className="absolute right-3 top-1/2 -translate-y-1/2">
                        <CheckCircle2 className="w-4 h-4 text-green-400" />
                      </div>
                    )}
                    {!isCheckingAddSlug && formData.slug && !addSlugValidation.valid && (
                      <div className="absolute right-3 top-1/2 -translate-y-1/2">
                        <XCircle className="w-4 h-4 text-red-400" />
                      </div>
                    )}
                  </div>

                  {formData.slug && !addSlugValidation.valid && addSlugValidation.message && <p className="text-red-400 text-xs">{addSlugValidation.message}</p>}

                  <div className="bg-blue-500/10 border border-blue-500/30 rounded-lg p-3 space-y-1">
                    <p className="text-blue-300 text-xs font-medium flex items-center gap-1">
                      <ExternalLink className="w-3 h-3" />
                      URL Toko Anda:
                    </p>
                    <p className="text-white/70 text-xs font-mono break-all">{formData.slug ? `${window.location.origin}/store/${formData.slug}` : 'domain.com/store/slug-anda'}</p>
                  </div>

                  <p className="text-white/50 text-xs">
                    • Minimal 3, maksimal 50 karakter
                    <br />
                    • Gunakan huruf kecil (a-z), angka (0-9), dan dash (-)
                    <br />• Slug untuk menaikkan SEO dan branding toko Anda
                  </p>

                  {formData.name && !formData.slug && (
                    <button
                      type="button"
                      onClick={() => {
                        const suggestedSlug = generateSlug(formData.name);
                        setFormData(prev => ({ ...prev, slug: suggestedSlug }));
                        setAddSlugValidation(buildSlugValidationState(validateSlugFormat(suggestedSlug), suggestedSlug, false));
                      }}
                      className="text-blue-400 hover:text-blue-300 text-xs underline">
                      Auto-generate dari nama bot ({generateSlug(formData.name)})
                    </button>
                  )}
                </div>
              </div>

              <div className="flex gap-3 pt-4">
                <button
                  type="button"
                  onClick={() => {
                    setShowAddModal(false);
                    resetAddModalState();
                  }}
                  className="flex-1 bg-slate-600/50 hover:bg-slate-600/70 text-white py-3 rounded-lg font-medium transition-colors">
                  Batal
                </button>
                <button type="submit" disabled={isSubmitting} className="flex-1 bg-gradient-to-r from-blue-500 to-blue-600 hover:from-blue-600 hover:to-blue-700 disabled:opacity-50 disabled:cursor-not-allowed text-white py-3 rounded-lg font-medium transition-all flex items-center justify-center gap-2">
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Menyimpan...
                    </>
                  ) : (
                    'Tambah Bot'
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}


      {isOnTrial && daysUntilTrialEnd <= 3 && (
        <div className="bg-gradient-to-r from-red-900/40 to-orange-900/40 border border-red-500/30 rounded-xl p-4 sm:p-6 mb-6 backdrop-blur-sm">
          <div className="flex flex-col sm:flex-row items-start gap-3 sm:gap-4">
            <div className="flex items-start gap-3 flex-1">
              <AlertTriangle className="w-5 h-5 sm:w-6 sm:h-6 text-red-400 flex-shrink-0 mt-0.5" />
              <div className="flex-1">
                <h3 className="text-red-400 font-semibold">Trial Akan Berakhir!</h3>
                <p className="text-red-300/80 text-sm">
                  Trial Anda akan berakhir dalam {daysUntilTrialEnd} hari. Setelah trial berakhir, akun akan otomatis downgrade ke Free Plan dan semua bot akan dinonaktifkan.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                const upgradeEvent = new CustomEvent('openUpgradeModal', {
                  detail: { targetPlan: 'pro' }
                });
                window.dispatchEvent(upgradeEvent);
              }}
              className="bg-red-500 hover:bg-red-600 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors w-full sm:w-auto text-center flex-shrink-0">
              Upgrade Sekarang
            </button>
          </div>
        </div>
      )}


      {isApproachingBotLimit && (
        <div className="bg-orange-500/10 border border-orange-500/30 rounded-2xl p-4 mb-6">
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3">
            <div className="flex items-center gap-3 flex-1">
              <AlertTriangle className="w-5 h-5 text-orange-400 flex-shrink-0" />
              <div className="flex-1">
                <h3 className="text-orange-400 font-semibold">Mendekati Limit Bot</h3>
                <p className="text-orange-300/80 text-sm">
                  Anda telah menggunakan {effectiveBotCurrent} dari {effectiveBotLimit} bot yang tersedia di plan {planName}.{isOnTrial && ` Trial berakhir dalam ${daysUntilTrialEnd} hari.`}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                const upgradeEvent = new CustomEvent('openUpgradeModal', {
                  detail: { targetPlan: 'pro' }
                });
                window.dispatchEvent(upgradeEvent);
              }}
              className="bg-orange-500 hover:bg-orange-600 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors w-full sm:w-auto text-center flex-shrink-0">
              Upgrade Sekarang
            </button>
          </div>
        </div>
      )}


      <div className="space-y-4">

        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">

          <div className="bg-slate-700/40 backdrop-blur-sm border border-slate-600/50 rounded-xl p-3 sm:p-4">
            <div className="flex items-center gap-2 mb-2 sm:mb-3">
              <div className="p-1.5 sm:p-2 bg-green-500/20 border border-green-500/30 rounded-lg flex-shrink-0">
                <Power className="w-4 h-4 sm:w-5 sm:h-5 text-green-400" />
              </div>
              <h3 className="text-white font-semibold text-xs sm:text-sm">Active Bots</h3>
            </div>
            <div className="text-xl sm:text-2xl font-bold text-white">{dashboardSummary.activeBotsCount}</div>
            <div className="text-green-400 text-xs mt-1">dari total {bots.length} bot</div>
          </div>


          <div className="bg-slate-700/40 backdrop-blur-sm border border-slate-600/50 rounded-xl p-3 sm:p-4">
            <div className="flex items-center gap-2 mb-2 sm:mb-3">
              <div className={`p-1.5 sm:p-2 rounded-lg flex-shrink-0 ${isApproachingBotLimit ? 'bg-orange-500/20 border border-orange-500/30' : 'bg-blue-500/20 border border-blue-500/30'}`}>
                {isProPlan ? <Crown className="w-4 h-4 sm:w-5 sm:h-5 text-yellow-400" /> : <Lock className={`w-4 h-4 sm:w-5 sm:h-5 ${isApproachingBotLimit ? 'text-orange-400' : 'text-blue-400'}`} />}
              </div>
              <h3 className="text-white font-semibold text-xs sm:text-sm">Bot Limits</h3>
            </div>
            <div className="text-xl sm:text-2xl font-bold text-white">
              {effectiveBotCurrent}/{effectiveBotLimit === -1 ? '∞' : effectiveBotLimit}
            </div>
            <div className={`text-xs mt-1 ${isApproachingBotLimit ? 'text-orange-400' : 'text-blue-400'}`}>{effectiveBotPercentage}% digunakan</div>
            {effectiveBotLimit !== -1 && (
              <div className="w-full bg-slate-600 rounded-full h-1.5 mt-2">
                <div className={`h-1.5 rounded-full transition-all duration-300 ${isApproachingBotLimit ? 'bg-orange-400' : 'bg-blue-400'}`} style={{ width: `${Math.min(effectiveBotPercentage, 100)}%` }} />
              </div>
            )}
          </div>


          <div className="bg-slate-700/40 backdrop-blur-sm border border-slate-600/50 rounded-xl p-3 sm:p-4">
            <div className="flex items-center gap-2 mb-2 sm:mb-3">
              <div className="p-1.5 sm:p-2 bg-blue-500/20 border border-blue-500/30 rounded-lg flex-shrink-0">
                <TrendingUp className="w-4 h-4 sm:w-5 sm:h-5 text-blue-400" />
              </div>
              <h3 className="text-white font-semibold text-xs sm:text-sm">Total Revenue</h3>
            </div>
            <div className="text-xl sm:text-2xl font-bold text-white truncate">{formatCurrency(dashboardSummary.totalRevenue)}</div>
            <div className="text-blue-400 text-xs mt-1">dari semua bot</div>
          </div>


          <div className="bg-slate-700/40 backdrop-blur-sm border border-slate-600/50 rounded-xl p-3 sm:p-4">
            <div className="flex items-center gap-2 mb-2 sm:mb-3">
              <div className="p-1.5 sm:p-2 bg-purple-500/20 border border-purple-500/30 rounded-lg flex-shrink-0">
                <Users className="w-4 h-4 sm:w-5 sm:h-5 text-purple-400" />
              </div>
              <h3 className="text-white font-semibold text-xs sm:text-sm">Active Users</h3>
            </div>
            <div className="text-xl sm:text-2xl font-bold text-white">{formatNumber(dashboardSummary.totalActiveUsers)}</div>
            <div className="text-purple-400 text-xs mt-1">total pengguna aktif</div>
          </div>


          <div className="bg-slate-700/40 backdrop-blur-sm border border-slate-600/50 rounded-xl p-3 sm:p-4 col-span-2 lg:col-span-1">
            <div className="flex items-center gap-2 mb-2 sm:mb-3">
              <div className="p-1.5 sm:p-2 bg-yellow-500/20 border border-yellow-500/30 rounded-lg flex-shrink-0">
                <Activity className="w-4 h-4 sm:w-5 sm:h-5 text-yellow-400" />
              </div>
              <h3 className="text-white font-semibold text-xs sm:text-sm">Response Rate</h3>
            </div>
            <div className="text-xl sm:text-2xl font-bold text-white">{dashboardSummary.averageResponseRate}%</div>
            <div className="text-yellow-400 text-xs mt-1">rata-rata semua bot</div>
          </div>
        </div>


        <TransactionLimitsCard className="bg-slate-700/40 backdrop-blur-sm border border-slate-600/50" />
      </div>


      <div>
        <h2 className="text-lg sm:text-xl font-semibold text-white mb-3 sm:mb-4">Daftar Bot</h2>
        <div className="space-y-4 sm:space-y-6">
          {bots.map(bot => (
            <div key={bot.id} className="bg-gradient-to-br from-slate-800/50 to-slate-900/50 backdrop-blur-sm border border-slate-600/30 rounded-xl overflow-hidden hover:border-slate-500/50 transition-all duration-300 shadow-lg hover:shadow-xl">

              {bot.banner_url && (
                <div className="w-full h-32 sm:h-40 relative overflow-hidden bg-slate-900/50">
                  <Image width={1920} height={400} src={bot.banner_url} alt={`${bot.name} banner`} className="w-full h-full object-contain" />
                  <div className="absolute inset-0 bg-gradient-to-b from-transparent to-slate-900/30 pointer-events-none"></div>
                </div>
              )}

              <div className="p-4 sm:p-6 space-y-4">

                <div className="flex-1">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-4">
                    <div className="flex items-center gap-3 sm:gap-4 min-w-0 flex-1">

                      <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl flex items-center justify-center flex-shrink-0 overflow-hidden border-2 border-slate-700">{bot.logo_url ? <Image width={56} height={56} src={bot.logo_url} alt={`${bot.name} logo`} className="w-full h-full object-cover" /> : <MessageSquare className="w-6 h-6 sm:w-7 sm:h-7 text-white" />}</div>
                      <div className="min-w-0 flex-1">
                        <h3 className="text-white font-semibold text-base sm:text-lg break-words">{bot.name}</h3>
                        <p className="text-white/60 text-sm break-words">@{bot.username}</p>
                        <p className="text-white/50 text-xs sm:text-sm line-clamp-2 break-words">{bot.description || 'Tidak ada deskripsi'}</p>
                      </div>
                    </div>


                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 flex-shrink-0">
                      <span className={`px-3 py-1.5 sm:py-1 rounded-lg border text-xs font-medium flex items-center justify-center gap-1 ${getStatusColor(bot.status)} whitespace-nowrap`}>
                        {statusUpdatingByBotId[bot.id] ? <Loader2 className="w-3 h-3 animate-spin" /> : getStatusIcon(bot.status)}
                        {statusUpdatingByBotId[bot.id]
                          ? 'Memproses...'
                          : bot.status === 'active'
                            ? 'Aktif'
                            : bot.status === 'inactive'
                              ? 'Tidak Aktif'
                              : 'Error'}
                      </span>

                      <div className="flex flex-wrap items-center gap-1 sm:gap-2 justify-center sm:justify-start">
                        <button
                          type="button"
                          disabled={Boolean(statusUpdatingByBotId[bot.id])}
                          onClick={() => toggleBotStatus(bot.id)}
                          className={`p-2.5 sm:p-2 rounded-lg transition-all duration-300 touch-target disabled:opacity-60 disabled:cursor-not-allowed ${bot.status === 'active' ? 'bg-red-500/20 hover:bg-red-500/30 text-red-400' : 'bg-green-500/20 hover:bg-green-500/30 text-green-400'}`}
                          title={statusUpdatingByBotId[bot.id] ? 'Sedang memperbarui status bot' : bot.status === 'active' ? 'Nonaktifkan Bot' : 'Aktifkan Bot'}>
                          {statusUpdatingByBotId[bot.id] ? <Loader2 className="w-4 h-4 animate-spin" /> : bot.status === 'active' ? <PowerOff className="w-4 h-4" /> : <Power className="w-4 h-4" />}
                        </button>



                        <button type="button" onClick={() => startPollingMode(bot.telegram_token)} className="p-2.5 sm:p-2 bg-blue-500/20 text-blue-400 hover:bg-blue-500/30 rounded-lg transition-all duration-300 touch-target" title="Start Polling Mode (Alternative jika webhook tidak tersedia)">
                          <Play className="w-4 h-4" />
                        </button>

                        <button type="button" onClick={() => openEditModal(bot)} className="p-2.5 sm:p-2 text-gray-400 hover:text-white hover:bg-white/10 rounded-lg transition-colors touch-target" title="Pengaturan Bot">
                          <Settings className="w-4 h-4" />
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setSelectedBot(bot);
                            setShowGenerateAdminModal(true);
                          }}
                          className="p-2.5 sm:p-2 text-gray-400 hover:text-green-400 hover:bg-green-500/10 rounded-lg transition-colors touch-target"
                          title="Generate Admin Activation Code">
                          <Code className="w-4 h-4" />
                        </button>
                        <button type="button" onClick={() => openDeleteModal(bot)} className="p-2.5 sm:p-2 text-gray-400 hover:text-red-400 hover:bg-red-500/10 rounded-lg transition-colors touch-target" title="Hapus Bot">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2 sm:gap-3 mt-3 sm:mt-4">
                    <div className="bg-slate-700/30 rounded-lg p-2 sm:p-3">
                      <div className="text-white/60 text-xs mb-1">Total Orders</div>
                      <div className="text-white font-semibold text-sm sm:text-base">{formatNumber(bot.totalOrders || 0)}</div>
                    </div>
                    <div className="bg-slate-700/30 rounded-lg p-2 sm:p-3">
                      <div className="text-white/60 text-xs mb-1">Revenue</div>
                      <div className="text-white font-semibold text-sm sm:text-base truncate">{formatCurrency(bot.totalRevenue || 0)}</div>
                    </div>
                    <div className="bg-slate-700/30 rounded-lg p-2 sm:p-3">
                      <div className="text-white/60 text-xs mb-1">Active Users</div>
                      <div className="text-white font-semibold text-sm sm:text-base">{formatNumber(bot.activeUsers || 0)}</div>
                    </div>
                    <div className="bg-slate-700/30 rounded-lg p-2 sm:p-3">
                      <div className="text-white/60 text-xs mb-1">Response Rate</div>
                      <div className="text-white font-semibold text-sm sm:text-base">{bot.responseRate || 0}%</div>
                    </div>
                    <div className="bg-slate-700/30 rounded-lg p-2 sm:p-3">
                      <div className="text-white/60 text-xs mb-1">Orders Processed</div>
                      <div className="text-white font-semibold text-sm sm:text-base">{formatNumber(bot.ordersProcessed || 0)}</div>
                    </div>
                    <div className="bg-slate-700/30 rounded-lg p-2 sm:p-3">
                      <div className="text-white/60 text-xs mb-1">Products Delivered</div>
                      <div className="text-white font-semibold text-sm sm:text-base">{formatNumber(bot.productsDelivered || 0)}</div>
                    </div>
                  </div>


                  <div className="mt-3 sm:mt-4 grid grid-cols-1 sm:grid-cols-2 gap-2 sm:gap-3">
                    <div className="bg-slate-800/30 p-2 sm:p-3 rounded-lg border border-slate-600/20">
                      <div className="text-white/60 text-xs mb-1">Created</div>
                      <div className="text-white text-sm">{new Date(bot.created_at).toLocaleDateString('id-ID')}</div>
                    </div>
                    <div className="bg-slate-800/30 p-2 sm:p-3 rounded-lg border border-slate-600/20">
                      <div className="text-white/60 text-xs mb-1">Last Activity</div>
                      <div className="text-white text-sm">{bot.last_activity_at ? new Date(bot.last_activity_at).toLocaleDateString('id-ID') : 'Belum ada aktivitas'}</div>
                    </div>
                  </div>


                  <div className="mt-3 sm:mt-4 p-3 bg-slate-800/50 rounded-lg border border-slate-600/30">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="text-white/60 text-xs mb-1">Bot Token</div>
                        <div className="text-white font-mono text-xs sm:text-sm break-all">
                          <span className="hidden sm:inline">{bot.telegram_token.substring(0, 20)}...</span>
                          <span className="sm:hidden">{bot.telegram_token.substring(0, 12)}...</span>
                        </div>
                      </div>
                      <div className="flex gap-2 flex-shrink-0">
                        <button type="button" className="flex-1 sm:flex-none p-2 bg-blue-500/20 hover:bg-blue-500/30 text-blue-400 rounded-lg transition-all duration-300 touch-target flex items-center justify-center gap-2 min-w-0" title="Copy Token" onClick={() => copyToken(bot.telegram_token)}>
                          <Copy className="w-4 h-4 flex-shrink-0" />
                          <span className="text-xs sm:hidden">Copy</span>
                        </button>
                        <button type="button" className="flex-1 sm:flex-none p-2 bg-purple-500/20 hover:bg-purple-500/30 text-purple-400 rounded-lg transition-all duration-300 touch-target flex items-center justify-center gap-2 min-w-0" title="Open in Telegram" onClick={() => window.open(`https://t.me/${bot.username}`, '_blank')}>
                          <ExternalLink className="w-4 h-4 flex-shrink-0" />
                          <span className="text-xs sm:hidden">Open</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>

        {bots.length === 0 && (
          <div className="text-center py-12 sm:py-16">
            <div className="text-6xl mb-4"></div>
            <h3 className="text-white font-semibold text-lg mb-2">Belum Ada Bot</h3>
            <p className="text-white/60 mb-6">Mulai dengan menambahkan bot Telegram pertama Anda</p>
            {canCreateBot && (
              <button
                type="button"
                onClick={() => {
                  resetAddModalState();
                  setShowAddModal(true);
                }}
                className="bg-gradient-to-r from-blue-500 to-purple-600 hover:from-blue-600 hover:to-purple-700 text-white px-6 py-3 rounded-xl font-semibold flex items-center gap-2 transition-all duration-300 shadow-lg mx-auto">
                <Plus className="w-5 h-5" />
                Tambah Bot Pertama
              </button>
            )}
          </div>
        )}
      </div>


      {copySuccess && <div className="fixed top-4 right-4 left-4 sm:left-auto bg-green-500/20 border border-green-500/30 text-green-400 px-4 py-2 rounded-lg backdrop-blur-sm z-50 text-center sm:text-left">{copySuccess}</div>}


      {showEditModal && selectedBot && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 z-50">
          <div className="bg-slate-800 rounded-xl sm:rounded-2xl border border-slate-600/50 p-4 sm:p-6 w-full max-w-md max-h-[90vh] overflow-y-auto scrollbar-thin scrollbar-thumb-slate-600 scrollbar-track-slate-800">
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-xl font-semibold text-white">Edit Bot</h2>
              <button
                onClick={() => {
                  setShowEditModal(false);
                  clearImagePreviews();
                  resetEditSlugValidationState();
                }}
                className="p-2 text-gray-400 hover:text-white hover:bg-white/10 rounded-lg transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleEditBot} className="space-y-4">

              <div>
                <label className="block text-white/70 text-sm font-medium mb-2">Logo Toko (Optional)</label>
                <div className="flex items-center gap-3">
                  <div className="w-16 h-16 bg-slate-700/50 rounded-lg flex items-center justify-center overflow-hidden flex-shrink-0">{logoPreview ? <Image width={64} height={64} src={logoPreview} alt="Logo preview" className="w-full h-full object-cover" /> : <ImageIcon className="w-8 h-8 text-slate-400" />}</div>
                  <div className="flex-1">
                    <label className="cursor-pointer">
                      <input
                        type="file"
                        accept="image/jpeg,image/jpg,image/png,image/webp"
                        onChange={e => {
                          const file = e.target.files?.[0];
                          if (file) handleFileSelect(file, 'logo');
                        }}
                        className="hidden"
                      />
                      <div className="bg-blue-500/20 hover:bg-blue-500/30 text-blue-400 px-3 py-2 rounded-lg text-sm font-medium transition-colors inline-flex items-center gap-2">
                        <Upload className="w-4 h-4" />
                        {logoPreview ? 'Ganti Logo' : 'Pilih Logo'}
                      </div>
                    </label>
                    <p className="text-white/50 text-xs mt-1">512x512px • Max 5MB</p>
                  </div>
                </div>
              </div>


              <div>
                <label className="block text-white/70 text-sm font-medium mb-2">Banner Toko (Optional)</label>
                <p className="text-white/50 text-xs mb-2">Banner untuk website & bot Telegram</p>
                <div className="space-y-2">
                  <div className="w-full h-24 bg-slate-700/50 rounded-lg flex items-center justify-center overflow-hidden">{bannerPreview ? <Image width={1920} height={400} src={bannerPreview} alt="Banner preview" className="w-full h-full object-contain" /> : <ImageIcon className="w-8 h-8 text-slate-400" />}</div>
                  <label className="cursor-pointer">
                    <input
                      type="file"
                      accept="image/jpeg,image/jpg,image/png,image/webp"
                      onChange={e => {
                        const file = e.target.files?.[0];
                        if (file) handleFileSelect(file, 'banner');
                      }}
                      className="hidden"
                    />
                    <div className="bg-blue-500/20 hover:bg-blue-500/30 text-blue-400 px-3 py-2 rounded-lg text-sm font-medium transition-colors inline-flex items-center gap-2 w-full justify-center">
                      <Upload className="w-4 h-4" />
                      {bannerPreview ? 'Ganti Banner' : 'Pilih Banner'}
                    </div>
                  </label>
                  <p className="text-white/50 text-xs">
                    <span className="text-blue-400 font-semibold">800x400px</span> (2:1 ratio) • Max 5MB
                  </p>


                  {(bannerPreview || selectedBot.banner_url) && (
                    <div className="mt-3 pt-3 border-t border-slate-600/30">
                      <label className="flex items-center justify-between cursor-pointer group">
                        <div className="flex items-center gap-2">
                          <ImageIcon className="w-4 h-4 text-blue-400" />
                          <div>
                            <p className="text-white text-sm font-medium">Tampilkan di Bot</p>
                            <p className="text-white/40 text-xs">Muncul saat /start</p>
                          </div>
                        </div>
                        <div className="relative">
                          <input
                            type="checkbox"
                            checked={selectedBot.show_banner ?? false}
                            onChange={e => {
                              setSelectedBot(prev => (prev ? { ...prev, show_banner: e.target.checked } : null));
                            }}
                            className="sr-only peer"
                          />
                          <div className="w-11 h-6 bg-slate-600 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-blue-500 rounded-full peer peer-checked:after:translate-x-full rtl:peer-checked:after:-translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-500"></div>
                        </div>
                      </label>
                    </div>
                  )}
                </div>
              </div>
              <div>
                <label className="block text-white/70 text-sm font-medium mb-2">Nama Bot</label>
                <input type="text" value={editFormData.name} onChange={e => setEditFormData({ ...editFormData, name: e.target.value })} className="w-full p-3 bg-slate-700/50 border border-slate-600/50 rounded-lg text-white placeholder-white/50 focus:border-blue-500 focus:outline-none" required />
              </div>

              <div>
                <label className="block text-white/70 text-sm font-medium mb-2">Username Bot</label>
                <input type="text" value={editFormData.username} onChange={e => setEditFormData({ ...editFormData, username: e.target.value })} placeholder="@username" className="w-full p-3 bg-slate-700/50 border border-slate-600/50 rounded-lg text-white placeholder-white/50 focus:border-blue-500 focus:outline-none" required />
              </div>

              <div>
                <label className="block text-white/70 text-sm font-medium mb-2">Deskripsi</label>
                <textarea value={editFormData.description} onChange={e => setEditFormData({ ...editFormData, description: e.target.value })} placeholder="Deskripsi bot..." rows={3} className="w-full p-3 bg-slate-700/50 border border-slate-600/50 rounded-lg text-white placeholder-white/50 focus:border-blue-500 focus:outline-none resize-none" />
              </div>


              <div>
                <label className="block text-white/70 text-sm font-medium mb-2">
                  Slug URL (Wajib) <span className="text-blue-400">*</span>
                </label>
                <div className="space-y-2">
                  <div className="relative">
                    <input
                      type="text"
                      value={editFormData.slug}
                      onChange={e => {
                        const newSlug = normalizeSlugInput(e.target.value);
                        setEditFormData({ ...editFormData, slug: newSlug });
                        setEditSlugValidation(buildSlugValidationState(validateSlugFormat(newSlug), newSlug, false));
                      }}
                      onBlur={async () => {
                        if (editFormData.slug.trim().length >= 3) {
                          await validateSlugWithUniqueness(editFormData.slug, {
                            excludeBotId: editFormData.id,
                            validationState: editSlugValidation,
                            setValidationState: setEditSlugValidation,
                            setCheckingState: setIsCheckingEditSlug
                          });
                        }
                      }}
                      className={`w-full bg-slate-700/50 border ${editFormData.slug && !editSlugValidation.valid ? 'border-red-500/50' : editFormData.slug && editSlugValidation.valid ? 'border-green-500/50' : 'border-slate-600/50'} rounded-lg px-4 py-3 pr-10 text-white placeholder-white/50 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/50`}
                      placeholder="toko-saya"
                      required
                    />
                    {isCheckingEditSlug && (
                      <div className="absolute right-3 top-1/2 -translate-y-1/2">
                        <Loader2 className="w-4 h-4 animate-spin text-blue-400" />
                      </div>
                    )}
                    {!isCheckingEditSlug && editFormData.slug && editSlugValidation.checkedUniqueness && editSlugValidation.valid && (
                      <div className="absolute right-3 top-1/2 -translate-y-1/2">
                        <CheckCircle2 className="w-4 h-4 text-green-400" />
                      </div>
                    )}
                    {!isCheckingEditSlug && editFormData.slug && !editSlugValidation.valid && (
                      <div className="absolute right-3 top-1/2 -translate-y-1/2">
                        <XCircle className="w-4 h-4 text-red-400" />
                      </div>
                    )}
                  </div>

                  {editFormData.slug && !editSlugValidation.valid && editSlugValidation.message && <p className="text-red-400 text-xs">{editSlugValidation.message}</p>}

                  <div className="bg-blue-500/10 border border-blue-500/30 rounded-lg p-3 space-y-1">
                    <p className="text-blue-300 text-xs font-medium flex items-center gap-1">
                      <ExternalLink className="w-3 h-3" />
                      URL Toko Anda:
                    </p>
                    <p className="text-white/70 text-xs font-mono break-all">{editFormData.slug ? `${window.location.origin}/store/${editFormData.slug}` : 'domain.com/store/slug-anda'}</p>
                  </div>

                  <p className="text-white/50 text-xs">• Minimal 3, maksimal 50 karakter • Gunakan huruf kecil, angka, dan dash (-)</p>
                </div>
              </div>

              <div>
                <label className="block text-white/70 text-sm font-medium mb-2">Webhook URL</label>
                <input type="url" value={editFormData.webhook_url} onChange={e => setEditFormData({ ...editFormData, webhook_url: e.target.value })} placeholder="https://example.com/webhook" className="w-full p-3 bg-slate-700/50 border border-slate-600/50 rounded-lg text-white placeholder-white/50 focus:border-blue-500 focus:outline-none" />
              </div>

              <div className="flex gap-3 pt-4">
                <button
                  type="button"
                  onClick={() => {
                    setShowEditModal(false);
                    clearImagePreviews();
                  }}
                  className="flex-1 px-4 py-3 bg-slate-700/50 hover:bg-slate-700 text-white rounded-lg transition-colors">
                  Batal
                </button>
                <button type="submit" disabled={isSubmitting} className="flex-1 px-4 py-3 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-lg font-medium transition-all flex items-center justify-center gap-2">
                  {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                  {isSubmitting ? 'Menyimpan...' : 'Simpan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}


      {showDeleteModal && selectedBot && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 z-50">
          <div className="bg-slate-800 rounded-xl sm:rounded-2xl border border-slate-600/50 p-4 sm:p-6 w-full max-w-md max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-xl font-semibold text-white">Hapus Bot</h2>
              <button onClick={() => setShowDeleteModal(false)} className="p-2 text-gray-400 hover:text-white hover:bg-white/10 rounded-lg transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="mb-6">
              <p className="text-white/70 mb-4">
                Apakah Anda yakin ingin menghapus bot <strong className="text-white">&quot;{selectedBot.name}&quot;</strong>?
              </p>
              <p className="text-red-400 text-sm">Tindakan ini tidak dapat dibatalkan dan akan menghapus semua data terkait bot.</p>
            </div>
            <div className="flex gap-3">
              <button onClick={() => setShowDeleteModal(false)} disabled={isSubmitting} className="flex-1 px-4 py-3 bg-slate-700/50 hover:bg-slate-700 disabled:opacity-50 text-white rounded-lg transition-colors">
                Batal
              </button>
              <button onClick={handleDeleteBot} disabled={isSubmitting} className="flex-1 px-4 py-3 bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white rounded-lg transition-colors flex items-center justify-center gap-2">
                {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                {isSubmitting ? 'Menghapus...' : 'Hapus Bot'}
              </button>
            </div>
          </div>
        </div>
      )}
      {showGenerateAdminModal && selectedBot && (
        <GenerateAdminCodeModal
          bot={selectedBot}
          onClose={() => {
            setShowGenerateAdminModal(false);
            setSelectedBot(null);
          }}
        />
      )}
      <TrialExpiredModal isOpen={showTrialExpiredModal} />
      <UpgradeModal isOpen={showUpgradeModal} onClose={() => setShowUpgradeModal(false)} targetPlan={upgradeTarget} feature="bot limits" />
      <ResponsiveModal
        isOpen={showTutorialModal}
        onClose={() => setShowTutorialModal(false)}
        title=" Tutorial Penggunaan Bots"
        size="lg"
        contentClassName="bg-slate-900 border-slate-700"
        footerContent={
          <div className="flex justify-end">
            <button type="button" onClick={() => setShowTutorialModal(false)} className="px-4 py-2 bg-slate-700 hover:bg-slate-600 text-white rounded-lg transition-colors">
              Tutup
            </button>
          </div>
        }>
        <div className="space-y-6 text-white/90">
          <p className="text-sm sm:text-base text-white/80">Ikuti langkah-langkah berikut untuk mulai menggunakan Bots Telegram di platform Anda.</p>
          <ol className="list-decimal list-inside space-y-4 text-sm sm:text-base">
            <li>
              Buat Bot di Telegram via BotFather dan salin Token API Bot Anda.
              <div className="mt-2 text-white/60">Contoh token: 123456:ABC-DEF1234ghIkl-zyx57W2v1u123ew11</div>
            </li>
            <li>Klik tombol &quot;Tambah Bot&quot; di halaman ini, lalu isi Nama, Username, dan Token bot dengan benar.</li>
            <li>Setelah bot dibuat, hubungkan bot dengan toko/produk Anda. Pastikan produk dan metode pembayaran sudah disetup di dashboard.</li>
            <li>
              Jalankan bot dan lakukan pengujian:
              <ul className="list-disc list-inside mt-2 space-y-1 text-white/80">
                <li>Mulai chat dengan bot Anda di Telegram dan kirim pesan untuk memastikan bot merespons.</li>
                <li>Uji alur pemesanan produk digital sampai pembayaran.</li>
                <li>Pantau aktivitas bot dan metriknya di daftar bot pada halaman ini.</li>
              </ul>
            </li>
          </ol>
          <div className="bg-slate-800/60 border border-slate-700 rounded-xl p-4">
            <h3 className="font-semibold mb-2">Tips</h3>
            <ul className="list-disc list-inside space-y-1 text-white/80 text-sm sm:text-base">
              <li>Gunakan deskripsi bot yang jelas agar pengguna memahami fungsinya.</li>
              <li>Perbarui username dan deskripsi bot melalui menu edit jika diperlukan.</li>
              <li>Jika menemui limit bot, pertimbangkan upgrade plan untuk membuka batasan.</li>
            </ul>
          </div>
        </div>
      </ResponsiveModal>
      {showImageUploadModal && selectedBot && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 z-50">
          <div className="bg-slate-800 rounded-xl sm:rounded-2xl border border-slate-600/50 p-4 sm:p-6 w-full max-w-lg sm:max-w-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-xl font-semibold text-white">Upload Logo & Banner</h2>
              <button
                onClick={() => {
                  setShowImageUploadModal(false);
                  setError(null);
                }}
                className="p-2 text-gray-400 hover:text-white hover:bg-white/10 rounded-lg transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>

            {error && <div className="mb-4 p-3 bg-red-500/10 border border-red-500/30 rounded-lg text-red-400 text-sm">{error}</div>}

            <div className="space-y-6">

              <div className="bg-slate-700/30 rounded-xl p-4 border border-slate-600/30">
                <div className="flex flex-col sm:flex-row items-center sm:items-start gap-4">
                  <div className="flex-shrink-0">
                    <div className="w-24 h-24 bg-slate-600/50 rounded-xl flex items-center justify-center overflow-hidden">{selectedBot.logo_url ? <Image width={96} height={96} src={selectedBot.logo_url} alt="Logo" className="w-full h-full object-cover" /> : <ImageIcon className="w-12 h-12 text-slate-400" />}</div>
                  </div>
                  <div className="flex-1 w-full text-center sm:text-left">
                    <h3 className="text-white font-semibold mb-2 flex items-center gap-2">
                      <ImageIcon className="w-5 h-5 text-blue-400" />
                      Logo Toko
                    </h3>
                    <p className="text-white/60 text-sm mb-3">
                      Ukuran rekomendasi: <span className="text-blue-400 font-semibold">512x512px</span> (1:1 ratio)
                      <br />
                      Format: JPEG, PNG, WebP • Max: 5MB
                    </p>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <label className="flex-1">
                        <input
                          type="file"
                          accept="image/jpeg,image/jpg,image/png,image/webp"
                          onChange={e => {
                            const file = e.target.files?.[0];
                            if (file) handleImageUpload(file, 'logo');
                          }}
                          disabled={uploadingImage}
                          className="hidden"
                        />
                        <div className="bg-blue-500 hover:bg-blue-600 disabled:bg-gray-600 disabled:cursor-not-allowed text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer flex items-center justify-center gap-2">
                          {uploadingImage ? (
                            <>
                              <Loader2 className="w-4 h-4 animate-spin" />
                              Uploading...
                            </>
                          ) : (
                            <>
                              <Upload className="w-4 h-4" />
                              Upload Logo
                            </>
                          )}
                        </div>
                      </label>
                      {selectedBot.logo_url && (
                        <button type="button" onClick={() => handleRemoveImage('logo')} disabled={uploadingImage} className="bg-red-500/20 hover:bg-red-500/30 text-red-400 px-4 py-2 rounded-lg text-sm font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2">
                          <Trash className="w-4 h-4" />
                          Hapus
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
              <div className="bg-slate-700/30 rounded-xl p-4 border border-slate-600/30">
                <div className="space-y-4">
                  <div className="w-full h-32 bg-slate-600/50 rounded-xl flex items-center justify-center overflow-hidden">{selectedBot.banner_url ? <Image width={1920} height={400} src={selectedBot.banner_url} alt="Banner" className="w-full h-full object-contain" /> : <ImageIcon className="w-12 h-12 text-slate-400" />}</div>
                  <div>
                    <h3 className="text-white font-semibold mb-2 flex items-center gap-2">
                      <ImageIcon className="w-5 h-5 text-purple-400" />
                      Banner Toko
                    </h3>
                    <p className="text-white/60 text-sm mb-3">
                      Ukuran rekomendasi: <span className="text-purple-400 font-semibold">800x400px</span> (2:1 ratio)
                      <br />
                      Banner untuk website & bot Telegram • Format: JPEG, PNG, WebP • Max: 5MB
                    </p>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <label className="flex-1">
                        <input
                          type="file"
                          accept="image/jpeg,image/jpg,image/png,image/webp"
                          onChange={e => {
                            const file = e.target.files?.[0];
                            if (file) handleImageUpload(file, 'banner');
                          }}
                          disabled={uploadingImage}
                          className="hidden"
                        />
                        <div className="bg-purple-500 hover:bg-purple-600 disabled:bg-gray-600 disabled:cursor-not-allowed text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer flex items-center justify-center gap-2">
                          {uploadingImage ? (
                            <>
                              <Loader2 className="w-4 h-4 animate-spin" />
                              Uploading...
                            </>
                          ) : (
                            <>
                              <Upload className="w-4 h-4" />
                              Upload Banner
                            </>
                          )}
                        </div>
                      </label>
                      {selectedBot.banner_url && (
                        <button type="button" onClick={() => handleRemoveImage('banner')} disabled={uploadingImage} className="bg-red-500/20 hover:bg-red-500/30 text-red-400 px-4 py-2 rounded-lg text-sm font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2">
                          <Trash className="w-4 h-4" />
                          Hapus
                        </button>
                      )}
                    </div>


                    {selectedBot.banner_url && (
                      <div className="mt-4 pt-4 border-t border-slate-600/30">
                        <label className="flex items-center justify-between cursor-pointer group">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 bg-purple-500/20 rounded-lg flex items-center justify-center group-hover:bg-purple-500/30 transition-colors">
                              <ImageIcon className="w-5 h-5 text-purple-400" />
                            </div>
                            <div>
                              <p className="text-white font-medium">Tampilkan Banner di Bot</p>
                              <p className="text-white/50 text-xs">Banner akan muncul saat user mengetik /start</p>
                            </div>
                          </div>
                          <div className="relative">
                            <input
                              type="checkbox"
                              checked={selectedBot.show_banner ?? false}
                              onChange={async e => {
                                const newValue = e.target.checked;
                                try {
                                  setSelectedBot(prev => (prev ? { ...prev, show_banner: newValue } : null));

                                  const { error } = await supabase.from('stores').update({ show_banner: newValue }).eq('bot_id', selectedBot.id);

                                  if (error) throw error;

                                  alert(newValue ? ' Banner akan ditampilkan di bot saat user mengetik /start' : ' Banner tidak akan ditampilkan di bot');

                                  void loadBots({ background: true });
                                } catch (error) {
                                  console.error('Error updating show_banner:', error);
                                  alert(' Gagal mengupdate pengaturan banner');
                                  setSelectedBot(prev => (prev ? { ...prev, show_banner: !newValue } : null));
                                }
                              }}
                              className="sr-only peer"
                            />
                            <div className="w-11 h-6 bg-slate-600 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-purple-500 rounded-full peer peer-checked:after:translate-x-full rtl:peer-checked:after:-translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-purple-500"></div>
                          </div>
                        </label>
                      </div>
                    )}
                  </div>
                </div>
              </div>


              <div className="bg-blue-500/10 border border-blue-500/30 rounded-lg p-4">
                <h4 className="text-blue-400 font-semibold mb-2 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4" />
                  Tips Upload Gambar
                </h4>
                <ul className="text-white/70 text-sm space-y-1 list-disc list-inside">
                  <li>Logo akan ditampilkan di card bot dan halaman detail</li>
                  <li>Banner akan ditampilkan di website (/store/slug) dan bot Telegram (/start)</li>
                  <li>
                    Ukuran banner: <strong>800x400px (2:1 ratio)</strong> untuk tampilan optimal
                  </li>
                  <li>Gunakan gambar berkualitas tinggi untuk hasil terbaik</li>
                  <li>Pastikan ukuran file tidak melebihi 5MB</li>
                  <li>Format yang didukung: JPEG, PNG, WebP</li>
                </ul>
              </div>
            </div>

            <div className="mt-6 flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setShowImageUploadModal(false);
                  setError(null);
                }}
                className="px-4 py-2 bg-slate-700 hover:bg-slate-600 text-white rounded-lg transition-colors">
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}