import { logger } from './logger';
import { createServiceRoleSupabase } from './supabase';

type TwoTierFeeConfig = {
  sekalipay: { fixed: number; percent: number };
  tokopay: { percent: number };
};

type FeeConfig = {
  code: string;
  fixed: number;
  percent: number;
  settlement: string;
  twoTier?: TwoTierFeeConfig;
};

type SettingsRow = {
  setting_key: string;
  setting_value: string;
};

type GatewayMethodConfig = {
  method: string;
  settingKey: string;
  fee: FeeConfig;
};

const DEFAULT_PAYMENT_CODE = 'QRIS';

const SEKALIPAY_FEES = {
  QRIS: {
    code: 'QRIS',
    fixed: 200,
    percent: 0.7,
    settlement: 'H+1'
  },
  QRIS_CUSTOM: {
    code: 'QRIS_CUSTOM',
    fixed: 350,
    percent: 0.7,
    settlement: 'H+0'
  },
  QRISREALTIME: {
    code: 'QRISREALTIME',
    fixed: 30,
    percent: 1.8,
    settlement: 'H+0',
    twoTier: {
      sekalipay: { fixed: 30, percent: 0.1 },
      tokopay: { percent: 1.7 }
    }
  }
};

const SAKURUPIAH_FEES = {
  QRIS: {
    code: 'QRIS',
    fixed: 350,
    percent: 0.7,
    settlement: 'H+2'
  },
  QRIS2: {
    code: 'QRIS2',
    fixed: 0,
    percent: 0.9,
    settlement: 'H+2'
  }
};

interface FeeCalculation {
  method: string;
  code: string;
  totalFee: number;
  settlement: string;
}

const SEKALIPAY_METHOD_CONFIGS: GatewayMethodConfig[] = [
  {
    method: 'QRIS',
    settingKey: 'payment_method_sekalipay_qris',
    fee: SEKALIPAY_FEES.QRIS
  },
  {
    method: 'QRIS_CUSTOM',
    settingKey: 'payment_method_sekalipay_qris_custom',
    fee: SEKALIPAY_FEES.QRIS_CUSTOM
  },
  {
    method: 'QRISREALTIME',
    settingKey: 'payment_method_sekalipay_qrisrealtime',
    fee: SEKALIPAY_FEES.QRISREALTIME
  }
];

const SAKURUPIAH_METHOD_CONFIGS: GatewayMethodConfig[] = [
  {
    method: 'QRIS',
    settingKey: 'payment_method_sakurupiah_qris',
    fee: SAKURUPIAH_FEES.QRIS
  },
  {
    method: 'QRIS2',
    settingKey: 'payment_method_sakurupiah_qris2',
    fee: SAKURUPIAH_FEES.QRIS2
  }
];

function calculateFee(amount: number, fixed: number, percent: number, twoTier?: TwoTierFeeConfig): number {
  if (twoTier) {
    const sekalipayFee = Math.ceil((amount * twoTier.sekalipay.percent) / 100 + twoTier.sekalipay.fixed);
    const afterSekalipay = amount + sekalipayFee;
    const tokopayFee = Math.ceil((afterSekalipay * twoTier.tokopay.percent) / 100);
    return sekalipayFee + tokopayFee;
  }

  return Math.ceil(fixed + (amount * percent) / 100);
}

function mapEnabledMethods(amount: number, settings: SettingsRow[], methodConfigs: GatewayMethodConfig[]): FeeCalculation[] {
  const enabledSettingKeys = new Set(
    settings.filter((setting) => setting.setting_value === 'true').map((setting) => setting.setting_key)
  );

  return methodConfigs
    .filter((config) => enabledSettingKeys.has(config.settingKey))
    .map((config) => ({
      method: config.method,
      code: config.fee.code,
      totalFee: calculateFee(amount, config.fee.fixed, config.fee.percent, config.fee.twoTier),
      settlement: config.fee.settlement
    }));
}

function logMethodComparison(gatewayLabel: string, amount: number, methods: FeeCalculation[], selected: FeeCalculation): void {
  logger.dev(`[FeeOptimizer] ${gatewayLabel} fee comparison for Rp`, amount.toLocaleString('id-ID'));
  methods.forEach((method, index) => {
    const symbol = index === 0 ? '' : ' ';
    logger.dev(`${symbol} ${method.method}: Rp ${method.totalFee.toLocaleString('id-ID')} (${method.settlement})`);
  });

  const mostExpensive = methods[methods.length - 1];
  const savings = mostExpensive.totalFee - selected.totalFee;
  logger.dev(`[FeeOptimizer] Selected: ${selected.method} (saves Rp ${savings.toLocaleString('id-ID')})`);
}

async function getOptimalMethod(
  amount: number,
  methodConfigs: GatewayMethodConfig[],
  fallbackLogMessage: string,
  gatewayLabel: string
): Promise<string> {
  try {
    const supabase = createServiceRoleSupabase();
    const filter = methodConfigs
      .map((config) => `setting_key.eq.${config.settingKey}`)
      .join(',');

    const { data: settings, error } = await supabase
      .from('system_settings')
      .select('setting_key, setting_value')
      .or(filter);

    if (error || !settings) {
      logger.warn('[FeeOptimizer] Failed to fetch methods, using QRIS default');
      return DEFAULT_PAYMENT_CODE;
    }

    const enabledMethods = mapEnabledMethods(amount, settings as SettingsRow[], methodConfigs);

    if (enabledMethods.length === 0) {
      logger.warn(fallbackLogMessage);
      return DEFAULT_PAYMENT_CODE;
    }

    enabledMethods.sort((a, b) => a.totalFee - b.totalFee);

    const optimal = enabledMethods[0];
    logMethodComparison(gatewayLabel, amount, enabledMethods, optimal);

    return optimal.code;
  } catch (error) {
    logger.error('[FeeOptimizer] Error:', error);
    return DEFAULT_PAYMENT_CODE;
  }
}

export async function getOptimalSekalipayMethod(amount: number): Promise<string> {
  return getOptimalMethod(
    amount,
    SEKALIPAY_METHOD_CONFIGS,
    '[FeeOptimizer] No Sekalipay methods enabled, using QRIS default',
    'Sekalipay'
  );
}

export async function getOptimalSakurupiahMethod(amount: number): Promise<string> {
  return getOptimalMethod(
    amount,
    SAKURUPIAH_METHOD_CONFIGS,
    '[FeeOptimizer] No Sakurupiah methods enabled, using QRIS default',
    'Sakurupiah'
  );
}
