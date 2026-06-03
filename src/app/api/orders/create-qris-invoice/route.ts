import { NextRequest, NextResponse } from 'next/server';
import { logger } from '@/lib/logger';
import { createServiceRoleSupabase } from '@/lib/supabase';
import { canCreateTransaction } from '@/lib/plan-enforcement';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const SEKALIPAY_API_KEY = process.env.SEKALIPAY_API_KEY || '';
const SEKALIPAY_BASE_URL = process.env.SEKALIPAY_BASE_URL || '';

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
};

type Product = {
  id: string;
  store_id: string;
  name: string;
  price: number;
  stores?: { user_id: string } | { user_id: string }[];
};

type Store = {
  id: string;
};

type Variant = {
  name: string;
};

type SekalipayResponseData = {
  invoice?: string;
  data?: {
    invoice?: string;
    amount?: number;
    fees?: number;
    qr_link?: string | null;
    payment_link?: string | null;
    qr_code?: string | null;
    payment_url?: string | null;
    expires_at?: string | null;
    status?: string;
  };
  qr_link?: string | null;
  payment_link?: string | null;
  qr_code?: string | null;
  payment_url?: string | null;
  expires_at?: string | null;
};

const LOOKUP_CACHE_TTL_MS = 30_000;
const customerCache = new Map<string, CacheEntry<Customer>>();
const productCache = new Map<string, CacheEntry<Product>>();
const variantCache = new Map<string, CacheEntry<Variant | null>>();
const defaultStoreCache = new Map<string, CacheEntry<Store>>();
const defaultProductCache = new Map<string, CacheEntry<Product>>();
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
      .select('id, telegram_id, bot_id, first_name, email')
      .eq('telegram_id', telegramIdInt)
      .eq('bot_id', botId)
      .single<Customer>();

    if (!customerError && existingCustomer) {
      setCached(customerCache, cacheKey, existingCustomer);
      return existingCustomer;
    }

    const { data: newCustomer, error: createCustomerError } = await supabase
      .from('customers')
      .insert({
        bot_id: botId,
        telegram_id: telegramIdInt,
        first_name: `User ${telegramIdInt}`,
        last_name: null,
        username: null,
        email: null,
        phone: null,
        language_code: 'id',
        balance: 0.0,
        total_orders: 0,
        total_spent: 0.0,
        last_interaction: new Date().toISOString(),
        status: 'active',
        is_admin: false,
        notes: 'Auto-created for payment processing',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      })
      .select('id, telegram_id, bot_id, first_name, email')
      .single<Customer>();

    if (createCustomerError || !newCustomer) {
      throw new Error(createCustomerError?.message || 'Failed to create customer');
    }

    setCached(customerCache, cacheKey, newCustomer);
    return newCustomer;
  });
};

