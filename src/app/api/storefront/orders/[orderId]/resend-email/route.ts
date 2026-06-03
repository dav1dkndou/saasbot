import { logger } from '@/lib/logger';
import { NextResponse } from 'next/server';
import { createServiceRoleSupabase } from '@/lib/supabase';
import { sendOrderPinEmail } from '@/lib/email';

type JsonRecord = Record<string, unknown>;

type OrderItemRow = {
  product_name: string | null;
  quantity: number | null;
  price: number | null;
};

type BotRelation = { slug: string | null };
type StoreRelation = { name: string | null; slug?: string | null; bots?: BotRelation | BotRelation[] | null };

type OrderRow = {
  id: string;
  total_amount: number | null;
  metadata: JsonRecord | null;
  stores: StoreRelation | StoreRelation[] | null;
  order_items: OrderItemRow[] | null;
};

type CacheEntry<T> = {
  value: T;
  expiresAt: number;
};

const ORDER_CACHE_TTL_MS = 20_000;
const orderCache = new Map<string, CacheEntry<OrderRow>>();
const orderInFlight = new Map<string, Promise<OrderRow | null>>();

function asRecord(value: unknown): JsonRecord {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return {};
  }
  return value as JsonRecord;
}

function firstFromRelation<T>(value: T | T[] | null | undefined): T | null {
  if (!value) {
    return null;
  }
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

function toNumber(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string') {
    const parsed = Number.parseFloat(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

function toStringValue(value: unknown, fallback = ''): string {
  if (typeof value === 'string') {
    return value;
  }
  return fallback;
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

async function loadOrder(orderId: string): Promise<OrderRow | null> {
  const cacheKey = `order:${orderId}`;
  const cached = getFromCache(orderCache, cacheKey);
  if (cached) {
    return cached;
  }

  const inFlight = orderInFlight.get(cacheKey);
  if (inFlight) {
    return inFlight;
  }

  const loader = (async (): Promise<OrderRow | null> => {
    const supabase = createServiceRoleSupabase();
    const { data, error } = await supabase
      .from('orders')
      .select(
        `
          *,
          stores!inner(name, bots!inner(slug)),
          order_items(product_name, quantity, price)
        `
      )
      .eq('id', orderId)
      .single();

    if (error) {
      throw error;
    }
    if (!data) {
      return null;
    }

    const order = data as OrderRow;
    setCache(orderCache, cacheKey, order, ORDER_CACHE_TTL_MS);
    return order;
  })();

  orderInFlight.set(cacheKey, loader);
  try {
    return await loader;
  } finally {
    orderInFlight.delete(cacheKey);
  }
}

function resolveStoreSlug(store: StoreRelation | null): string {
  if (!store) {
    return '';
  }

  const botValue = store.bots;
  const bot = firstFromRelation(botValue);
  if (bot?.slug) {
    return bot.slug;
  }

  return toStringValue(store.slug);
}

export async function POST(_request: Request, { params }: { params: Promise<{ orderId: string }> }) {
  try {
    const { orderId } = await params;
    let order: OrderRow | null;
    try {
      order = await loadOrder(orderId);
    } catch (orderError) {
      logger.error(' [ResendEmail] Order not found:', orderError);
      return NextResponse.json(
        {
          success: false,
          error: 'Pesanan tidak ditemukan'
        },
        { status: 404 }
      );
    }

    if (!order) {
      logger.error(' [ResendEmail] Order not found');
      return NextResponse.json(
        {
          success: false,
          error: 'Pesanan tidak ditemukan'
        },
        { status: 404 }
      );
    }

    const metadata = asRecord(order.metadata);
    const customerEmail = toStringValue(metadata.customer_email);

    if (!customerEmail) {
      return NextResponse.json(
        {
          success: false,
          error: 'Email tidak tersedia untuk pesanan ini'
        },
        { status: 400 }
      );
    }

    if (!metadata.pin) {
      return NextResponse.json(
        {
          success: false,
          error: 'PIN tidak tersedia untuk pesanan ini'
        },
        { status: 400 }
      );
    }

    try {
      const store = firstFromRelation(order.stores);
      const storeSlug = resolveStoreSlug(store);
      const appUrl = process.env.NEXT_PUBLIC_APP_URL || '';
      const orderItems = Array.isArray(order.order_items) ? order.order_items : [];

      await sendOrderPinEmail({
        to: customerEmail,
        storeName: toStringValue(store?.name, 'Store'),
        orderNumber: toStringValue(metadata.order_number, `ORD-${orderId.slice(0, 8)}`),
        pin: toStringValue(metadata.pin),
        orderLink: `${appUrl}/store/${storeSlug}/invoice/${orderId}`,
        items: orderItems.map(item => ({
          name: toStringValue(item.product_name),
          quantity: typeof item.quantity === 'number' ? item.quantity : 0,
          price: toNumber(item.price)
        })),
        subtotal: toNumber(metadata.subtotal ?? order.total_amount),
        fee: toNumber(metadata.payment_fee ?? 0),
        total: toNumber(order.total_amount)
      });

      logger.dev('[ResendEmail] Email sent to:', customerEmail);

      return NextResponse.json({
        success: true,
        message: 'Email berhasil dikirim'
      });
    } catch (emailError) {
      logger.error(' [ResendEmail] Failed to send email:', emailError);
      return NextResponse.json(
        {
          success: false,
          error: 'Gagal mengirim email. Silakan coba lagi.'
        },
        { status: 500 }
      );
    }
  } catch (error) {
    logger.error(' [ResendEmail] Error:', error);
    return NextResponse.json(
      {
        success: false,
        error: 'Terjadi kesalahan server'
      },
      { status: 500 }
    );
  }
}
