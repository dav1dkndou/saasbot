import { NextRequest, NextResponse } from 'next/server';
import { createServiceRoleSupabase } from '@/lib/supabase';
import { withErrorHandler, errorResponse, parseBody, parseQueryParams, validateRequired, NotFoundError } from '@/features/common';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type ProductRef = {
  id: string;
  name: string;
  product_type: string;
};

type OrderItem = {
  product_id: string;
  quantity: number;
  products: ProductRef | ProductRef[] | null;
};

type OrderData = {
  id: string;
  telegram_user_id: string | number;
  total_amount: number | null;
  payment_status: string | null;
  order_items: OrderItem[] | null;
};

type AssignedAccount = {
  id: string;
  email: string | null;
};

type AccountDetail = {
  account_id: string;
  email: string | null;
  password: string | null;
  product_name: string | null;
  used_at: string | null;
};

type CacheEntry<T> = {
  data: T;
  expiresAt: number;
};

const ACCOUNT_DETAIL_CACHE_TTL_MS = 15_000;
const accountDetailCache = new Map<string, CacheEntry<AccountDetail>>();
const accountDetailInFlight = new Map<string, Promise<AccountDetail>>();

const getOrderItemProduct = (orderItem: OrderItem) => {
  return Array.isArray(orderItem.products) ? orderItem.products[0] : orderItem.products;
};

const getCachedAccountDetail = (orderId: string): AccountDetail | null => {
  const entry = accountDetailCache.get(orderId);
  if (!entry || entry.expiresAt <= Date.now()) {
    if (entry) {
      accountDetailCache.delete(orderId);
    }
    return null;
  }
  return entry.data;
};

const setCachedAccountDetail = (orderId: string, detail: AccountDetail) => {
  accountDetailCache.set(orderId, {
    data: detail,
    expiresAt: Date.now() + ACCOUNT_DETAIL_CACHE_TTL_MS
  });
};

const clearAccountDetailCache = (orderId: string) => {
  accountDetailCache.delete(orderId);
  accountDetailInFlight.delete(`account-detail:${orderId}`);
};

const getAccountDetailsWithCache = async (orderId: string): Promise<AccountDetail> => {
  const cached = getCachedAccountDetail(orderId);
  if (cached) {
    return cached;
  }

  const inFlightKey = `account-detail:${orderId}`;
  const existing = accountDetailInFlight.get(inFlightKey);
  if (existing) {
    return existing;
  }

  const pending = (async () => {
    const fromCache = getCachedAccountDetail(orderId);
    if (fromCache) {
      return fromCache;
    }

    const supabase = createServiceRoleSupabase();
    const { data: accountDetails, error } = await supabase.rpc('get_account_by_order', {
      p_order_id: orderId
    });

    if (error) {
      throw new Error(error.message);
    }

    if (!accountDetails || accountDetails.length === 0) {
      throw new NotFoundError('Account for order');
    }

    const account = accountDetails[0] as AccountDetail;
    const payload: AccountDetail = {
      account_id: account.account_id,
      email: account.email,
      password: account.password,
      product_name: account.product_name,
      used_at: account.used_at
    };

    setCachedAccountDetail(orderId, payload);
    return payload;
  })().finally(() => {
    accountDetailInFlight.delete(inFlightKey);
  });

  accountDetailInFlight.set(inFlightKey, pending);
  return pending;
};

export const POST = withErrorHandler(async (request: NextRequest) => {
  const body = await parseBody<{ order_id: string; product_id: string }>(request);
  validateRequired(body, ['order_id', 'product_id']);

  const supabase = createServiceRoleSupabase();

  const [{ data: order, error: orderError }, { data: existingAccount }] = await Promise.all([
    supabase
      .from('orders')
      .select(
        `
          id,
          telegram_user_id,
          total_amount,
          payment_status,
          order_items!inner (
            product_id,
            quantity,
            products!inner (
              id,
              name,
              product_type
            )
          )
        `
      )
      .eq('id', body.order_id)
      .single<OrderData>(),
    supabase
      .from('product_accounts')
      .select('id, email')
      .eq('order_id', body.order_id)
      .eq('product_id', body.product_id)
      .maybeSingle<AssignedAccount>()
  ]);

  if (orderError || !order) {
    throw new NotFoundError('Order');
  }

  const orderItem = order.order_items?.find(item => item.product_id === body.product_id);
  if (!orderItem) {
    return errorResponse('Product not found in order', 400);
  }

  const product = getOrderItemProduct(orderItem);
  if (product?.product_type !== 'digital') {
    return errorResponse('Product is not digital', 400);
  }

  if (existingAccount) {
    return NextResponse.json({
      success: true,
      data: {
        already_assigned: true,
        account_id: existingAccount.id,
        email: existingAccount.email,
        message: 'Account already assigned to this order'
      }
    });
  }

  const { data: assignResult, error: assignError } = await supabase.rpc('assign_account_to_order', {
    p_product_id: body.product_id,
    p_order_id: body.order_id
  });

  if (assignError) {
    throw new Error(assignError.message);
  }

  const result = assignResult[0];
  if (!result.success) {
    return errorResponse(result.error_message || 'Failed to assign account', 400);
  }

  clearAccountDetailCache(body.order_id);

  return NextResponse.json({
    success: true,
    data: {
      account_id: result.account_id,
      email: result.email,
      password: result.password,
      product_name: product?.name,
      order_id: body.order_id,
      telegram_user_id: order.telegram_user_id
    }
  });
});

export const GET = withErrorHandler(async (request: NextRequest) => {
  const params = parseQueryParams(new URL(request.url));
  const order_id = params.order_id;

  if (!order_id) {
    return errorResponse('Order ID is required', 400);
  }

  const account = await getAccountDetailsWithCache(order_id);

  return NextResponse.json({
    success: true,
    data: {
      account_id: account.account_id,
      email: account.email,
      password: account.password,
      product_name: account.product_name,
      used_at: account.used_at
    }
  });
});
