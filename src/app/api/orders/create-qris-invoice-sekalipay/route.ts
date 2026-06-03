import { logger } from '@/lib/logger';
import { NextRequest, NextResponse } from 'next/server';
import { createServiceRoleSupabase } from '@/lib/supabase';
import { createSekalipayPayment } from '@/lib/sekalipay-proxy';
import { canCreateTransaction } from '@/lib/plan-enforcement';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type CacheEntry<T> = {
  data: T;
  expiresAt: number;
};

type Customer = {
  id: string;
  telegram_id: number;
  bot_id: string;
  first_name: string | null;
  email: string | null;
  phone: string | null;
};

type Product = {
  id: string;
  store_id: string;
  name: string;
  price: number;
  stores: { user_id: string } | { user_id: string }[];
};

type Variant = {
  name: string;
};

const LOOKUP_CACHE_TTL_MS = 30_000;
const customerCache = new Map<string, CacheEntry<Customer>>();
const productCache = new Map<string, CacheEntry<Product>>();
const variantCache = new Map<string, CacheEntry<Variant | null>>();
const inFlightRequests = new Map<string, Promise<unknown>>();

const getCached = <T>(cache: Map<string, CacheEntry<T>>, key: string): T | null => {
  const entry = cache.get(key);
  if (!entry || entry.expiresAt <= Date.now()) {
    if (entry) {
      cache.delete(key);
    }
    return null;
  }
  return entry.data;
};

const setCached = <T>(cache: Map<string, CacheEntry<T>>, key: string, data: T) => {
  cache.set(key, {
    data,
    expiresAt: Date.now() + LOOKUP_CACHE_TTL_MS
  });
};

const withInFlight = async <T>(key: string, loader: () => Promise<T>): Promise<T> => {
  const existing = inFlightRequests.get(key);
  if (existing) {
    return existing as Promise<T>;
  }

  const pending = loader().finally(() => {
    inFlightRequests.delete(key);
  });
  inFlightRequests.set(key, pending as Promise<unknown>);
  return pending;
};

const getStoreUserId = (product: Product): string | null => {
  const storeData = Array.isArray(product.stores) ? product.stores[0] : product.stores;
  return storeData?.user_id || null;
};

const getOrCreateCustomerCached = async (telegramIdInt: number, botId: string): Promise<Customer> => {
  const cacheKey = `${telegramIdInt}:${botId}`;
  const cached = getCached(customerCache, cacheKey);
  if (cached) {
    return cached;
  }

  return withInFlight(`customer:${cacheKey}`, async () => {
    const fromCache = getCached(customerCache, cacheKey);
    if (fromCache) {
      return fromCache;
    }

    const supabase = createServiceRoleSupabase();
    const { data: existingCustomer, error: customerError } = await supabase
      .from('customers')
      .select('id, telegram_id, bot_id, first_name, email, phone')
      .eq('telegram_id', telegramIdInt)
      .eq('bot_id', botId)
      .single<Customer>();

    if (!customerError && existingCustomer) {
      setCached(customerCache, cacheKey, existingCustomer);
      return existingCustomer;
    }

    logger.dev('[Order-Sekalipay] Creating new customer');

    const { data: newCustomer, error: createError } = await supabase
      .from('customers')
      .insert({
        bot_id: botId,
        telegram_id: telegramIdInt,
        first_name: `User ${telegramIdInt}`,
        language_code: 'id',
        balance: 0.0,
        status: 'active',
        notes: 'Auto-created for Sekalipay order',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      })
      .select('id, telegram_id, bot_id, first_name, email, phone')
      .single<Customer>();

    if (createError || !newCustomer) {
      throw new Error('Failed to create customer');
    }

    setCached(customerCache, cacheKey, newCustomer);
    return newCustomer;
  });
};

