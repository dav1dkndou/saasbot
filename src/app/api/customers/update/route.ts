import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabase, createServiceRoleSupabase } from '@/lib/supabase';
import { withErrorHandler, parseBody, validateRequired, AuthenticationError, NotFoundError } from '@/features/common';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type CacheEntry<T> = {
  data: T;
  expiresAt: number;
};

type UpdatePayload = {
  updated_at: string;
  first_name?: string;
  last_name?: string;
  username?: string;
  phone?: string;
  email?: string;
  status?: string;
  notes?: string;
  block_reason?: string;
};

const USER_STORES_CACHE_TTL_MS = 20_000;
const userStoresCache = new Map<string, CacheEntry<string[]>>();
const inFlightRequests = new Map<string, Promise<unknown>>();

const getCachedStoreIds = (userId: string): string[] | null => {
  const entry = userStoresCache.get(userId);
  if (!entry || entry.expiresAt <= Date.now()) {
    if (entry) {
      userStoresCache.delete(userId);
    }
    return null;
  }
  return entry.data;
};

const setCachedStoreIds = (userId: string, storeIds: string[]) => {
  userStoresCache.set(userId, {
    data: storeIds,
    expiresAt: Date.now() + USER_STORES_CACHE_TTL_MS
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

export const POST = withErrorHandler(async (request: NextRequest) => {
  const supabase = await createServerSupabase();
  const supabaseAdmin = createServiceRoleSupabase();

  const {
    data: { user }
  } = await supabase.auth.getUser();

  if (!user) {
    throw new AuthenticationError('Unauthorized');
  }

  const body = await parseBody<{
    customer_id: string;
    first_name?: string;
    last_name?: string;
    username?: string;
    phone?: string;
    email?: string;
    status?: string;
    notes?: string;
    block_reason?: string;
  }>(request);
  validateRequired(body, ['customer_id']);

  const storeIds = await withInFlight(`stores:${user.id}`, async () => {
    const cached = getCachedStoreIds(user.id);
    if (cached) {
      return cached;
    }

    const { data: userStores, error: storesError } = await supabaseAdmin.from('stores').select('id').eq('user_id', user.id);

    if (storesError) {
      throw new Error('Failed to fetch stores');
    }

    const ids = (userStores || []).map(store => store.id);
    setCachedStoreIds(user.id, ids);
    return ids;
  });

  if (storeIds.length === 0) {
    throw new NotFoundError('Stores for user');
  }

  const { data: customerOrders, error: customerError } = await supabaseAdmin.from('orders').select('customer_id').eq('customer_id', body.customer_id).in('store_id', storeIds).limit(1);

  if (customerError || !customerOrders || customerOrders.length === 0) {
    throw new NotFoundError('Customer or does not belong to your stores');
  }

  const updateData: UpdatePayload = {
    updated_at: new Date().toISOString()
  };

  if (body.first_name !== undefined) updateData.first_name = body.first_name;
  if (body.last_name !== undefined) updateData.last_name = body.last_name;
  if (body.username !== undefined) updateData.username = body.username;
  if (body.phone !== undefined) updateData.phone = body.phone;
  if (body.email !== undefined) updateData.email = body.email;
  if (body.status !== undefined) updateData.status = body.status;
  if (body.notes !== undefined) updateData.notes = body.notes;
  if (body.block_reason !== undefined) updateData.block_reason = body.block_reason;

  const { data: updatedCustomer, error: updateError } = await supabaseAdmin.from('customers').update(updateData).eq('id', body.customer_id).select('*').single();

  if (updateError) {
    throw new Error(`Failed to update customer: ${updateError.message}`);
  }

  if (body.status !== undefined) {
    try {
      const { data: customerWithBot } = await supabaseAdmin
        .from('customers')
        .select(
          `
            telegram_id,
            bots!inner (
              telegram_token,
              name
            )
          `
        )
        .eq('id', body.customer_id)
        .single();

      const bot = Array.isArray(customerWithBot?.bots) ? customerWithBot.bots[0] : customerWithBot?.bots;
      if (bot?.telegram_token && customerWithBot?.telegram_id) {
        const botToken = bot.telegram_token;
        const telegramId = customerWithBot.telegram_id;

        let message = '';
        if (body.status === 'blocked') {
          message = ` *Akun Anda Telah Diblokir*

 *Alasan:* ${body.block_reason || 'Tidak ada alasan yang diberikan'}

 Hubungi owner bot untuk informasi lebih lanjut.`;
        } else if (body.status === 'active') {
          message = ` *Akun Anda Telah Diaktifkan Kembali*

 Selamat! Anda dapat menggunakan bot ini kembali.

Ketik /start untuk memulai.`;
        }

        if (message) {
          await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              chat_id: telegramId,
              text: message,
              parse_mode: 'Markdown'
            })
          });
        }
      }
    } catch (_error) {
    }
  }

  try {
    await supabaseAdmin.from('activity_logs').insert({
      user_id: user.id,
      action: 'CUSTOMER_UPDATED',
      resource_type: 'CUSTOMER',
      resource_id: body.customer_id,
      description: `Updated customer information`,
      metadata: {
        customer_id: body.customer_id,
        updated_fields: Object.keys(updateData).filter(key => key !== 'updated_at'),
        status_changed: body.status !== undefined ? { new_status: body.status } : null,
        notification_sent: body.status !== undefined
      }
    });
  } catch (_error) {
  }

  return NextResponse.json({
    success: true,
    message: 'Customer updated successfully',
    data: updatedCustomer
  });
});
