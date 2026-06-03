import { logger } from '@/lib/logger';
import { NextRequest, NextResponse } from 'next/server';
import { createServiceRoleSupabase } from '@/lib/supabase';
import { reserveStockForPayment, checkStockAvailable } from '@/lib/stock';

type JsonRecord = Record<string, unknown>;

type ProductVariantRow = {
  id: string;
  price: number;
  name: string | null;
};

type ProductRow = {
  id: string;
  name: string;
  price: number;
  product_type: 'physical' | 'digital';
  product_variants: ProductVariantRow[] | null;
};

type CustomerRow = {
  id: string;
  bot_id: string;
  email: string | null;
  first_name: string | null;
  phone: string | null;
};

type CreateOrderPayload = {
  bot_id: string;
  store_id: string;
  product_id: string;
  variant_id: string | null;
  quantity: number;
  customer_name: string;
  customer_email: string;
  customer_phone: string | null;
};

type CacheEntry<T> = {
  value: T;
  expiresAt: number;
};

const PRODUCT_CACHE_TTL_MS = 20_000;
const CUSTOMER_CACHE_TTL_MS = 20_000;

const productCache = new Map<string, CacheEntry<ProductRow>>();
const customerCache = new Map<string, CacheEntry<CustomerRow>>();
const productInFlight = new Map<string, Promise<ProductRow | null>>();
const customerInFlight = new Map<string, Promise<CustomerRow | null>>();

