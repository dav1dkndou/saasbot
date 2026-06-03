import { logger } from '@/lib/logger';
import { NextRequest, NextResponse } from 'next/server';
import { createServiceRoleSupabase } from '@/lib/supabase';
import { createTelegramBot } from '@/lib/telegram';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type JsonResult = { body: unknown; status: number };

type ActivationCode = {
  admin_telegram_id?: number;
  admin_name?: string;
  status?: string;
};

type StoreInfo = {
  id?: string;
  name?: string;
  bots?: {
    telegram_token?: string;
    admin_activation_codes?: ActivationCode[];
  };
};

type ProductInfo = {
  id?: string;
  name?: string;
  stores?: StoreInfo;
};

const CACHE_TTL_MS = 60_000;
let lastExecution: { result: JsonResult; expiresAt: number } | null = null;
let inFlightExecution: Promise<JsonResult> | null = null;

function nowMs(): number {
  return Date.now();
}

function json(body: unknown, status = 200): JsonResult {
  return { body, status };
}

function isAuthorized(request: NextRequest): boolean {
  const authHeader = request.headers.get('authorization');
  const cronSecret = process.env.CRON_SECRET;
  return !!cronSecret && authHeader === `Bearer ${cronSecret}`;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : undefined;
}

function parseProductInfo(input: unknown): ProductInfo | undefined {
  const product = asRecord(input);
  if (!product) {
    return undefined;
  }

  const storesRaw = asRecord(product.stores);
  const botsRaw = asRecord(storesRaw?.bots);
  const activationCodesRaw = Array.isArray(botsRaw?.admin_activation_codes) ? botsRaw?.admin_activation_codes : [];

  const activationCodes = activationCodesRaw.reduce<ActivationCode[]>((acc, code) => {
      const item = asRecord(code);
      if (!item) {
        return acc;
      }

      acc.push({
        admin_telegram_id: typeof item.admin_telegram_id === 'number' ? item.admin_telegram_id : undefined,
        admin_name: typeof item.admin_name === 'string' ? item.admin_name : undefined,
        status: typeof item.status === 'string' ? item.status : undefined
      });

      return acc;
    }, []);

  const stores: StoreInfo = {
    id: typeof storesRaw?.id === 'string' ? storesRaw.id : undefined,
    name: typeof storesRaw?.name === 'string' ? storesRaw.name : undefined,
    bots: {
      telegram_token: typeof botsRaw?.telegram_token === 'string' ? botsRaw.telegram_token : undefined,
      admin_activation_codes: activationCodes
    }
  };

  return {
    id: typeof product.id === 'string' ? product.id : undefined,
    name: typeof product.name === 'string' ? product.name : undefined,
    stores
  };
}

function parseVariantName(input: unknown): string | null {
  const variant = asRecord(input);
  if (!variant) {
    return null;
  }

  return typeof variant.name === 'string' ? variant.name : null;
}

async function executeWithCache(run: () => Promise<JsonResult>): Promise<JsonResult> {
  const cached = lastExecution;
  const ts = nowMs();
  if (cached && cached.expiresAt > ts) {
    return cached.result;
  }

  if (inFlightExecution) {
    return inFlightExecution;
  }

  inFlightExecution = run()
    .then((result) => {
      lastExecution = { result, expiresAt: nowMs() + CACHE_TTL_MS };
      return result;
    })
    .finally(() => {
      inFlightExecution = null;
    });

  return inFlightExecution;
}

