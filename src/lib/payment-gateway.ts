import { createServiceRoleSupabase } from './supabase';
import { createSakurupiahInvoice, getSakurupiahTransactionStatus } from './sakurupiah-proxy';
import { createSekalipayPayment, getSekalipayPaymentStatus } from './sekalipay-proxy';
import { logger } from './logger';

export type PaymentGateway = 'sakurupiah' | 'sekalipay';
export type PaymentMethod = 'QRIS' | 'QRIS_Customer' | 'BRIVA' | 'GOPAY' | 'QRISC';

type ParsedSettingValue = string | number | boolean;
type SettingsMap = Record<string, ParsedSettingValue | undefined>;

type SettingsRow = {
  setting_key: string;
  setting_value: string | null;
};

type SekalipayCreateResponse = {
  status: boolean;
  data: {
    invoice: string;
    merchant_ref_id: string;
    amount: number;
    fee: number;
    total: number;
    payment_code: string;
    payment_link: string;
    qr_link: string | null;
    expired_at: string;
    status: string;
  };
};

type SekalipayStatusResponse = {
  status: boolean;
  data: {
    invoice: string;
    merchant_ref_id: string;
    status: NormalizedStatusResponse['status'];
    amount: number;
    total: number;
    payment_code: string;
    paid_at: string | null;
  };
};

type SakurupiahInvoiceData = {
  trx_id?: string;
  invoice?: string;
  amount_merchant?: number;
  amount?: number;
  fee?: number;
  total?: number;
  payment_url?: string;
  checkout_url?: string;
  qr_url?: string;
  qr_link?: string;
  expired_at?: string;
  status?: string;
  merchant_ref?: string;
  reference?: string;
  payment_method?: string;
  paid_at?: string | null;
};

type SakurupiahInvoiceResponse = {
  success: boolean;
  error?: string;
  data: SakurupiahInvoiceData;
};

type SakurupiahStatusResponse = {
  success: boolean;
  error?: string;
  data: SakurupiahInvoiceData;
};

const DEFAULT_GATEWAY: PaymentGateway = 'sakurupiah';
const ACTIVE_GATEWAY_FALLBACK: PaymentGateway = 'sekalipay';
const DEFAULT_SAKURUPIAH_PHONE = '08123456789';
const SYSTEM_SETTINGS_LIMIT = 100;

export interface PaymentGatewaySettings {
  sakurupiah: {
    enabled: boolean;
    api_id: string;
    api_key: string;
    base_url: string;
  };
  sekalipay: {
    enabled: boolean;
    merchant_id: string;
    api_key: string;
    secret_key: string;
    base_url: string;
  };
  default: PaymentGateway;
  payment_methods: {
    qris: boolean;
    qris_customer: boolean;
  };
}

export interface CreatePaymentParams {
  amount: number;
  ref_id: string;
  payment_method: PaymentMethod;
  customer_name: string;
  customer_email?: string;
  customer_phone?: string;
  description?: string;
  metadata?: Record<string, unknown>;
  gateway?: PaymentGateway;
}

export interface NormalizedPaymentResponse {
  success: boolean;
  invoice: string;
  ref_id: string;
  amount: number;
  fee: number;
  total: number;
  payment_code: string;
  payment_link: string;
  qr_link: string | null;
  expired_at: string;
  status: string;
  gateway: PaymentGateway;
  raw_response?: unknown;
}

export interface NormalizedStatusResponse {
  success: boolean;
  invoice: string;
  ref_id: string;
  status: 'pending' | 'paid' | 'processed' | 'completed' | 'success' | 'canceled';
  amount: number;
  total: number;
  payment_code: string;
  paid_at: string | null;
  gateway: PaymentGateway;
  raw_response?: unknown;
}

function parseSettingValue(rawValue: string | null): ParsedSettingValue | undefined {
  if (rawValue === null || rawValue === undefined) {
    return undefined;
  }

  if (rawValue === 'true') {
    return true;
  }

  if (rawValue === 'false') {
    return false;
  }

  if (rawValue !== '' && !Number.isNaN(Number(rawValue))) {
    return Number(rawValue);
  }

  return rawValue;
}

