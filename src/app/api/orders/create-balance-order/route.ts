import { logger } from '@/lib/logger';
import { NextRequest, NextResponse } from 'next/server';
import { createServiceRoleSupabase } from '@/lib/supabase';
import { decrementStockForOrder } from '@/lib/stock';
import { canCreateTransaction } from '@/lib/plan-enforcement';
import { calculateAndRecordPlatformFee } from '@/lib/platform-fee';
import { getInternalApiUrl } from '@/lib/url-utils';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type CacheEntry<T> = {
  data: T;
  expiresAt: number;
};

type CreateBalanceOrderBody = {
  telegram_user_id: string;
  bot_id: string;
  product_id: string;
  variant_id?: string | null;
  quantity: number;
  total_amount: number;
  _payment_method?: string;
  reserved_account_ids?: string[];
};

type Customer = {
  id: string;
  balance: number | null;
  telegram_id: number;
  bot_id: string;
  first_name: string | null;
};

type Product = {
  id: string;
  store_id: string;
  name: string;
  price: number;
  product_type: string;
  stores: { user_id: string } | { user_id: string }[];
};

type Variant = {
  name: string;
  price: number;
};

type AccountRecord = {
  id: string;
  email: string;
  password: string;
  notes?: string | null;
};

type AccountDetail = {
  email: string;
  password: string;
  notes?: string | null;
};

type StockProductType = Parameters<typeof decrementStockForOrder>[1]['productType'];

const VARIANT_CACHE_TTL_MS = 30_000;
const variantCache = new Map<string, CacheEntry<Variant | null>>();
const variantInFlight = new Map<string, Promise<Variant | null>>();

const getCachedVariant = (variantId: string): Variant | null | undefined => {
  const entry = variantCache.get(variantId);
  if (!entry || entry.expiresAt <= Date.now()) {
    if (entry) {
      variantCache.delete(variantId);
    }
    return undefined;
  }
  return entry.data;
};

const setCachedVariant = (variantId: string, variant: Variant | null) => {
  variantCache.set(variantId, {
    data: variant,
    expiresAt: Date.now() + VARIANT_CACHE_TTL_MS
  });
};

const getVariantCached = async (variantId: string): Promise<Variant | null> => {
  const cached = getCachedVariant(variantId);
  if (cached !== undefined) {
    return cached;
  }

  const existing = variantInFlight.get(variantId);
  if (existing) {
    return existing;
  }

  const pending = (async () => {
    const supabase = createServiceRoleSupabase();
    const { data } = await supabase.from('product_variants').select('name, price').eq('id', variantId).single<Variant>();
    const variant = data || null;
    setCachedVariant(variantId, variant);
    return variant;
  })().finally(() => {
    variantInFlight.delete(variantId);
  });

  variantInFlight.set(variantId, pending);
  return pending;
};

const normalizeStores = (stores: Product['stores']): { user_id: string } | null => {
  if (Array.isArray(stores)) {
    return stores[0] || null;
  }
  return stores || null;
};

const toAccountDetails = (accounts: AccountRecord[], clearNotes = false): AccountDetail[] => {
  return accounts.map(account => ({
    email: account.email,
    password: account.password,
    notes: clearNotes ? null : account.notes || null
  }));
};

