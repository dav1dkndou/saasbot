import { NextRequest, NextResponse } from 'next/server';
import { createServiceRoleSupabase } from '@/lib/supabase';
import { logger } from '@/lib/logger';

type JsonMap = Record<string, unknown>;
type AccountStatus = 'available' | 'used' | 'reserved';

type UpdateAccountBody = {
  email?: string;
  password?: string;
  variant_id?: string | null;
  status?: AccountStatus;
};

type AccountUpdatePayload = {
  email: string;
  password: string;
  status: AccountStatus;
  variant_id: string | null;
  used_at?: string;
};

const statusSet = new Set<AccountStatus>(['available', 'used', 'reserved']);

const isValidStatus = (value: unknown): value is AccountStatus => {
  return typeof value === 'string' && statusSet.has(value as AccountStatus);
};

const toVariantId = (value: unknown): string | null => {
  return typeof value === 'string' && value.length > 0 ? value : null;
};

const recountAvailableAccounts = async (
  supabase: ReturnType<typeof createServiceRoleSupabase>,
  productId: string
): Promise<number> => {
  const { count } = await supabase
    .from('product_accounts')
    .select('*', { count: 'exact', head: true })
    .eq('product_id', productId)
    .eq('status', 'available');

  const totalAvailable = count || 0;
  await supabase
    .from('products')
    .update({ available_accounts: totalAvailable })
    .eq('id', productId);

  return totalAvailable;
};

const recountVariantStock = async (
  supabase: ReturnType<typeof createServiceRoleSupabase>,
  productId: string,
  variantId: string
): Promise<void> => {
  const { count } = await supabase
    .from('product_accounts')
    .select('*', { count: 'exact', head: true })
    .eq('product_id', productId)
    .eq('variant_id', variantId)
    .eq('status', 'available');

  await supabase
    .from('product_variants')
    .update({ stock_quantity: count || 0 })
    .eq('id', variantId);
};

const invalidateAccountsCaches = async (productId: string) => {
  try {
    const routeModule = await import('../route');
    if (typeof routeModule === 'object' && routeModule) {
      const cacheRef = routeModule as unknown as {
        invalidateProductCaches?: (id: string) => void;
      };
      cacheRef.invalidateProductCaches?.(productId);
    }
  } catch {
    return;
  }
};

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ productId: string; accountId: string }> }
) {
  try {
    const { productId, accountId } = await params;
    const body = (await request.json()) as JsonMap;
    const payloadBody = body as UpdateAccountBody;

    const email = typeof payloadBody.email === 'string' ? payloadBody.email : '';
    const password = typeof payloadBody.password === 'string' ? payloadBody.password : '';
    const status = payloadBody.status;

    if (!email || !password) {
      return NextResponse.json(
        { success: false, error: 'Email dan password harus diisi' },
        { status: 400 }
      );
    }

    if (!isValidStatus(status)) {
      return NextResponse.json(
        { success: false, error: 'Status tidak valid' },
        { status: 400 }
      );
    }

    const variantId = toVariantId(payloadBody.variant_id);
    const supabase = createServiceRoleSupabase();

    const updateData: AccountUpdatePayload = {
      email,
      password,
      status,
      variant_id: variantId
    };

    if (status === 'used') {
      updateData.used_at = new Date().toISOString();
    }

    const { data: updatedAccount, error: updateError } = await supabase
      .from('product_accounts')
      .update(updateData)
      .eq('id', accountId)
      .eq('product_id', productId)
      .select()
      .maybeSingle();

    if (updateError) {
      logger.error('Error updating account:', updateError);
      return NextResponse.json(
        { success: false, error: 'Gagal memperbarui akun' },
        { status: 500 }
      );
    }

    if (!updatedAccount) {
      return NextResponse.json(
        { success: false, error: 'Akun tidak ditemukan' },
        { status: 404 }
      );
    }

    await recountAvailableAccounts(supabase, productId);

    if (variantId) {
      await recountVariantStock(supabase, productId, variantId);
    }

    await invalidateAccountsCaches(productId);

    return NextResponse.json({
      success: true,
      message: 'Akun berhasil diperbarui',
      data: updatedAccount
    });
  } catch (error) {
    logger.error('Error in PUT /api/products/[productId]/accounts/[accountId]:', error);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}