function toSettingsMap(settings: SettingsRow[] | null | undefined): SettingsMap {
  const settingsMap: SettingsMap = {};

  settings?.forEach((setting) => {
    settingsMap[setting.setting_key] = parseSettingValue(setting.setting_value);
  });

  return settingsMap;
}

function getSettingsBoolean(settingsMap: SettingsMap, key: string, defaultValue: boolean): boolean {
  const value = settingsMap[key];
  if (typeof value === 'boolean') {
    return value;
  }
  return defaultValue;
}

function getSettingsString(settingsMap: SettingsMap, key: string, fallback: string): string {
  const value = settingsMap[key];
  return typeof value === 'string' && value.length > 0 ? value : fallback;
}

function resolveDefaultGateway(settingsMap: SettingsMap): PaymentGateway {
  const value = settingsMap['payment_gateway_default'];
  if (value === 'sakurupiah' || value === 'sekalipay') {
    return value;
  }
  return DEFAULT_GATEWAY;
}

function hasEnabledSekalipayMethod(methodsMap: Record<string, boolean>): boolean {
  return Boolean(
    methodsMap['payment_method_sekalipay_qris'] ||
    methodsMap['payment_method_sekalipay_qris_custom'] ||
    methodsMap['payment_method_sekalipay_qrisrealtime']
  );
}

function hasEnabledSakurupiahMethod(methodsMap: Record<string, boolean>): boolean {
  return Boolean(
    methodsMap['payment_method_sakurupiah_qris'] ||
    methodsMap['payment_method_sakurupiah_qris2']
  );
}

function getDefaultSettings(): PaymentGatewaySettings {
  return {
    sakurupiah: {
      enabled: true,
      api_id: process.env.SAKURUPIAH_API_ID || '',
      api_key: process.env.SAKURUPIAH_API_KEY || '',
      base_url: process.env.SAKURUPIAH_BASE_URL || ''
    },
    sekalipay: {
      enabled: false,
      merchant_id: process.env.SEKALIPAY_MERCHANT_ID || '1',
      api_key: process.env.SEKALIPAY_API_KEY || '',
      secret_key: process.env.SEKALIPAY_SECRET_KEY || '',
      base_url: process.env.SEKALIPAY_BASE_URL || ''
    },
    default: DEFAULT_GATEWAY,
    payment_methods: {
      qris: true,
      qris_customer: true
    }
  };
}

export async function getPaymentGatewaySettings(): Promise<PaymentGatewaySettings> {
  try {
    const supabase = createServiceRoleSupabase();

    const { data: settings, error } = await supabase
      .from('system_settings')
      .select('setting_key, setting_value')
      .limit(SYSTEM_SETTINGS_LIMIT);

    if (error) {
      logger.error('[PaymentGateway] Failed to load settings:', error);
      return getDefaultSettings();
    }

    const settingsMap = toSettingsMap(settings as SettingsRow[]);

    logger.dev('[PaymentGateway] Loaded settings:', {
      default: settingsMap['payment_gateway_default'],
      sakurupiah_enabled: settingsMap['payment_gateway_sakurupiah_enabled'],
      sekalipay_enabled: settingsMap['payment_gateway_sekalipay_enabled']
    });

    return {
      sakurupiah: {
        enabled: getSettingsBoolean(settingsMap, 'payment_gateway_sakurupiah_enabled', true),
        api_id: getSettingsString(settingsMap, 'payment_gateway_sakurupiah_api_id', process.env.SAKURUPIAH_API_ID || ''),
        api_key: getSettingsString(settingsMap, 'payment_gateway_sakurupiah_api_key', process.env.SAKURUPIAH_API_KEY || ''),
        base_url: getSettingsString(settingsMap, 'payment_gateway_sakurupiah_base_url', process.env.SAKURUPIAH_BASE_URL || '')
      },
      sekalipay: {
        enabled: getSettingsBoolean(settingsMap, 'payment_gateway_sekalipay_enabled', false),
        merchant_id: getSettingsString(settingsMap, 'payment_gateway_sekalipay_merchant_id', process.env.SEKALIPAY_MERCHANT_ID || '1'),
        api_key: getSettingsString(settingsMap, 'payment_gateway_sekalipay_api_key', process.env.SEKALIPAY_API_KEY || ''),
        secret_key: getSettingsString(settingsMap, 'payment_gateway_sekalipay_secret_key', process.env.SEKALIPAY_SECRET_KEY || ''),
        base_url: getSettingsString(settingsMap, 'payment_gateway_sekalipay_base_url', process.env.SEKALIPAY_BASE_URL || '')
      },
      default: resolveDefaultGateway(settingsMap),
      payment_methods: {
        qris: getSettingsBoolean(settingsMap, 'payment_methods_qris', true),
        qris_customer: getSettingsBoolean(settingsMap, 'payment_methods_qris_customer', true)
      }
    };
  } catch (error) {
    logger.error('[PaymentGateway] Settings error:', error);
    return getDefaultSettings();
  }
}