const normalizeProductType = (value: string): StockProductType => value as StockProductType;

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as CreateBalanceOrderBody;
    const {
      telegram_user_id,
      bot_id,
      product_id,
      variant_id,
      quantity,
      total_amount,
      reserved_account_ids
    } = body;

    logger.dev('[BalanceOrder] Creating balance order:', {
      telegram_user_id,
      bot_id,
      product_id,
      quantity,
      total_amount,
      reserved_account_ids_count: reserved_account_ids?.length || 0
    });

    if (!telegram_user_id || !bot_id || !product_id || !quantity || !total_amount) {
      return NextResponse.json(
        {
          success: false,
          error: 'Missing required fields (telegram_user_id, bot_id, product_id, quantity, total_amount)'
        },
        { status: 400 }
      );
    }

    const telegramIdInt = parseInt(telegram_user_id, 10);
    if (Number.isNaN(telegramIdInt)) {
      logger.error(' [BalanceOrder] Invalid telegram_user_id format:', telegram_user_id);
      return NextResponse.json({ success: false, error: 'Invalid telegram_user_id format' }, { status: 400 });
    }

    const supabase = createServiceRoleSupabase();
    logger.dev('[BalanceOrder] Created Supabase client with service role');

    const { data: customer, error: customerError } = await supabase
      .from('customers')
      .select('id, balance, telegram_id, bot_id, first_name')
      .eq('telegram_id', telegramIdInt)
      .eq('bot_id', bot_id)
      .single<Customer>();

    logger.dev('[BalanceOrder] Customer query result:', { customer, customerError });

    if (customerError || !customer) {
      logger.error(' [BalanceOrder] Customer not found:', { telegramIdInt, bot_id, customerError });
      return NextResponse.json(
        {
          success: false,
          error: 'Customer not found',
          details: `No customer found with telegram_id: ${telegramIdInt} and bot_id: ${bot_id}`
        },
        { status: 404 }
      );
    }

    const currentBalance = customer.balance || 0;
    if (currentBalance < total_amount) {
      return NextResponse.json(
        {
          success: false,
          error: 'Insufficient balance',
          balance: currentBalance,
          required: total_amount
        },
        { status: 400 }
      );
    }

    const { data: product, error: productError } = await supabase
      .from('products')
      .select('*, stores!inner(user_id)')
      .eq('id', product_id)
      .single<Product>();

    if (productError || !product) {
      return NextResponse.json({ success: false, error: 'Product not found' }, { status: 404 });
    }

    const storeUser = normalizeStores(product.stores);
    const storeUserId = storeUser?.user_id;
    if (storeUserId) {
      const transactionCheck = await canCreateTransaction(supabase, storeUserId);
      if (!transactionCheck.allowed) {
        return NextResponse.json(
          { success: false, error: transactionCheck.error || 'Seller has reached transaction limit' },
          { status: 403 }
        );
      }
    }

    const hasPreReservedAccounts = !!reserved_account_ids && reserved_account_ids.length > 0;
    const productType = normalizeProductType(product.product_type);

    if (!hasPreReservedAccounts) {
      const { checkStockAvailable } = await import('@/lib/stock');
      const stockCheck = await checkStockAvailable(supabase, {
        productId: product_id,
        variantId: variant_id,
        qty: quantity,
        productType
      });

      logger.dev('[BalanceOrder] Stock check result:', {
        product_id,
        variant_id,
        product_type: product.product_type,
        available: stockCheck.available,
        requested: quantity,
        ok: stockCheck.ok
      });

      if (!stockCheck.ok) {
        logger.error(' [BalanceOrder] Insufficient stock:', {
          available: stockCheck.available,
          requested: quantity
        });
        return NextResponse.json(
          {
            success: false,
            error: 'Insufficient stock',
            available: stockCheck.available,
            requested: quantity
          },
          { status: 400 }
        );
      }
    } else {
      logger.dev('[BalanceOrder] Skipping stock check - using pre-reserved accounts:', reserved_account_ids?.length || 0);
    }

    const newBalance = currentBalance - total_amount;

    const { data: order, error: orderError } = await supabase
      .from('orders')
      .insert({
        store_id: product.store_id,
        customer_id: customer.id,
        telegram_user_id: telegram_user_id,
        user_name: customer.first_name || 'Unknown',
        total_amount: total_amount,
        currency: 'IDR',
        status: 'confirmed',
        payment_status: 'paid',
        payment_method: 'balance',
        notes: `Balance payment for ${quantity}x ${product.name}`,
        metadata: {
          payment_type: 'balance',
          product_id: product_id,
          variant_id: variant_id,
          product_name: product.name,
          quantity: quantity,
          unit_price: product.price,
          balance_before: currentBalance,
          balance_after: newBalance,
          transaction_type: 'product_purchase',
          processed_at: new Date().toISOString()
        }
      })
      .select()
      .single();

    if (orderError || !order) {
      logger.error(' [BalanceOrder] Order creation error:', orderError);
      return NextResponse.json(
        { success: false, error: 'Failed to create order', details: orderError?.message || 'Unknown error' },
        { status: 500 }
      );
    }

    if (product.store_id && total_amount) {
      calculateAndRecordPlatformFee(supabase, {
        orderId: order.id,
        storeId: product.store_id,
        orderAmount: total_amount
      }).catch((err: unknown) => logger.error('[BalanceOrder] Platform fee error:', err));
    }

    const orderItemData: {
      order_id: string;
      product_id: string;
      product_name: string;
      quantity: number;
      price: number;
      variant_id?: string;
      variant_name?: string;
    } = {
      order_id: order.id,
      product_id: product_id,
      product_name: product.name,
      quantity: quantity,
      price: product.price
    };

    if (variant_id) {
      const variant = await getVariantCached(variant_id);
      if (variant) {
        orderItemData.variant_id = variant_id;
        orderItemData.variant_name = variant.name;
        orderItemData.price = variant.price;
        logger.dev('[BalanceOrder] Adding variant to order item:', {
          variant_id,
          variant_name: variant.name,
          variant_price: variant.price
        });
      }
    }

    const { error: orderItemError } = await supabase.from('order_items').insert(orderItemData);

    if (orderItemError) {
      logger.error(' [BalanceOrder] Order item creation error:', orderItemError);
    }

    const { error: balanceUpdateError } = await supabase
      .from('customers')
      .update({
        balance: newBalance,
        updated_at: new Date().toISOString()
      })
      .eq('id', customer.id);

    if (balanceUpdateError) {
      logger.error(' [BalanceOrder] Balance update error:', balanceUpdateError);
      return NextResponse.json({ success: false, error: 'Failed to update balance' }, { status: 500 });
    }

    const { error: transactionError } = await supabase.from('customer_balance_transactions').insert({
      customer_id: customer.id,
      telegram_user_id: telegram_user_id,
      type: 'debit',
      amount: total_amount,
      balance_before: currentBalance,
      balance_after: newBalance,
      description: `Purchase: ${quantity}x ${product.name}`,
      reference_type: 'order',
      reference_id: order.id,
      metadata: {
        order_id: order.id,
        product_id: product_id,
        product_name: product.name,
        quantity: quantity,
        unit_price: product.price
      }
    });

    if (transactionError) {
      logger.error(' [BalanceOrder] Transaction record error:', transactionError);
    }

    logger.dev(' [BalanceOrder] Decrementing stock using centralized utility:');
    const stockResult = await decrementStockForOrder(supabase, {
      productId: product_id,
      variantId: variant_id,
      qty: quantity,
      productType,
      orderId: order.id,
      path: 'balance_order'
    });

    if (!stockResult.ok) {
      logger.error(' [BalanceOrder] Stock decrement failed:', stockResult.reason);
    } else {
      logger.dev('[BalanceOrder] Stock decremented successfully:', {
        newStock: stockResult.newStock,
        variant_id: variant_id || 'none'
      });
    }

    const accountDetailsList: AccountDetail[] = [];

    if (product.product_type === 'digital') {
      logger.dev('[BalanceOrder] Looking for accounts for digital product:', product.id, 'quantity:', quantity);

      const { data: existingAccounts, error: existingError } = await supabase
        .from('product_accounts')
        .select('id, email, password, notes')
        .eq('order_id', order.id)
        .eq('status', 'used');

      const existingTyped = (existingAccounts || []) as AccountRecord[];

      if (!existingError && existingTyped.length >= quantity) {
        logger.dev(
          `[BalanceOrder] Accounts already allocated for order ${order.id}: ${existingTyped.length} accounts (IDEMPOTENT - skipping allocation)`
        );
        accountDetailsList.push(...toAccountDetails(existingTyped));
      } else if (hasPreReservedAccounts && (reserved_account_ids?.length || 0) > 0) {
        logger.dev('[BalanceOrder] Using pre-reserved accounts:', reserved_account_ids?.length || 0);

        const { data: reservedAccounts, error: reservedError } = await supabase
          .from('product_accounts')
          .select('id, email, password, notes')
          .in('id', reserved_account_ids || [])
          .eq('status', 'reserved');

        const reservedTyped = (reservedAccounts || []) as AccountRecord[];

        if (!reservedError && reservedTyped.length > 0) {
          const reservedIds = reservedTyped.map(account => account.id);
          await supabase
            .from('product_accounts')
            .update({
              status: 'used',
              order_id: order.id,
              used_at: new Date().toISOString(),
              notes: null
            })
            .in('id', reservedIds);

          accountDetailsList.push(...toAccountDetails(reservedTyped));
          logger.dev('[BalanceOrder] Assigned', reservedTyped.length, 'pre-reserved accounts');
        } else {
          logger.error(' [BalanceOrder] Error fetching reserved accounts:', reservedError);
        }
      } else {
        logger.dev('[BalanceOrder] Allocating', quantity, 'accounts atomically for digital product');

        const { data: allocatedAccounts, error: allocateError } = await supabase.rpc('allocate_digital_accounts', {
          p_product_id: product_id,
          p_variant_id: variant_id || null,
          p_order_id: order.id,
          p_quantity: quantity
        });

        if (allocateError) {
          logger.error(' [BalanceOrder] Account allocation failed:', allocateError);
        } else if (allocatedAccounts && allocatedAccounts.length > 0) {
          const allocatedTyped = allocatedAccounts as AccountRecord[];
          accountDetailsList.push(...toAccountDetails(allocatedTyped, true));
          logger.dev(`[BalanceOrder] Allocated ${allocatedTyped.length} accounts atomically`);
        } else {
          logger.warn('[BalanceOrder] No available accounts found');
        }
      }

      logger.dev(`[BalanceOrder] Total ${accountDetailsList.length} accounts for order`);
    }

    if (product.product_type === 'digital') {
      try {
        logger.dev('[BalanceOrder] Sending product delivery notification with', accountDetailsList.length, 'accounts');

        const notificationResponse = await fetch(getInternalApiUrl('/api/telegram/notify-product-delivery'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            telegram_user_id: telegram_user_id,
            order_id: order.id,
            variant_id: variant_id,
            product_name: product.name,
            quantity: quantity,
            total_amount: total_amount,
            account_details_list: accountDetailsList
          })
        });

        if (notificationResponse.ok) {
          logger.dev('[BalanceOrder] Product delivery notification sent');
        } else {
          logger.error(' [BalanceOrder] Failed to send product delivery notification');
        }
      } catch (notificationError) {
        logger.error(' [BalanceOrder] Notification error:', notificationError);
      }
    }

    logger.dev('[BalanceOrder] Order completed successfully:', order.id);

    return NextResponse.json({
      success: true,
      data: {
        order_id: order.id,
        balance_before: currentBalance,
        balance_after: newBalance,
        total_amount: total_amount,
        product_name: product.name,
        quantity: quantity,
        has_account_details: accountDetailsList.length > 0,
        accounts_assigned: accountDetailsList.length,
        notification_sent: product.product_type === 'digital'
      }
    });
  } catch (error) {
    logger.error(' [BalanceOrder] Create balance order error:', error);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}