function generatePIN(): string {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

function toStringValue(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function toNullableString(value: unknown): string | null {
  const normalized = toStringValue(value);
  return normalized.length > 0 ? normalized : null;
}

function toQuantity(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Math.max(1, Math.trunc(value));
  }
  if (typeof value === 'string') {
    const parsed = Number.parseInt(value, 10);
    if (Number.isFinite(parsed)) {
      return Math.max(1, parsed);
    }
  }
  return 1;
}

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

function clearCustomerCache(botId: string, email: string): void {
  customerCache.delete(`customer:${botId}:${email.toLowerCase()}`);
}

async function loadProduct(productId: string): Promise<ProductRow | null> {
  const cacheKey = `product:${productId}`;
  const cached = getFromCache(productCache, cacheKey);
  if (cached) {
    return cached;
  }

  const inFlight = productInFlight.get(cacheKey);
  if (inFlight) {
    return inFlight;
  }

  const loader = (async (): Promise<ProductRow | null> => {
    const supabase = createServiceRoleSupabase();
    const { data, error } = await supabase.from('products').select('id, name, price, product_type, product_variants(id, price, name)').eq('id', productId).single();
    if (error || !data) {
      return null;
    }

    const product = data as ProductRow;
    setCache(productCache, cacheKey, product, PRODUCT_CACHE_TTL_MS);
    return product;
  })();

  productInFlight.set(cacheKey, loader);
  try {
    return await loader;
  } finally {
    productInFlight.delete(cacheKey);
  }
}

async function loadCustomerByEmail(botId: string, email: string): Promise<CustomerRow | null> {
  const cacheKey = `customer:${botId}:${email.toLowerCase()}`;
  const cached = getFromCache(customerCache, cacheKey);
  if (cached) {
    return cached;
  }

  const inFlight = customerInFlight.get(cacheKey);
  if (inFlight) {
    return inFlight;
  }

  const loader = (async (): Promise<CustomerRow | null> => {
    const supabase = createServiceRoleSupabase();
    const { data, error } = await supabase.from('customers').select('id, bot_id, email, first_name, phone').eq('email', email).eq('bot_id', botId).single();
    if (error || !data) {
      return null;
    }

    const customer = data as CustomerRow;
    setCache(customerCache, cacheKey, customer, CUSTOMER_CACHE_TTL_MS);
    return customer;
  })();

  customerInFlight.set(cacheKey, loader);
  try {
    return await loader;
  } finally {
    customerInFlight.delete(cacheKey);
  }
}

function parsePayload(body: Record<string, unknown>): CreateOrderPayload {
  return {
    bot_id: toStringValue(body.bot_id),
    store_id: toStringValue(body.store_id),
    product_id: toStringValue(body.product_id),
    variant_id: toNullableString(body.variant_id),
    quantity: toQuantity(body.quantity),
    customer_name: toStringValue(body.customer_name),
    customer_email: toStringValue(body.customer_email),
    customer_phone: toNullableString(body.customer_phone)
  };
}

function resolveVariantData(product: ProductRow, variantId: string | null): { price: number; variantName: string | null } {
  let price = product.price;
  let variantName: string | null = null;

  if (variantId) {
    const variant = (product.product_variants ?? []).find((entry) => entry.id === variantId);
    if (variant) {
      price = variant.price;
      variantName = variant.name;
    }
  }

  return { price, variantName };
}

function mergeOrderMetadata(base: unknown, patch: JsonRecord): JsonRecord {
  const metadata = (!base || typeof base !== 'object' || Array.isArray(base)) ? {} : (base as JsonRecord);
  return {
    ...metadata,
    ...patch
  };
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const payload = parsePayload(body);

    if (!payload.bot_id || !payload.store_id || !payload.product_id || !payload.customer_name || !payload.customer_email) {
      return NextResponse.json({ success: false, error: 'Missing required fields' }, { status: 400 });
    }

    const supabase = createServiceRoleSupabase();

    const product = await loadProduct(payload.product_id);
    if (!product) {
      return NextResponse.json({ success: false, error: 'Product not found' }, { status: 404 });
    }

    const { price, variantName } = resolveVariantData(product, payload.variant_id);

    const totalAmount = price * payload.quantity;

    logger.dev('[Storefront] Checking stock availability before order creation');

    const stockCheck = await checkStockAvailable(supabase, {
      productId: payload.product_id,
      variantId: payload.variant_id,
      qty: payload.quantity,
      productType: product.product_type
    });

    if (!stockCheck.ok) {
      logger.error('[Storefront] Insufficient stock:', stockCheck.reason);
      return NextResponse.json({
        success: false,
        error: 'Stok tidak mencukupi. Tersedia: ' + stockCheck.available 
      }, { status: 400 });
    }

    logger.dev('[Storefront] Stock available:', stockCheck.available);

    const accessPin = generatePIN();

    let customer: CustomerRow;
    const existingCustomer = await loadCustomerByEmail(payload.bot_id, payload.customer_email);

    if (existingCustomer) {
      customer = existingCustomer;

      await supabase
        .from('customers')
        .update({
          first_name: payload.customer_name,
          phone: payload.customer_phone,
          updated_at: new Date().toISOString()
        })
        .eq('id', existingCustomer.id);

      clearCustomerCache(payload.bot_id, payload.customer_email);
    } else {
      const { data: newCustomer, error: customerError } = await supabase
        .from('customers')
        .insert({
          bot_id: payload.bot_id,
          telegram_id: 0,
          first_name: payload.customer_name,
          email: payload.customer_email,
          phone: payload.customer_phone,
          status: 'active'
        })
        .select()
        .single();

      if (customerError) {
        logger.error('Failed to create customer:', customerError);
        return NextResponse.json({ success: false, error: 'Failed to create customer' }, { status: 500 });
      }

      customer = newCustomer as CustomerRow;
      clearCustomerCache(payload.bot_id, payload.customer_email);
    }

    const { data: order, error: orderError } = await supabase
      .from('orders')
      .insert({
        store_id: payload.store_id,
        customer_id: customer.id,
        telegram_user_id: 0,
        user_name: payload.customer_name,
        total_amount: totalAmount,
        status: 'pending',
        payment_status: 'pending',
        payment_method: 'qris',
        source: 'website',
        email: payload.customer_email,
        access_pin: accessPin,
        metadata: {
          customer_phone: payload.customer_phone,
          product_name: product.name,
          variant_name: variantName,
          quantity: payload.quantity,
          product_id: payload.product_id,
          variant_id: payload.variant_id
        }
      })
      .select()
      .single();

    if (orderError) {
      logger.error('Failed to create order:', orderError);
      return NextResponse.json({ success: false, error: 'Failed to create order' }, { status: 500 });
    }

    const createdOrder = order as { id: string; metadata: JsonRecord | null };

    const { error: itemError } = await supabase.from('order_items').insert({
      order_id: createdOrder.id,
      product_id: payload.product_id,
      variant_id: payload.variant_id,
      product_name: product.name,
      variant_name: variantName,
      quantity: payload.quantity,
      price: price
    });

    if (itemError) {
      logger.error('Failed to create order item:', itemError);
      await supabase.from('orders').delete().eq('id', createdOrder.id);
      return NextResponse.json({ success: false, error: 'Failed to create order item' }, { status: 500 });
    }

    logger.dev('[Storefront] Reserving stock for QRIS payment');

    const reservationResult = await reserveStockForPayment(supabase, {
      productId: payload.product_id,
      variantId: payload.variant_id,
      qty: payload.quantity,
      productType: product.product_type,
      orderId: createdOrder.id
    });

    if (!reservationResult.ok) {
      logger.error('[Storefront] Stock reservation failed:', reservationResult.reason);
      await supabase.from('order_items').delete().eq('order_id', createdOrder.id);
      await supabase.from('orders').delete().eq('id', createdOrder.id);

      return NextResponse.json({
        success: false,
        error: 'Gagal mereservasi stok. Silakan coba lagi.' 
      }, { status: 500 });
    }

    await supabase
      .from('orders')
      .update({
        metadata: mergeOrderMetadata(createdOrder.metadata, {
          stock_reserved: true,
          stock_reserved_at: new Date().toISOString(),
          reserved_quantity: payload.quantity,
          new_stock: reservationResult.newStock
        })
      })
      .eq('id', createdOrder.id);

    logger.dev('[Storefront] Stock reserved successfully. Order:', createdOrder.id, 'New stock:', reservationResult.newStock);

    return NextResponse.json({
      success: true,
      order: {
        id: createdOrder.id,
        total_amount: totalAmount,
        access_pin: accessPin,
        customer_email: payload.customer_email
      }
    });
  } catch (error) {
    logger.error('Create order error:', error);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}
