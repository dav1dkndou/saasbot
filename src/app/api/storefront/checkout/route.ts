import { logger } from '@/lib/logger';
import { NextRequest, NextResponse } from 'next/server';
import { createServiceRoleSupabase } from '@/lib/supabase';
import { createPayment, getActiveGateway } from '@/lib/payment-gateway';
import type { PaymentMethod, PaymentGateway } from '@/lib/payment-gateway';
import { getOptimalSekalipayMethod, getOptimalSakurupiahMethod } from '@/lib/payment-fee-optimizer';
import { checkStockAvailable } from '@/lib/stock';

type CheckoutItem = {
  productId: string;
  variantId?: string;
  quantity: number;
  price: number;
};

type CheckoutRequest = {
  storeSlug: string;
  customerEmail: string;
  customerName?: string;
  customerPhone?: string;
  paymentMethodId: string;
  items: CheckoutItem[];
};

type BotRow = {
  id: string;
  user_id?: string | null;
  slug?: string | null;
  username?: string | null;
  stores: { id: string; name: string | null }[] | { id: string; name: string | null } | null;
};

type ProductRow = {
  id: string;
  name: string;
  price: number;
  stock: number | null;
  status: string;
  store_id: string | null;
  product_type: string | null;
};

type VariantRow = {
  id: string;
  name: string;
  price: number;
  stock_quantity: number | null;
  is_active: boolean;
};

type ValidatedItem = {
  productId: string;
  variantId: string | null;
  productName: string;
  variantName: string | null;
  quantity: number;
  price: number;
  total: number;
};

type CacheEntry<T> = {
  data: T;
  expiresAt: number;
};

const LOOKUP_CACHE_TTL_MS = 20_000;
const gatewayCache = new Map<string, CacheEntry<PaymentGateway>>();
const botCache = new Map<string, CacheEntry<BotRow | null>>();
const productCache = new Map<string, CacheEntry<ProductRow | null>>();
const variantCache = new Map<string, CacheEntry<VariantRow | null>>();
const inFlight = new Map<string, Promise<unknown>>();

const validPaymentMethods: PaymentMethod[] = ['QRIS', 'QRIS_Customer', 'BRIVA', 'GOPAY', 'QRISC'];

const getCached = <T,>(cache: Map<string, CacheEntry<T>>, key: string): T | null => {
  const entry = cache.get(key);
  if (!entry || entry.expiresAt <= Date.now()) {
    if (entry) {
      cache.delete(key);
    }
    return null;
  }
  return entry.data;
};

const setCached = <T,>(cache: Map<string, CacheEntry<T>>, key: string, data: T): void => {
  cache.set(key, {
    data,
    expiresAt: Date.now() + LOOKUP_CACHE_TTL_MS,
  });
};

const withInFlight = async <T,>(key: string, loader: () => Promise<T>): Promise<T> => {
  const current = inFlight.get(key);
  if (current) {
    return current as Promise<T>;
  }

  const pending = loader().finally(() => {
    inFlight.delete(key);
  });

  inFlight.set(key, pending as Promise<unknown>);
  return pending;
};

const generatePIN = (): string => {
  return Math.floor(100000 + Math.random() * 900000).toString();
};

const getStoreFromBot = (bot: BotRow): { id: string; name: string | null } | null => {
  if (Array.isArray(bot.stores)) {
    return bot.stores[0] || null;
  }
  return bot.stores || null;
};

const toPaymentMethod = (paymentMethodId: string, fallback: PaymentMethod = 'QRIS'): PaymentMethod => {
  const parts = paymentMethodId.split('_');
  const codeRaw = parts.length >= 2 ? parts.slice(1).join('_').toUpperCase() : paymentMethodId.toUpperCase();
  const transformed = codeRaw === 'QRISREALTIME' ? 'QRISC' : codeRaw;

  if (validPaymentMethods.includes(transformed as PaymentMethod)) {
    return transformed as PaymentMethod;
  }

  return fallback;
};

const getGatewayCached = async (): Promise<PaymentGateway> => {
  const key = 'active-gateway';
  const cached = getCached(gatewayCache, key);
  if (cached) {
    return cached;
  }

  return withInFlight(key, async () => {
    const existing = getCached(gatewayCache, key);
    if (existing) {
      return existing;
    }

    const gateway = await getActiveGateway();
    setCached(gatewayCache, key, gateway);
    return gateway;
  });
};