export async function GET(_request: NextRequest) {
  try {
    if (!isAuthorized(_request)) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const result = await executeWithCache(async () => {

    logger.dev('[MarkExpired] Starting cron job...');

    const supabase = createServiceRoleSupabase();

    if (!supabase) {
      logger.error('[MarkExpired] Failed to create Supabase client');
      return NextResponse.json(
        {
          success: false,
          error: 'Failed to create Supabase client'
        },
        { status: 500 }
      );
    }

    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const sevenDaysLater = new Date(today);
    sevenDaysLater.setDate(sevenDaysLater.getDate() + 7);


    const { data: expiredAccounts, error: expiredError } = await supabase
      .from('product_accounts')
      .select(
        `
        id,
        email,
        expired_date,
        product_id,
        variant_id,
        product_variants (
          name
        ),
        products!inner (
          id,
          name,
          store_id,
          stores!inner (
            id,
            name,
            bot_id,
            user_id,
            bots!inner (
              id,
              telegram_token,
              admin_activation_codes (
                admin_telegram_id,
                admin_name,
                status
              )
            )
          )
        )
      `
      )
      .not('expired_date', 'is', null)
      .lte('expired_date', now.toISOString())
      .in('status', ['available', 'reserved']);

    if (expiredError) {
      logger.error(' [MarkExpired] Error fetching expired accounts:', expiredError);
      logger.dev(' [MarkExpired] Continuing without expired accounts processing');
    }

    logger.dev(`[MarkExpired] Found ${expiredAccounts?.length || 0} expired accounts`);

    if (!expiredAccounts || expiredAccounts.length === 0) {
      logger.dev(' [MarkExpired] No expired accounts found, skipping to expiring soon check');
    }

    let markedCount = 0;
    const affectedProducts = new Map<
      string,
      {
        product_id: string;
        product_name: string;
        store_id: string;
        store_name: string;
        bot_token: string | null;
        admin_telegram_id: number | null;
        admin_name: string | null;
        expired_count: number;
        expired_accounts: Array<{ email: string; variant_name: string | null }>;
      }
    >();

    if (expiredAccounts && expiredAccounts.length > 0) {
      const accountIds = expiredAccounts.map(acc => acc.id);

      const { error: updateError } = await supabase.from('product_accounts').update({ status: 'expired' }).in('id', accountIds);

      if (updateError) {
        logger.error(' [MarkExpired] Error updating account status:', updateError);
      } else {
        markedCount = accountIds.length;
        logger.dev(`[MarkExpired] Marked ${markedCount} accounts as expired`);
      }

      for (const account of expiredAccounts) {
        const product = parseProductInfo(account.products);
        if (!product || !product.stores) continue;

        const store = product.stores;
        if (!product.id || !product.name || !store.id || !store.name) continue;
        const productKey = product.id;

        if (!affectedProducts.has(productKey)) {
          const adminActivationCode = store.bots?.admin_activation_codes?.find((code) => code.status === 'used');

          affectedProducts.set(productKey, {
            product_id: product.id,
            product_name: product.name,
            store_id: store.id,
            store_name: store.name,
            bot_token: store.bots?.telegram_token || null,
            admin_telegram_id: adminActivationCode?.admin_telegram_id || null,
            admin_name: adminActivationCode?.admin_name || null,
            expired_count: 0,
            expired_accounts: []
          });
        }

        const productData = affectedProducts.get(productKey)!;
        productData.expired_count++;

        const variantName = account.variant_id ? parseVariantName(account.product_variants) : null;
        productData.expired_accounts.push({ email: account.email, variant_name: variantName });
      }
    }

    logger.dev('[MarkExpired] Step 2: Updating product stock counts...');

    const updatedProducts: string[] = [];
    for (const [productId, productData] of affectedProducts) {
      const { count } = await supabase.from('product_accounts').select('*', { count: 'exact', head: true }).eq('product_id', productId).eq('status', 'available');

      await supabase
        .from('products')
        .update({ available_accounts: count || 0 })
        .eq('id', productId);

      updatedProducts.push(productId);
      logger.dev(`[MarkExpired] Updated stock for product ${productData.product_name}: ${count || 0} available`);
    }

    logger.dev('[MarkExpired] Step 3: Checking accounts expiring soon...');

    const { data: expiringSoonAccounts, error: expiringSoonError } = await supabase
      .from('product_accounts')
      .select(
        `
        id,
        email,
        expired_date,
        product_id,
        variant_id,
        product_variants (
          name
        ),
        products!inner (
          id,
          name,
          store_id,
          stores!inner (
            id,
            name,
            bot_id,
            user_id,
            bots!inner (
              id,
              telegram_token,
              admin_activation_codes (
                admin_telegram_id,
                admin_name,
                status
              )
            )
          )
        )
      `
      )
      .not('expired_date', 'is', null)
      .gt('expired_date', now.toISOString())
      .lte('expired_date', sevenDaysLater.toISOString())
      .eq('status', 'available');

    if (expiringSoonError) {
      logger.error(' [MarkExpired] Error fetching expiring soon accounts:', expiringSoonError);
      logger.dev(' [MarkExpired] Continuing without expiring soon processing');
    }

    logger.dev(`[MarkExpired] Found ${expiringSoonAccounts?.length || 0} accounts expiring within 7 days`);

    if (!expiringSoonAccounts || expiringSoonAccounts.length === 0) {
      logger.dev(' [MarkExpired] No expiring soon accounts found');
    }

    const expiringSoonByProduct = new Map<
      string,
      {
        product_id: string;
        product_name: string;
        store_id: string;
        store_name: string;
        bot_token: string | null;
        admin_telegram_id: number | null;
        admin_name: string | null;
        accounts: Array<{ email: string; days_left: number; expired_date: string; variant_name: string | null }>;
      }
    >();

    if (expiringSoonAccounts && expiringSoonAccounts.length > 0) {
      for (const account of expiringSoonAccounts) {
        const product = parseProductInfo(account.products);
        if (!product || !product.stores) continue;

        const store = product.stores;
        if (!product.id || !product.name || !store.id || !store.name) continue;
        const productKey = product.id;

        if (!expiringSoonByProduct.has(productKey)) {
          const adminActivationCode = store.bots?.admin_activation_codes?.find((code) => code.status === 'used');

          expiringSoonByProduct.set(productKey, {
            product_id: product.id,
            product_name: product.name,
            store_id: store.id,
            store_name: store.name,
            bot_token: store.bots?.telegram_token || null,
            admin_telegram_id: adminActivationCode?.admin_telegram_id || null,
            admin_name: adminActivationCode?.admin_name || null,
            accounts: []
          });
        }

        const expiredDate = new Date(account.expired_date!);
        const daysLeft = Math.ceil((expiredDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));

        const productData = expiringSoonByProduct.get(productKey)!;
        const variantName = account.variant_id ? parseVariantName(account.product_variants) : null;
        productData.accounts.push({
          email: account.email,
          days_left: daysLeft,
          expired_date: account.expired_date!,
          variant_name: variantName
        });
      }
    }

    logger.dev('[MarkExpired] Step 4: Sending Telegram notifications...');

    const notifications = {
      expired_sent: 0,
      expiring_soon_sent: 0,
      zero_stock_sent: 0,
      failed: 0
    };

    for (const [productId, productData] of affectedProducts) {
      if (!productData.bot_token || !productData.admin_telegram_id) {
        logger.dev(` [MarkExpired] No bot token or admin_telegram_id for product ${productData.product_name}, skipping notification`);
        continue;
      }

      try {
        const botManager = createTelegramBot({ token: productData.bot_token });

        const { count: currentStock } = await supabase.from('product_accounts').select('*', { count: 'exact', head: true }).eq('product_id', productId).eq('status', 'available');

        const isZeroStock = (currentStock || 0) === 0;

        let message = '';

        if (isZeroStock) {
          message = `[URGENT] STOK HABIS\n\n`;
          message += `Store: ${productData.store_name}\n`;
          message += `Produk: ${productData.product_name}\n\n`;
          message += `Semua akun telah expired!\n`;
          message += `Stock tersedia: 0 akun\n\n`;
          message += `PRODUK TIDAK BISA DIJUAL\n`;
          message += `Segera tambah stok baru!`;
        } else {
          message = `[NOTIFIKASI] AKUN EXPIRED\n\n`;
          message += `Store: ${productData.store_name}\n`;
          message += `Produk: ${productData.product_name}\n\n`;
          message += `${productData.expired_count} akun telah expired hari ini:\n\n`;

          const byVariant = new Map<string, string[]>();
          productData.expired_accounts.forEach(acc => {
            const key = acc.variant_name || 'Tanpa Varian';
            if (!byVariant.has(key)) {
              byVariant.set(key, []);
            }
            byVariant.get(key)!.push(acc.email);
          });

          for (const [variantName, emails] of byVariant) {
            if (variantName !== 'Tanpa Varian') {
              message += `Varian: ${variantName}\n`;
            }
            const displayEmails = emails.slice(0, 3);
            displayEmails.forEach(email => {
              message += ` - ${email}\n`;
            });
            if (emails.length > 3) {
              message += ` ... dan ${emails.length - 3} lainnya\n`;
            }
            message += `\n`;
          }

          message += `Stock tersedia: ${currentStock || 0} akun\n`;
          message += `Stok berkurang! Tambah akun baru jika diperlukan.`;
        }

        await botManager.sendMessage(productData.admin_telegram_id.toString(), message);

        if (isZeroStock) {
          notifications.zero_stock_sent++;
        } else {
          notifications.expired_sent++;
        }

        logger.dev(`[MarkExpired] Sent expired notification to admin ${productData.admin_telegram_id} (${productData.admin_name}) for product ${productData.product_name}`);
      } catch (error) {
        logger.error(` [MarkExpired] Failed to send expired notification:`, error);
        notifications.failed++;
      }
    }

    for (const [_productId, productData] of expiringSoonByProduct) {
      if (!productData.bot_token || !productData.admin_telegram_id) {
        logger.dev(` [MarkExpired] No bot token or admin_telegram_id for product ${productData.product_name}, skipping notification`);
        continue;
      }

      try {
        const botManager = createTelegramBot({ token: productData.bot_token });

        let message = `[PERINGATAN] AKUN AKAN EXPIRED\n\n`;
        message += `Store: ${productData.store_name}\n`;
        message += `Produk: ${productData.product_name}\n\n`;
        message += `${productData.accounts.length} akun akan expired dalam 7 hari:\n\n`;

        const byVariant = new Map<string, typeof productData.accounts>();
        productData.accounts.forEach(acc => {
          const key = acc.variant_name || 'Tanpa Varian';
          if (!byVariant.has(key)) {
            byVariant.set(key, []);
          }
          byVariant.get(key)!.push(acc);
        });

        for (const [variantName, accounts] of byVariant) {
          if (variantName !== 'Tanpa Varian') {
            message += `Varian: ${variantName}\n`;
          }

          const sortedAccounts = accounts.sort((a, b) => a.days_left - b.days_left);
          const displayAccounts = sortedAccounts.slice(0, 3);

          displayAccounts.forEach(acc => {
            message += ` - ${acc.email} (${acc.days_left} hari lagi)\n`;
          });

          if (accounts.length > 3) {
            message += ` ... dan ${accounts.length - 3} lainnya\n`;
          }
          message += `\n`;
        }

        const earliestAccount = productData.accounts.sort((a, b) => a.days_left - b.days_left)[0];
        const expiredDate = new Date(earliestAccount.expired_date);
        message += `Expired Date Terdekat: ${expiredDate.toLocaleDateString('id-ID')}\n`;
        message += `Segera tambah stok baru!`;

        await botManager.sendMessage(productData.admin_telegram_id.toString(), message);

        notifications.expiring_soon_sent++;
        logger.dev(`[MarkExpired] Sent expiring soon notification to admin ${productData.admin_telegram_id} (${productData.admin_name}) for product ${productData.product_name}`);
      } catch (error) {
        logger.error(` [MarkExpired] Failed to send expiring soon notification:`, error);
        notifications.failed++;
      }
    }

    const summary = {
      success: true,
      timestamp: now.toISOString(),
      results: {
        expired_accounts_marked: markedCount,
        products_updated: updatedProducts.length,
        expiring_soon_accounts: expiringSoonAccounts?.length || 0,
        notifications: notifications
      },
      details: {
        affected_products: Array.from(affectedProducts.values()).map(p => ({
          product_name: p.product_name,
          store_name: p.store_name,
          expired_count: p.expired_count
        })),
        expiring_soon_products: Array.from(expiringSoonByProduct.values()).map(p => ({
          product_name: p.product_name,
          store_name: p.store_name,
          expiring_count: p.accounts.length
        }))
      }
    };

    logger.dev('[MarkExpired] Cron job completed successfully:', summary);

    return json(summary);
    });

    return NextResponse.json(result.body, { status: result.status });
  } catch (error) {
    logger.error(' [MarkExpired] Cron job error:', error);
    return NextResponse.json(
      {
        success: false,
        error: 'Internal server error',
        details: error instanceof Error ? error.message : 'Unknown error'
      },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  return GET(request);
}