const getProductCached = async (productId: string): Promise<Product | null> => {
  const cached = getCached(productCache, productId);
  if (cached) {
    return cached;
  }

  return withInFlight(`product:${productId}`, async () => {
    const fromCache = getCached(productCache, productId);
    if (fromCache) {
      return fromCache;
    }

    const supabase = createServiceRoleSupabase();
    const { data: product, error } = await supabase
      .from('products')
      .select('*, stores!inner(user_id)')
      .eq('id', productId)
      .single<Product>();

    if (error || !product) {
      return null;
    }

    setCached(productCache, productId, product);
    return product;
  });
};

const getVariantCached = async (variantId: string): Promise<Variant | null> => {
  const cached = getCached(variantCache, variantId);
  if (cached !== null) {
    return cached;
  }

  return withInFlight(`variant:${variantId}`, async () => {
    const fromCache = getCached(variantCache, variantId);
    if (fromCache !== null) {
      return fromCache;
    }

    const supabase = createServiceRoleSupabase();
    const { data: variant } = await supabase.from('product_variants').select('name').eq('id', variantId).single<Variant>();
    const payload = variant || null;
    setCached(variantCache, variantId, payload);
    return payload;
  });
};

export async function POST(request: NextRequest) {
  try {
    const { telegram_user_id, product_id, variant_id, quantity, total_amount, description, bot_id, payment_method, reserved_account_ids } = await request.json();

    logger.dev('[Order-Sekalipay] Creating order invoice:', {
      telegram_user_id,
      product_id,
      variant_id,
      quantity,
      total_amount,
      payment_method,
      bot_id,
      reserved_account_ids_count: reserved_account_ids?.length || 0
    });

    if (!telegram_user_id || !product_id || !quantity || !total_amount || !bot_id) {
      return NextResponse.json({ success: false, error: 'Missing required fields' }, { status: 400 });
    }

    if (total_amount < 100) {
      return NextResponse.json({ success: false, error: 'Minimum amount is Rp 100' }, { status: 400 });
    }

    const supabase = createServiceRoleSupabase();

    const telegramIdInt = parseInt(telegram_user_id, 10);
    if (isNaN(telegramIdInt)) {
      return NextResponse.json({ success: false, error: 'Invalid telegram_user_id format' }, { status: 400 });
    }

    let customer: Customer;
    try {
      customer = await getOrCreateCustomerCached(telegramIdInt, bot_id);
    } catch (error) {
      logger.error(' [Order-Sekalipay] Failed to create customer:', error);
      return NextResponse.json({ success: false, error: 'Failed to create customer' }, { status: 500 });
    }

    const product = await getProductCached(product_id);

    if (!product) {
      logger.error(' [Order-Sekalipay] Product not found');
      return NextResponse.json({ success: false, error: 'Product not found' }, { status: 404 });
    }

    const storeUserId = getStoreUserId(product);
    if (storeUserId) {
      const transactionCheck = await canCreateTransaction(supabase, storeUserId);
      if (!transactionCheck.allowed) {
        return NextResponse.json(
          { success: false, error: transactionCheck.error || 'Seller has reached transaction limit' },
          { status: 403 }
        );
      }
    }

    const timestamp = Date.now();
    const ref_id = `ORDER-${telegram_user_id}-${timestamp}`;

    let paymentCode = 'QRIS';
    try {
      const { getOptimalSekalipayMethod } = await import('@/lib/payment-fee-optimizer');
      paymentCode = await getOptimalSekalipayMethod(total_amount);
      logger.dev('[Order-Sekalipay] Optimized payment code selected:', paymentCode);
    } catch (error) {
      logger.warn('[Order-Sekalipay] Failed to optimize payment method, using default QRIS:', error);
    }

    const sekalipayResponse = await createSekalipayPayment({
      merchant_ref_id: ref_id,
      amount: total_amount,
      payment_code: paymentCode,
      customer_name: customer.first_name || `User ${telegramIdInt}`,
      customer_email: customer.email || `customer${telegramIdInt}@example.com`,
      customer_phone: customer.phone || `08${telegramIdInt.toString().slice(-10).padStart(10, '0')}`,
      metadata: {
        telegram_user_id: telegram_user_id,
        bot_id: bot_id,
        customer_id: customer.id,
        product_id: product_id,
        variant_id: variant_id,
        quantity: quantity,
        transaction_type: 'product_order'
      }
    });

    if (!sekalipayResponse.status) {
      logger.error(' [Order-Sekalipay] Payment creation failed:', sekalipayResponse.message);
      return NextResponse.json({ success: false, error: sekalipayResponse.message || 'Payment gateway error' }, { status: 500 });
    }

    const paymentData = sekalipayResponse.data;
    logger.dev('[Order-Sekalipay] Payment created:', paymentData.invoice);

    const { data: order, error: orderError } = await supabase
      .from('orders')
      .insert({
        store_id: product.store_id,
        customer_id: customer.id,
        telegram_user_id: telegram_user_id,
        user_name: customer.first_name || 'Unknown',
        total_amount: total_amount,
        currency: 'IDR',
        status: 'pending',
        payment_status: 'pending',
        payment_method: paymentCode.toLowerCase(),
        notes: description || `Product purchase: ${product.name}`,
        metadata: {
          sekalipay_ref_id: ref_id,
          sekalipay_invoice: paymentData.invoice,
          payment_code: paymentCode,
          payment_link: paymentData.payment_link,
          qr_link: paymentData.qr_link,
          fee: paymentData.fee,
          total: paymentData.total,
          expired_at: paymentData.expired_at,
          gateway: 'sekalipay',
          product_id: product_id,
          variant_id: variant_id,
          product_name: product.name,
          quantity: quantity,
          unit_price: product.price,
          transaction_type: 'product_order',
          reserved_account_ids: reserved_account_ids || []
        }
      })
      .select()
      .single();

    if (orderError || !order) {
      logger.error(' [Order-Sekalipay] Order creation error:', orderError);
      logger.error(' [Order-Sekalipay] CRITICAL: Payment created but order failed. Invoice:', paymentData.invoice);
      return NextResponse.json({ success: false, error: 'Failed to create order' }, { status: 500 });
    }

    const orderItemData: {
      order_id: string;
      product_id: string;
      product_name: string;
      quantity: number;
      price: number;
      variant_id?: string;
      variant_name?: string | null;
    } = {
      order_id: order.id,
      product_id: product_id,
      product_name: product.name,
      quantity: quantity,
      price: product.price
    };

    if (variant_id) {
      const variant = await getVariantCached(variant_id);

      orderItemData.variant_id = variant_id;
      orderItemData.variant_name = variant?.name || null;
    }

    await supabase.from('order_items').insert(orderItemData);

    await supabase.from('customer_balance_transactions').insert({
      customer_id: customer.id,
      telegram_user_id: telegram_user_id,
      type: 'debit',
      amount: total_amount,
      balance_before: 0,
      balance_after: 0,
      description: description || `Product purchase: ${product.name}`,
      reference_type: 'order',
      reference_id: order.id,
      metadata: {
        sekalipay_invoice: paymentData.invoice,
        sekalipay_ref_id: ref_id,
        payment_code: paymentData.payment_code,
        payment_status: 'pending',
        gateway: 'sekalipay',
        product_id: product_id,
        variant_id: variant_id,
        product_name: product.name,
        quantity: quantity,
        order_id: order.id,
        transaction_type: 'product_order'
      }
    });

    return NextResponse.json({
      success: true,
      invoice: paymentData.invoice,
      ref_id: ref_id,
      amount: paymentData.amount,
      fee: paymentData.fee,
      total: paymentData.total,
      payment_code: paymentData.payment_code,
      payment_link: paymentData.payment_link,
      qr_link: paymentData.qr_link,
      order_id: order.id,
      expired_at: paymentData.expired_at,
      status: paymentData.status
    });
  } catch (error) {
    logger.error(' [Order-Sekalipay] Error:', error);
    return NextResponse.json({ success: false, error: 'Internal server error', details: error instanceof Error ? error.message : String(error) }, { status: 500 });
  }
}