const getProductByIdCached = async (productId: string): Promise<Product | null> => {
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

const getOrCreateDefaultStoreCached = async (): Promise<Store> => {
  const cacheKey = 'default-store';
  const cached = getCached(defaultStoreCache, cacheKey);
  if (cached) {
    return cached;
  }

  return withInFlight(cacheKey, async () => {
    const fromCache = getCached(defaultStoreCache, cacheKey);
    if (fromCache) {
      return fromCache;
    }

    const supabase = createServiceRoleSupabase();
    const { data: existingStore, error: storeError } = await supabase.from('stores').select('id').eq('name', 'Default Store').single<Store>();

    if (!storeError && existingStore) {
      setCached(defaultStoreCache, cacheKey, existingStore);
      return existingStore;
    }

    const { data: newStore, error: createStoreError } = await supabase
      .from('stores')
      .insert({
        name: 'Default Store',
        description: 'Auto-created default store for payments',
        status: 'active',
        user_id: '00000000-0000-0000-0000-000000000000',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      })
      .select('id')
      .single<Store>();

    if (createStoreError || !newStore) {
      throw new Error(createStoreError?.message || 'Failed to create default store');
    }

    setCached(defaultStoreCache, cacheKey, newStore);
    return newStore;
  });
};

const getAnyActiveProductCached = async (): Promise<Product | null> => {
  const cacheKey = 'active-product';
  const cached = getCached(defaultProductCache, cacheKey);
  if (cached) {
    return cached;
  }

  return withInFlight(cacheKey, async () => {
    const fromCache = getCached(defaultProductCache, cacheKey);
    if (fromCache) {
      return fromCache;
    }

    const supabase = createServiceRoleSupabase();
    const { data: existingProducts } = await supabase.from('products').select('*').eq('status', 'active').limit(1);
    const product = (existingProducts && existingProducts.length > 0 ? existingProducts[0] : null) as Product | null;
    if (product) {
      setCached(defaultProductCache, cacheKey, product);
    }
    return product;
  });
};

const createDefaultProductCached = async (totalAmount: number): Promise<Product> => {
  const cacheKey = 'active-product';
  const cached = getCached(defaultProductCache, cacheKey);
  if (cached) {
    return cached;
  }

  return withInFlight(`create-${cacheKey}`, async () => {
    const fromCache = getCached(defaultProductCache, cacheKey);
    if (fromCache) {
      return fromCache;
    }

    const supabase = createServiceRoleSupabase();
    const store = await getOrCreateDefaultStoreCached();

    const { data: newProduct, error: createProductError } = await supabase
      .from('products')
      .insert({
        store_id: store.id,
        name: 'Digital Payment',
        description: 'Default product for payment processing',
        price: totalAmount,
        stock: 999999,
        status: 'active',
        product_type: 'digital',
        category: 'payment',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      })
      .select('*')
      .single<Product>();

    if (createProductError || !newProduct) {
      throw new Error(createProductError?.message || 'Failed to create default product');
    }

    setCached(defaultProductCache, cacheKey, newProduct);
    return newProduct;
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
    const { telegram_user_id, product_id, variant_id, quantity, total_amount, description, bot_id } = await request.json();

    logger.dev('[ProductQRIS] Creating product QRIS invoice:', {
      telegram_user_id,
      product_id,
      variant_id,
      quantity,
      total_amount,
      description,
      bot_id,
      has_variant_id: !!variant_id
    });

    if (!SEKALIPAY_API_KEY || !SEKALIPAY_BASE_URL) {
      logger.error(' [ProductQRIS] Sekalipay configuration missing');
      return NextResponse.json({ success: false, error: 'Payment gateway configuration error' }, { status: 500 });
    }

    logger.dev('[ProductQRIS] Using Sekalipay config:', {
      api_key: SEKALIPAY_API_KEY ? `${SEKALIPAY_API_KEY.substring(0, 8)}...` : 'missing',
      base_url: SEKALIPAY_BASE_URL
    });

    if (!telegram_user_id || !product_id || !quantity || !total_amount || !bot_id) {
      return NextResponse.json(
        { success: false, error: 'Missing required fields (telegram_user_id, product_id, quantity, total_amount, bot_id)' },
        { status: 400 }
      );
    }

    const telegramIdInt = parseInt(telegram_user_id, 10);
    if (isNaN(telegramIdInt)) {
      logger.error(' [ProductQRIS] Invalid telegram_user_id format:', telegram_user_id);
      return NextResponse.json({ success: false, error: 'Invalid telegram_user_id format' }, { status: 400 });
    }

    let adjustedAmount = total_amount;
    if (total_amount < 100) {
      logger.dev(' [ProductQRIS] Amount below minimum, adjusting:', total_amount, '-> 100');
      adjustedAmount = 100;
    }

    const supabase = createServiceRoleSupabase();

    let customer: Customer;
    try {
      customer = await getOrCreateCustomerCached(telegramIdInt, bot_id);
    } catch (error) {
      logger.error(' [ProductQRIS] Failed to create customer:', error);
      return NextResponse.json({ success: false, error: 'Failed to create customer' }, { status: 500 });
    }

    let product = await getProductByIdCached(product_id);

    if (product) {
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
    }

    if (!product) {
      logger.dev('[ProductQRIS] Specific product not found, looking for default...');
      product = await getAnyActiveProductCached();

      if (!product) {
        logger.dev('[ProductQRIS] No products found, creating default setup...');
        try {
          product = await createDefaultProductCached(total_amount);
        } catch (error) {
          logger.error(' [ProductQRIS] Failed to create default product:', error);
          return NextResponse.json({ success: false, error: 'Failed to create default product' }, { status: 500 });
        }
      }
    }

    const timestamp = Date.now();
    const ref_id = `ORDER-${telegram_user_id}-${timestamp}`;

    const sekalipayRequest = {
      user_id: 1,
      ref_id: ref_id,
      code: 'QRIS_CUSTOM',
      payment_code: 'QRIS_CUSTOM',
      amount: adjustedAmount,
      contact: customer.email || 'mail.erzystore@gmail.com'
    };

    logger.dev('[ProductQRIS] Sending request to Sekalipay via proxy (with payment_code):', {
      ...sekalipayRequest,
      has_payment_code: !!sekalipayRequest.payment_code,
      payment_code_value: sekalipayRequest.payment_code
    });

    const sekalipayResult = await fetch(`${SEKALIPAY_BASE_URL}/payment`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'X-APIKEY': SEKALIPAY_API_KEY,
        'User-Agent': 'SaaS-Direct/1.0'
      },
      body: JSON.stringify({
        user_id: sekalipayRequest.user_id,
        ref_id: sekalipayRequest.ref_id,
        code: sekalipayRequest.code,
        payment_code: 'QRIS_CUSTOM',
        amount: sekalipayRequest.amount,
        contact: sekalipayRequest.contact
      })
    });

    const sekalipayData = await sekalipayResult.json();

    const sekalipayResultFormatted = {
      success: sekalipayResult.ok,
      data: sekalipayData as SekalipayResponseData,
      status: sekalipayResult.status,
      error: sekalipayResult.ok ? null : sekalipayData?.message || sekalipayData?.error || `HTTP ${sekalipayResult.status}`
    };

    if (!sekalipayResultFormatted.success) {
      logger.error(' [ProductQRIS] Sekalipay API error (direct call):', {
        error: sekalipayResultFormatted.error,
        status: sekalipayResultFormatted.status,
        data: sekalipayResultFormatted.data
      });

      return NextResponse.json(
        {
          success: false,
          error: 'Payment gateway error (direct)',
          details: sekalipayResultFormatted.error || JSON.stringify(sekalipayResultFormatted.data),
          status_code: sekalipayResultFormatted.status,
          request_data: {
            user_id: sekalipayRequest.user_id,
            ref_id: sekalipayRequest.ref_id,
            code: sekalipayRequest.code,
            payment_code: 'QRIS_CUSTOM',
            amount: sekalipayRequest.amount,
            contact: sekalipayRequest.contact
          }
        },
        { status: 500 }
      );
    }

    const finalSekalipayData = sekalipayResultFormatted.data;

    if (!finalSekalipayData || (!finalSekalipayData.invoice && !finalSekalipayData.data?.invoice)) {
      logger.error(' [ProductQRIS] Invalid Sekalipay response - no invoice:', finalSekalipayData);
      return NextResponse.json({ success: false, error: 'Payment gateway did not return invoice' }, { status: 500 });
    }

    const qrLink = finalSekalipayData.data?.qr_link || finalSekalipayData.qr_link || null;
    const paymentLink = finalSekalipayData.data?.payment_link || finalSekalipayData.payment_link || null;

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
        payment_method: 'qris',
        notes: description || `Product purchase: ${product.name}`,
        metadata: {
          gateway: 'sekalipay',
          sekalipay_invoice: finalSekalipayData.invoice || finalSekalipayData.data?.invoice,
          sekalipay_ref_id: ref_id,
          payment_status: 'pending',
          payment_method: 'QRIS_CUSTOM',
          product_id: product_id,
          variant_id: variant_id,
          product_name: product.name,
          quantity: quantity,
          unit_price: product.price,
          description: description,
          qr_link: qrLink,
          payment_link: paymentLink,
          transaction_type: 'product_purchase',
          created_at: new Date().toISOString()
        }
      })
      .select()
      .single();

    if (orderError || !order) {
      logger.error(' [ProductQRIS] Order creation error:', orderError);
      return NextResponse.json({ success: false, error: 'Failed to create order', details: orderError?.message }, { status: 500 });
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

    const { error: orderItemError } = await supabase.from('order_items').insert(orderItemData);
    if (orderItemError) {
      logger.error(' [ProductQRIS] Order item creation error:', orderItemError);
    }

    const { error: transactionError } = await supabase.from('customer_balance_transactions').insert({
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
        gateway: 'sekalipay',
        sekalipay_invoice: finalSekalipayData.invoice || finalSekalipayData.data?.invoice,
        sekalipay_ref_id: ref_id,
        payment_status: 'pending',
        payment_method: 'QRIS_CUSTOM',
        product_id: product_id,
        variant_id: variant_id,
        product_name: product.name,
        quantity: quantity,
        order_id: order.id,
        transaction_type: 'product_purchase'
      }
    });

    if (transactionError) {
      logger.error(' [ProductQRIS] Transaction record error:', transactionError);
    }

    const invoice = finalSekalipayData.data?.invoice || finalSekalipayData.invoice;

    return NextResponse.json({
      success: true,
      invoice: invoice,
      ref_id: ref_id,
      amount: total_amount,
      adjusted_amount: adjustedAmount,
      total_amount: finalSekalipayData.data?.amount || adjustedAmount,
      fees: finalSekalipayData.data?.fees || 0,
      qr_link: qrLink,
      payment_link: paymentLink,
      qr_code: finalSekalipayData.qr_code || finalSekalipayData.data?.qr_code || null,
      payment_url: finalSekalipayData.payment_url || finalSekalipayData.data?.payment_url || null,
      order_id: order.id,
      expires_at: finalSekalipayData.expires_at || finalSekalipayData.data?.expires_at || null,
      status: finalSekalipayData.data?.status || 'pending',
      amount_adjusted: adjustedAmount !== total_amount
    });
  } catch (error) {
    logger.error(' [ProductQRIS] Create product QRIS invoice error:', error);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}