export async function getActiveGateway(): Promise<PaymentGateway> {
  try {
    const supabase = createServiceRoleSupabase();

    const { data: settings, error } = await supabase
      .from('system_settings')
      .select('setting_key, setting_value')
      .or(
        'setting_key.eq.payment_method_sekalipay_qris,setting_key.eq.payment_method_sekalipay_qris_custom,setting_key.eq.payment_method_sekalipay_qrisrealtime,setting_key.eq.payment_method_sakurupiah_qris,setting_key.eq.payment_method_sakurupiah_qris2'
      );

    if (error) {
      logger.warn('[ActiveGateway] Error loading payment methods, using Sekalipay default');
      return ACTIVE_GATEWAY_FALLBACK;
    }

    const methodsMap: Record<string, boolean> = {};
    (settings as SettingsRow[] | undefined)?.forEach((s) => {
      methodsMap[s.setting_key] = s.setting_value === 'true';
    });

    logger.dev('[ActiveGateway] Payment methods enabled:', methodsMap);

    const sekalipayEnabled = hasEnabledSekalipayMethod(methodsMap);
    const sakurupiahEnabled = hasEnabledSakurupiahMethod(methodsMap);

    if (sekalipayEnabled) {
      logger.dev('[ActiveGateway] Using Sekalipay (methods enabled)');
      return 'sekalipay';
    }

    if (sakurupiahEnabled) {
      logger.dev('[ActiveGateway] Using Sakurupiah (methods enabled)');
      return 'sakurupiah';
    }

    logger.dev('[ActiveGateway] No methods enabled, defaulting to Sekalipay');
    return ACTIVE_GATEWAY_FALLBACK;
  } catch (error) {
    logger.error('[ActiveGateway] Error:', error);
    return ACTIVE_GATEWAY_FALLBACK;
  }
}

export async function getAllEnabledGateways(): Promise<PaymentGateway[]> {
  const settings = await getPaymentGatewaySettings();
  const enabled: PaymentGateway[] = [];

  if (settings.sakurupiah.enabled) enabled.push('sakurupiah');
  if (settings.sekalipay.enabled) enabled.push('sekalipay');

  return enabled;
}

export async function createPayment(params: CreatePaymentParams): Promise<NormalizedPaymentResponse> {
  try {
    const gateway = params.gateway || (await getActiveGateway());

    logger.dev(`[PaymentGateway] Creating payment via ${gateway}:`, {
      ref_id: params.ref_id,
      amount: params.amount,
      payment_method: params.payment_method
    });

    if (gateway === 'sekalipay') {
      return await createSekalipayPaymentNormalized(params);
    }

    return await createSakurupiahPaymentNormalized(params);
  } catch (error) {
    logger.error('[PaymentGateway] Payment creation error:', error);
    throw error;
  }
}

export async function checkPaymentStatus(invoice: string, gateway?: PaymentGateway): Promise<NormalizedStatusResponse> {
  try {
    const targetGateway = gateway || (await getActiveGateway());

    logger.dev(`[PaymentGateway] Checking status via ${targetGateway}:`, invoice);

    if (targetGateway === 'sekalipay') {
      return await getSekalipayStatusNormalized(invoice);
    }

    return await getSakurupiahStatusNormalized(invoice);
  } catch (error) {
    logger.error('[PaymentGateway] Status check error:', error);
    throw error;
  }
}

