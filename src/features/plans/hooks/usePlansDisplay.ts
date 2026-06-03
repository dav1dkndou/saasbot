import { useMemo } from 'react';
import { usePlans } from './usePlans';
import type { PlanDisplay, SubscriptionPlan } from '../types';

type PlanSlug = 'basic' | 'pro' | 'free' | string;

type PlanLimits = {
  bots?: number;
  max_bots?: number;
  transactions?: number;
  max_messages_per_month?: number;
};

const FREE_PLAN_SLUG = 'free';
const BASIC_PLAN_SLUG = 'basic';
const PRO_PLAN_SLUG = 'pro';
const UNLIMITED_VALUE = -1;

const PLAN_STYLING_BY_SLUG: Record<string, { color: string; icon: string }> = {
  [BASIC_PLAN_SLUG]: {
    color: 'from-blue-500 to-blue-600',
    icon: '',
  },
  [PRO_PLAN_SLUG]: {
    color: 'from-purple-500 to-pink-500',
    icon: '',
  },
};

const PLAN_DESCRIPTION_BY_SLUG: Record<string, string> = {
  [BASIC_PLAN_SLUG]: 'Perfect untuk memulai bisnis online dengan bot Telegram',
  [PRO_PLAN_SLUG]: 'Solusi lengkap untuk bisnis yang berkembang pesat',
};

const DEFAULT_PLAN_STYLING = {
  color: 'from-gray-500 to-gray-600',
  icon: '',
};

const DEFAULT_PLAN_DESCRIPTION = 'Subscription plan';

const DEFAULT_FEATURES_BY_SLUG: Record<string, string[]> = {
  [BASIC_PLAN_SLUG]: [
    '2 Bot Telegram',
    '10.000 transaksi/bulan',
    'Payment Gateway (QRIS + Bank)',
    'Auto-delivery produk',
    'Panel admin web + Telegram',
    'Support email + grup',
  ],
  [PRO_PLAN_SLUG]: [
    '3 Bot Telegram',
    'Unlimited transaksi',
    'Integrasi Digiflazz H2H',
    'Full branding customization',
    'Referral codes & discount coupons',
    'Priority support (2 jam response)',
  ],
};

const BASIC_PLAN_BONUS_FEATURES = [
  'Payment Gateway (QRIS + Bank)',
  'Auto-delivery produk',
  'Panel admin web + Telegram',
  'Support email + grup',
];

const PRO_PLAN_BONUS_FEATURES = [
  'Integrasi Digiflazz H2H',
  'Full branding customization',
  'Referral codes & discount coupons',
  'Priority support (2 jam response)',
];

function normalizePlanSlug(slug: string): PlanSlug {
  return slug;
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function toPlanLimits(value: unknown): PlanLimits {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return {};
  }

  return value as PlanLimits;
}

function appendLimitFeatures(featureList: string[], limits: PlanLimits): void {
  const botLimit = limits.bots ?? limits.max_bots;
  if (typeof botLimit === 'number') {
    featureList.push(`${botLimit} Bot Telegram`);
  }

  const transactionLimit = limits.transactions ?? limits.max_messages_per_month;
  if (typeof transactionLimit === 'number') {
    if (transactionLimit === UNLIMITED_VALUE) {
      featureList.push('Unlimited transaksi');
    } else {
      featureList.push(`${transactionLimit.toLocaleString('id-ID')} transaksi/bulan`);
    }
  }
}

function appendPlanBonusFeatures(featureList: string[], slug: PlanSlug): void {
  if (slug === BASIC_PLAN_SLUG) {
    featureList.push(...BASIC_PLAN_BONUS_FEATURES);
    return;
  }

  if (slug === PRO_PLAN_SLUG) {
    featureList.push(...PRO_PLAN_BONUS_FEATURES);
  }
}

export function usePlansDisplay() {
  const { data: plans, ...rest } = usePlans();

  const displayPlans = useMemo(() => {
    if (!plans) {
      return [];
    }

    return plans.map((plan) => convertToDisplayPlan(plan));
  }, [plans]);

  const getPlanBySlug = (slug: string): PlanDisplay | undefined => {
    return displayPlans.find((plan) => plan.slug === slug);
  };

  const getActivePlans = (): PlanDisplay[] => {
    return displayPlans.filter((plan) => plan.slug !== FREE_PLAN_SLUG);
  };

  return {
    plans,
    displayPlans,
    getPlanBySlug,
    getActivePlans,
    ...rest,
  };
}

function convertToDisplayPlan(plan: SubscriptionPlan): PlanDisplay {
  const slug = normalizePlanSlug(plan.slug);
  const features = extractFeatures(plan);
  const { color, icon } = getPlanStyling(slug);

  return {
    id: plan.id,
    name: plan.name,
    slug,
    price: plan.price,
    features,
    color,
    icon,
    description: getDescription(slug),
    popular: slug === PRO_PLAN_SLUG,
  };
}

function extractFeatures(plan: SubscriptionPlan): string[] {
  if (isStringArray(plan.features)) {
    return plan.features;
  }

  if (plan.features && typeof plan.features === 'object') {
    const featureList: string[] = [];
    const limits = toPlanLimits(plan.limits);
    const slug = normalizePlanSlug(plan.slug);

    appendLimitFeatures(featureList, limits);
    appendPlanBonusFeatures(featureList, slug);

    return featureList;
  }

  return getDefaultFeatures(normalizePlanSlug(plan.slug));
}

function getDefaultFeatures(slug: PlanSlug): string[] {
  return DEFAULT_FEATURES_BY_SLUG[slug] || ['Basic features included'];
}

function getPlanStyling(slug: PlanSlug): { color: string; icon: string } {
  return PLAN_STYLING_BY_SLUG[slug] || DEFAULT_PLAN_STYLING;
}

function getDescription(slug: PlanSlug): string {
  return PLAN_DESCRIPTION_BY_SLUG[slug] || DEFAULT_PLAN_DESCRIPTION;
}
