import { logger } from '@/lib/logger';
import { NextResponse } from 'next/server';
import { createServiceRoleSupabase } from '@/lib/supabase';

type Gateway = 'sekalipay' | 'sakurupiah';

type PaymentMethod = {
  id: string;
  code: string;
  name: string;
  description?: string;
  gateway: Gateway;
  fixedFee: number;
  percentFee: number;
  settlement: string;
};

type PaymentSettingsRow = {
  setting_key: string;
  setting_value: string | null;
};

type PaymentMethodsPayload = {
  activeGateway: Gateway;
  methods: PaymentMethod[];
};

type CacheEntry<T> = {
  value: T;
  expiresAt: number;
};

const PAYMENT_METHODS_CACHE_TTL_MS = 30_000;
const PAYMENT_SETTINGS_KEYS = [
  'payment_method_sekalipay_qris',
  'payment_method_sekalipay_qris_custom',
  'payment_method_sekalipay_qrisrealtime',
  'payment_method_sakurupiah_qris',
  'payment_method_sakurupiah_qris2'
] as const;

type PaymentSettingKey = (typeof PAYMENT_SETTINGS_KEYS)[number];
type PaymentMethodsMap = Record<PaymentSettingKey, PaymentMethod>;

const PAYMENT_SETTINGS_OR_FILTER = PAYMENT_SETTINGS_KEYS.map(key => `setting_key.eq.${key}`).join(',');

const paymentMethodsCache = new Map<string, CacheEntry<PaymentMethodsPayload>>();
const paymentMethodsInFlight = new Map<string, Promise<PaymentMethodsPayload>>();

const SEKALIPAY_METHODS: Pick<PaymentMethodsMap, 'payment_method_sekalipay_qris' | 'payment_method_sekalipay_qris_custom' | 'payment_method_sekalipay_qrisrealtime'> = {
  payment_method_sekalipay_qris: {
    id: 'sekalipay_qris',
    code: 'QRIS',
    name: 'QRIS',
    description: 'Bayar dengan scan QR dari aplikasi e-wallet atau m-banking',
    gateway: 'sekalipay' as const,
    fixedFee: 200,
    percentFee: 0.7,
    settlement: 'H+1'
  },
  payment_method_sekalipay_qris_custom: {
    id: 'sekalipay_qris_custom',
    code: 'QRIS_CUSTOM',
    name: 'QRIS 1',
    gateway: 'sekalipay' as const,
    fixedFee: 350,
    percentFee: 0.7,
    settlement: 'H+0'
  },
  payment_method_sekalipay_qrisrealtime: {
    id: 'sekalipay_qrisrealtime',
    code: 'QRISREALTIME',
    name: 'QRIS 2',
    gateway: 'sekalipay' as const,
    fixedFee: 30,
    percentFee: 1.8,
    settlement: 'H+0'
  }
};

const SAKURUPIAH_METHODS: Pick<PaymentMethodsMap, 'payment_method_sakurupiah_qris' | 'payment_method_sakurupiah_qris2'> = {
  payment_method_sakurupiah_qris: {
    id: 'sakurupiah_qris',
    code: 'QRIS',
    name: 'QRIS',
    gateway: 'sakurupiah' as const,
    fixedFee: 350,
    percentFee: 0.7,
    settlement: 'H+2'
  },
  payment_method_sakurupiah_qris2: {
    id: 'sakurupiah_qris2',
    code: 'QRIS2',
    name: 'QRIS v2',
    gateway: 'sakurupiah' as const,
    fixedFee: 0,
    percentFee: 0.9,
    settlement: 'H+2'
  }
};

function getFromCache<T>(cache: Map<string, CacheEntry<T>>, key: string): T | null {
  const entry = cache.get(key);
  if (!entry) {
    return null;
  }
  if (Date.now() > entry.expiresAt) {
    cache.delete(key);
    return null;
  }
  return entry.value;
}

function setCache<T>(cache: Map<string, CacheEntry<T>>, key: string, value: T, ttlMs: number): void {
  cache.set(key, { value, expiresAt: Date.now() + ttlMs });
}

function isSettingEnabled(row: PaymentSettingsRow): boolean {
  if (!row.setting_value) {
    return false;
  }
  return row.setting_value.trim().toLowerCase() === 'true';
}

function buildMethodsFromEnabledKeys(enabledKeys: Set<string>): PaymentMethod[] {
  const methods: PaymentMethod[] = [];

  for (const [key, method] of Object.entries(SEKALIPAY_METHODS)) {
    if (enabledKeys.has(key)) {
      methods.push({ ...method });
    }
  }

  for (const [key, method] of Object.entries(SAKURUPIAH_METHODS)) {
    if (enabledKeys.has(key)) {
      methods.push({ ...method });
    }
  }

  return methods;
}

async function loadPaymentMethodsFromDatabase(): Promise<PaymentMethodsPayload> {
  const supabase = createServiceRoleSupabase();
  const { data, error } = await supabase
    .from('system_settings')
    .select('setting_key, setting_value')
    .or(PAYMENT_SETTINGS_OR_FILTER);

  if (error) {
    throw error;
  }

  const settings = (data ?? []) as PaymentSettingsRow[];
  const enabledKeys = new Set<string>();

  for (const setting of settings) {
    if (isSettingEnabled(setting)) {
      enabledKeys.add(setting.setting_key);
    }
  }

  logger.dev('[PaymentMethods] Enabled keys:', Array.from(enabledKeys));

  const activeMethods = buildMethodsFromEnabledKeys(enabledKeys);

  const hasSekalipay = activeMethods.some(method => method.gateway === 'sekalipay');
  const hasSakurupiah = activeMethods.some(method => method.gateway === 'sakurupiah');

  let activeGateway: Gateway = 'sekalipay';
  if (hasSekalipay) {
    activeGateway = 'sekalipay';
  } else if (hasSakurupiah) {
    activeGateway = 'sakurupiah';
  }

  const filteredMethods = activeMethods.filter(method => method.gateway === activeGateway);

  if (filteredMethods.length === 0) {
    logger.warn('[PaymentMethods] No methods enabled, using default');
    filteredMethods.push(SEKALIPAY_METHODS.payment_method_sekalipay_qris);
  }

  logger.dev('[PaymentMethods] Returning', filteredMethods.length, 'methods for gateway:', activeGateway);

  return {
    activeGateway,
    methods: filteredMethods
  };
}

async function getPaymentMethodsPayload(): Promise<PaymentMethodsPayload> {
  const cacheKey = 'payment-methods';
  const cached = getFromCache(paymentMethodsCache, cacheKey);
  if (cached) {
    return cached;
  }

  const inFlight = paymentMethodsInFlight.get(cacheKey);
  if (inFlight) {
    return inFlight;
  }

  const loader = (async (): Promise<PaymentMethodsPayload> => {
    const payload = await loadPaymentMethodsFromDatabase();
    setCache(paymentMethodsCache, cacheKey, payload, PAYMENT_METHODS_CACHE_TTL_MS);
    return payload;
  })();

  paymentMethodsInFlight.set(cacheKey, loader);
  try {
    return await loader;
  } finally {
    paymentMethodsInFlight.delete(cacheKey);
  }
}

export async function GET() {
  try {
    const { activeGateway, methods } = await getPaymentMethodsPayload();

    return NextResponse.json({
      success: true,
      activeGateway,
      methods
    });
  } catch (error) {
    logger.error(' [PaymentMethods] Error loading settings:', error);
    return NextResponse.json(
      {
        success: false,
        error: 'Failed to load payment settings'
      },
      { status: 500 }
    );
  }
}