async function createSekalipayPaymentNormalized(params: CreatePaymentParams): Promise<NormalizedPaymentResponse> {
  const response = (await createSekalipayPayment({
    merchant_ref_id: params.ref_id,
    amount: params.amount,
    payment_code: params.payment_method,
    customer_name: params.customer_name,
    customer_email: params.customer_email,
    customer_phone: params.customer_phone,
    metadata: params.metadata
  })) as SekalipayCreateResponse;

  return {
    success: response.status,
    invoice: response.data.invoice,
    ref_id: response.data.merchant_ref_id,
    amount: response.data.amount,
    fee: response.data.fee,
    total: response.data.total,
    payment_code: response.data.payment_code,
    payment_link: response.data.payment_link,
    qr_link: response.data.qr_link,
    expired_at: response.data.expired_at,
    status: response.data.status,
    gateway: 'sekalipay',
    raw_response: response
  };
}

async function createSakurupiahPaymentNormalized(params: CreatePaymentParams): Promise<NormalizedPaymentResponse> {
  const response = (await createSakurupiahInvoice({
    user_id: 1,
    ref_id: params.ref_id,
    method: params.payment_method,
    amount: params.amount,
    phone: params.customer_phone || DEFAULT_SAKURUPIAH_PHONE,
    name: params.customer_name,
    email: params.customer_email || params.customer_name
  })) as SakurupiahInvoiceResponse;

  if (!response.success) {
    throw new Error(response.error || 'Sakurupiah payment failed');
  }

  const data = response.data;

  return {
    success: true,
    invoice: data.trx_id || data.invoice || params.ref_id,
    ref_id: params.ref_id,
    amount: data.amount_merchant || data.amount || params.amount,
    fee: data.fee || 0,
    total: data.total || params.amount,
    payment_code: params.payment_method,
    payment_link: data.payment_url || data.checkout_url || '',
    qr_link: data.qr_url || data.qr_link || null,
    expired_at: data.expired_at || '',
    status: data.status || 'pending',
    gateway: 'sakurupiah',
    raw_response: response
  };
}

async function getSekalipayStatusNormalized(merchant_ref_id: string): Promise<NormalizedStatusResponse> {
  const response = (await getSekalipayPaymentStatus(merchant_ref_id)) as SekalipayStatusResponse;

  return {
    success: response.status,
    invoice: response.data.invoice,
    ref_id: response.data.merchant_ref_id,
    status: response.data.status,
    amount: response.data.amount,
    total: response.data.total,
    payment_code: response.data.payment_code,
    paid_at: response.data.paid_at,
    gateway: 'sekalipay',
    raw_response: response
  };
}

async function getSakurupiahStatusNormalized(invoice: string): Promise<NormalizedStatusResponse> {
  const response = (await getSakurupiahTransactionStatus(invoice)) as SakurupiahStatusResponse;

  if (!response.success) {
    throw new Error(response.error || 'Sakurupiah status check failed');
  }

  const data = response.data;

  return {
    success: true,
    invoice: data.trx_id || invoice,
    ref_id: data.merchant_ref || data.reference || invoice,
    status: mapSakurupiahStatus(data.status || 'pending'),
    amount: data.amount_merchant || data.amount || 0,
    total: data.total || data.amount || 0,
    payment_code: data.payment_method || 'QRIS',
    paid_at: data.paid_at || null,
    gateway: 'sakurupiah',
    raw_response: response
  };
}

function mapSakurupiahStatus(status: string): NormalizedStatusResponse['status'] {
  const statusMap: Record<string, NormalizedStatusResponse['status']> = {
    pending: 'pending',
    unpaid: 'pending',
    paid: 'paid',
    success: 'completed',
    completed: 'completed',
    expired: 'canceled',
    failed: 'canceled',
    canceled: 'canceled'
  };

  return statusMap[status?.toLowerCase()] || 'pending';
}
