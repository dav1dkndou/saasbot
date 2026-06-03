import { NextResponse } from 'next/server';
import { logger } from '@/lib/logger';
import { createServiceRoleSupabase } from '@/lib/supabase';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type CacheEntry<T> = {
  value: T;
  expiresAt: number;
};

type PlanSeed = {
  name: string;
  slug: string;
  price: number;
  billing_cycle: 'monthly' | 'yearly';
  is_active: boolean;
  features: Record<string, unknown>;
  limits: Record<string, unknown>;
};

const plansCache = new Map<string, CacheEntry<unknown>>();
const PLANS_CACHE_TTL_MS = 60_000;
const PLANS_CACHE_KEY = 'subscription:seed-plans:list';

function getCached<T>(key: string): T | null {
  const entry = plansCache.get(key);
  if (!entry) {
    return null;
  }
  if (entry.expiresAt <= Date.now()) {
    plansCache.delete(key);
    return null;
  }
  return entry.value as T;
}

function setCached<T>(key: string, value: T, ttlMs: number): void {
  plansCache.set(key, {
    value,
    expiresAt: Date.now() + ttlMs
  });
}

function deleteCached(key: string): void {
  plansCache.delete(key);
}

const SUBSCRIPTION_PLANS: PlanSeed[] = [
  {
    name: 'Basic Plan',
    slug: 'basic',
    price: 40000,
    billing_cycle: 'monthly',
    is_active: true,
    features: {
      trial_days: 7,
      custom_bot_name: true,
      web_admin_panel: true,
      telegram_admin_panel: true,
      unlimited_digital_products: true,
      payment_gateway: true,
      qris_payment: true,
      bank_transfer: true,
      auto_delivery: true,
      transaction_history: true,
      sales_reports: true,
      email_support: true,
      telegram_group_support: true,
      default_templates: true,
      basic_customization: true,
      digiflazz_integration: false,
      full_branding: false,
      referral_codes: false,
      discount_coupons: false,
      priority_support: false
    },
    limits: {
      bots: 1,
      transactions: 10000,
      excess_fee: 100,
      stores: 1,
      products: 50,
      customization_level: 'basic',
      support_response_time: '24_hours'
    }
  },
  {
    name: 'Pro Plan',
    slug: 'pro',
    price: 80000,
    billing_cycle: 'monthly',
    is_active: true,
    features: {
      trial_days: 7,
      custom_bot_name: true,
      web_admin_panel: true,
      telegram_admin_panel: true,
      unlimited_digital_products: true,
      payment_gateway: true,
      qris_payment: true,
      bank_transfer: true,
      auto_delivery: true,
      transaction_history: true,
      sales_reports: true,
      email_support: true,
      telegram_group_support: true,
      digiflazz_integration: true,
      full_branding: true,
      custom_templates: true,
      logo_customization: true,
      message_customization: true,
      referral_codes: true,
      discount_coupons: true,
      priority_support: true,
      multi_store: true
    },
    limits: {
      bots: 3,
      transactions: -1,
      excess_fee: 0,
      stores: 3,
      products: -1,
      customization_level: 'full',
      support_response_time: '2_hours'
    }
  }
];

export async function POST() {
  try {
    const supabase = createServiceRoleSupabase();

    const { data: existingPlans } = await supabase.from('subscription_plans').select('slug');

    const existingSlugs = new Set((existingPlans || []).map(p => p.slug));
    const results: Array<{ slug: string; status: string; error?: string; data?: unknown }> = [];

    for (const plan of SUBSCRIPTION_PLANS) {
      if (!existingSlugs.has(plan.slug)) {
        const { data, error } = await supabase.from('subscription_plans').insert([plan]).select().single();

        if (error) {
          logger.error(`[SeedPlans] Error inserting plan ${plan.slug}:`, error);
          results.push({ slug: plan.slug, status: 'error', error: error.message });
        } else {
          results.push({ slug: plan.slug, status: 'created', data });
        }
      } else {
        results.push({ slug: plan.slug, status: 'exists' });
      }
    }

    deleteCached(PLANS_CACHE_KEY);

    return NextResponse.json({
      success: true,
      message: 'Subscription plans seeded successfully',
      results
    });
  } catch (error) {
    logger.error('[SeedPlans] Seed plans error:', error);
    return NextResponse.json(
      {
        success: false,
        error: 'Failed to seed subscription plans',
        details: error instanceof Error ? error.message : 'Unknown error'
      },
      { status: 500 }
    );
  }
}

export async function GET() {
  try {
    const cached = getCached<{ plans: unknown[]; count: number }>(PLANS_CACHE_KEY);
    if (cached) {
      return NextResponse.json({ success: true, plans: cached.plans, count: cached.count });
    }

    const supabase = createServiceRoleSupabase();
    const { data: plans, error } = await supabase.from('subscription_plans').select('*').order('price', { ascending: true });

    if (error) {
      throw error;
    }

    const payload = {
      plans: plans || [],
      count: plans?.length || 0
    };

    setCached(PLANS_CACHE_KEY, payload, PLANS_CACHE_TTL_MS);

    return NextResponse.json({
      success: true,
      plans: payload.plans,
      count: payload.count
    });
  } catch (error) {
    logger.error('[SeedPlans] Get plans error:', error);
    return NextResponse.json(
      {
        success: false,
        error: 'Failed to fetch subscription plans',
        details: error instanceof Error ? error.message : 'Unknown error'
      },
      { status: 500 }
    );
  }
}