const getBotBySlugCached = async (
  supabase: ReturnType<typeof createServiceRoleSupabase>,
  storeSlug: string,
): Promise<BotRow | null> => {
  const normalizedSlug = storeSlug.toLowerCase();
  const slugKey = `bot:slug:${normalizedSlug}`;
  const usernameKey = `bot:username:${storeSlug}`;

  const slugCached = getCached(botCache, slugKey);
  if (slugCached) {
    return slugCached;
  }

  return withInFlight(slugKey, async () => {
    const existing = getCached(botCache, slugKey);
    if (existing) {
      return existing;
    }

    const slugResult = await supabase
      .from('bots')
      .select('id, user_id, slug, username, stores!inner(id, name)')
      .eq('slug', normalizedSlug)
      .single();

    if (slugResult.data) {
      const bot = slugResult.data as BotRow;
      setCached(botCache, slugKey, bot);
      setCached(botCache, usernameKey, bot);
      return bot;
    }

    const usernameResult = await supabase
      .from('bots')
      .select('id, user_id, slug, username, stores!inner(id, name)')
      .eq('username', storeSlug)
      .single();

    const bot = usernameResult.data ? (usernameResult.data as BotRow) : null;
    setCached(botCache, slugKey, bot);
    if (bot) {
      setCached(botCache, usernameKey, bot);
    }
    return bot;
  });
};

const getProductCached = async (
  supabase: ReturnType<typeof createServiceRoleSupabase>,
  productId: string,
): Promise<ProductRow | null> => {
  const key = `product:${productId}`;
  const cached = getCached(productCache, key);
  if (cached) {
    return cached;
  }

  return withInFlight(key, async () => {
    const existing = getCached(productCache, key);
    if (existing) {
      return existing;
    }

    const { data } = await supabase
      .from('products')
      .select('id, name, price, stock, status, store_id, product_type')
      .eq('id', productId)
      .single();

    const product = data ? (data as ProductRow) : null;
    setCached(productCache, key, product);
    return product;
  });
};

const getVariantCached = async (
  supabase: ReturnType<typeof createServiceRoleSupabase>,
  variantId: string,
  productId: string,
): Promise<VariantRow | null> => {
  const key = `variant:${productId}:${variantId}`;
  const cached = getCached(variantCache, key);
  if (cached) {
    return cached;
  }

  return withInFlight(key, async () => {
    const existing = getCached(variantCache, key);
    if (existing) {
      return existing;
    }

    const { data } = await supabase
      .from('product_variants')
      .select('id, name, price, stock_quantity, is_active')
      .eq('id', variantId)
      .eq('product_id', productId)
      .single();

    const variant = data ? (data as VariantRow) : null;
    setCached(variantCache, key, variant);
    return variant;
  });
};

