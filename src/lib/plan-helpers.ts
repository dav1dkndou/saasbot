import { logger } from './logger';

type NormalizedPlanSlug = 'free' | 'basic' | 'pro';

const BILLING_CYCLE_SUFFIX_PATTERN = /_monthly|_yearly/g;

const PLAN_ALIAS_MAP: Record<string, NormalizedPlanSlug> = {
  free: 'free',
  trial: 'free',
  basic: 'basic',
  starter: 'basic',
  pro: 'pro',
  professional: 'pro',
  premium: 'pro',
  enterprise: 'pro'
};

export function normalizePlanSlug(slug: string): 'free' | 'basic' | 'pro' {
  const lower = slug.toLowerCase();
  const basePlan = lower.replace(BILLING_CYCLE_SUFFIX_PATTERN, '');
  const mappedPlan = PLAN_ALIAS_MAP[basePlan];

  if (mappedPlan) {
    return mappedPlan;
  }

  logger.warn(`Unknown plan slug "${slug}", defaulting to "free"`);
  return 'free';
}