const validateAndPriceItems = async (
  supabase: ReturnType<typeof createServiceRoleSupabase>,
  storeId: string,
  items: CheckoutItem[],
): Promise<{ subtotal: number; validatedItems: ValidatedItem[] } | { error: string }> => {
  let subtotal = 0;
  const validatedItems: ValidatedItem[] = [];

  for (const item of items) {
    const product = await getProductCached(supabase, item.productId);

    if (!product) {
      return { error: `Produk tidak ditemukan: ${item.productId}` };
    }

    if (product.store_id !== storeId && product.store_id) {
      logger.dev('[Checkout] Product store mismatch:', {
        productStoreId: product.store_id,
        expectedStoreId: storeId,
      });
    }

    if (product.status !== 'active') {
      return { error: `Produk tidak tersedia: ${product.name}` };
    }

    let variantName: string | null = null;
    let finalPrice = product.price;

    if (item.variantId) {
      const variant = await getVariantCached(supabase, item.variantId, item.productId);

      if (!variant) {
        return { error: `Varian tidak ditemukan: ${item.variantId}` };
      }

      if (!variant.is_active) {
        return { error: `Varian tidak aktif: ${variant.name}` };
      }

      variantName = variant.name;
      finalPrice = variant.price;
    }

    const stockCheck = await checkStockAvailable(supabase, {
      productId: item.productId,
      variantId: item.variantId || null,
      qty: item.quantity,
      productType: (product.product_type as 'physical' | 'digital' | null) || 'physical',
    });

    if (!stockCheck.ok) {
      return {
        error: stockCheck.reason || `Stok tidak cukup untuk ${product.name}${variantName ? ` - ${variantName}` : ''}`,
      };
    }

    const itemTotal = finalPrice * item.quantity;
    subtotal += itemTotal;

    validatedItems.push({
      productId: item.productId,
      variantId: item.variantId || null,
      productName: product.name,
      variantName,
      quantity: item.quantity,
      price: finalPrice,
      total: itemTotal,
    });
  }

  return { subtotal, validatedItems };
};

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as CheckoutRequest;
    const { storeSlug, customerEmail, customerName, customerPhone, paymentMethodId, items } = body;

    if (!storeSlug || !customerEmail || !items?.length) {
      return NextResponse.json({ success: false, error: 'Missing required fields' }, { status: 400 });
    }

    const supabase = createServiceRoleSupabase();

    const bot = await getBotBySlugCached(supabase, storeSlug);
    if (!bot) {
      return NextResponse.json({ success: false, error: 'Toko tidak ditemukan' }, { status: 404 });
    }

    const store = getStoreFromBot(bot);
    if (!store?.id) {
      return NextResponse.json({ success: false, error: 'Store tidak terkonfigurasi dengan benar' }, { status: 400 });
    }

    const priced = await validateAndPriceItems(supabase, store.id, items);
    if ('error' in priced) {
      return NextResponse.json({ success: false, error: priced.error }, { status: 400 });
    }

    const { subtotal, validatedItems } = priced;

    const gateway = await getGatewayCached();
    let paymentCode: PaymentMethod = 'QRIS';

    if (paymentMethodId) {
      paymentCode = toPaymentMethod(paymentMethodId, 'QRIS');
    } else if (gateway === 'sekalipay') {
      paymentCode = toPaymentMethod(await getOptimalSekalipayMethod(subtotal), 'QRIS');
    } else {
      paymentCode = toPaymentMethod(await getOptimalSakurupiahMethod(subtotal), 'QRIS');
    }

    const pin = generatePIN();
    const orderNumber = `ORD-${Date.now()}`;

    const { data: order, error: orderError } = await supabase
      .from('orders')
      .insert({
        store_id: store.id,
        customer_id: null,
        telegram_user_id: 0,
        user_name: customerEmail,
        total_amount: subtotal,
        currency: 'IDR',
        status: 'pending',
        payment_status: 'pending',
        payment_method: paymentCode,
        notes: null,
        metadata: {
          source: 'web',
          order_number: orderNumber,
          customer_email: customerEmail,
          customer_name: customerName || '',
          customer_phone: customerPhone || '',
          pin,
          gateway,
          subtotal,
        },
      })
      .select()
      .single();

    if (orderError || !order) {
      logger.error('[Checkout] Failed to create order:', orderError);
      return NextResponse.json({ success: false, error: 'Gagal membuat pesanan' }, { status: 500 });
    }

    const orderItems = validatedItems.map(item => ({
      order_id: order.id,
      product_id: item.productId,
      product_name: item.variantName ? `${item.productName} - ${item.variantName}` : item.productName,
      quantity: item.quantity,
      price: item.price,
      variant_id: item.variantId,
    }));

    const { error: itemsError } = await supabase.from('order_items').insert(orderItems);
    if (itemsError) {
      logger.error('[Checkout] Failed to create order items:', itemsError);
    }

    try {
      const refId = `WEB-${order.id}`;
      const timestamp = Date.now();
      const phoneNumber = customerPhone || `0812${timestamp.toString().slice(-8)}`;

      const paymentResult = await createPayment({
        amount: subtotal,
        ref_id: refId,
        payment_method: paymentCode,
        customer_name: customerName || customerEmail.split('@')[0] || 'Customer',
        customer_email: customerEmail,
        customer_phone: phoneNumber,
        description: `Pesanan ${orderNumber}`,
        metadata: {
          order_id: order.id,
          store_id: store.id,
          source: 'web_checkout',
        },
      });

      await supabase
        .from('orders')
        .update({
          metadata: {
            ...(order.metadata as Record<string, unknown>),
            invoice: paymentResult.invoice,
            qr_link: paymentResult.qr_link,
            payment_link: paymentResult.payment_link,
            expired_at: paymentResult.expired_at,
            payment_fee: paymentResult.fee,
            gateway_ref_id: refId,
            sekalipay_invoice: gateway === 'sekalipay' ? paymentResult.invoice : undefined,
            sekalipay_ref_id: gateway === 'sekalipay' ? refId : undefined,
            sakurupiah_merchant_ref: gateway === 'sakurupiah' ? refId : undefined,
            sakurupiah_trx_id: gateway === 'sakurupiah' ? paymentResult.invoice : undefined,
          },
          total_amount: paymentResult.total,
        })
        .eq('id', order.id);

      return NextResponse.json({
        success: true,
        orderId: order.id,
        orderNumber,
        invoice: paymentResult.invoice,
        qrLink: paymentResult.qr_link,
        paymentLink: paymentResult.payment_link,
        total: paymentResult.total,
        expiredAt: paymentResult.expired_at,
        redirectUrl: `/store/${storeSlug}/checkout/${order.id}`,
      });
    } catch (paymentError) {
      logger.error('[Checkout] Payment creation failed:', paymentError);

      await supabase
        .from('orders')
        .update({
          status: 'cancelled',
          payment_status: 'failed',
          notes: 'Payment creation failed',
        })
        .eq('id', order.id);

      return NextResponse.json({ success: false, error: 'Gagal membuat pembayaran. Silakan coba lagi.' }, { status: 500 });
    }
  } catch (error) {
    logger.error('[Checkout] Error:', error);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}
