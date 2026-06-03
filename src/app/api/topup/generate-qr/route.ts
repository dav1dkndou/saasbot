import { logger } from '@/lib/logger';
import { NextRequest, NextResponse } from 'next/server';
import { createServiceRoleSupabase } from '@/lib/supabase';
import { withErrorHandler, errorResponse, ValidationError, NotFoundError } from '@/features/common';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type JsonObject = Record<string, unknown>;

type GenerateQrPayload = {
  invoice?: string;
  telegram_user_id?: string | number;
};

type TransactionLookupParams = {
  invoice: string;
  telegramUserId: string | number;
};

const toObject = (value: unknown): JsonObject => {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as JsonObject;
  }
  return {};
};

const parseRequestParams = async (request: NextRequest): Promise<TransactionLookupParams> => {
  if (request.method === 'GET') {
    const { searchParams } = new URL(request.url);
    const invoice = searchParams.get('invoice') || '';
    const telegramUserIdRaw = searchParams.get('telegram_user_id');

    if (!invoice || !telegramUserIdRaw) {
      throw new ValidationError('Missing invoice or telegram_user_id parameters');
    }

    return { invoice, telegramUserId: telegramUserIdRaw };
  }

  const payload = (await request.json()) as GenerateQrPayload;
  const invoice = typeof payload.invoice === 'string' ? payload.invoice : '';
  const telegramUserId = payload.telegram_user_id;

  if (!invoice || (typeof telegramUserId !== 'string' && typeof telegramUserId !== 'number')) {
    throw new ValidationError('Missing invoice or telegram_user_id');
  }

  return { invoice, telegramUserId };
};

const resolveTopupTransaction = async (
  params: TransactionLookupParams
): Promise<{ transaction: Record<string, unknown>; metadata: JsonObject }> => {
  const supabase = createServiceRoleSupabase();
  const queryCache = new Map<string, Record<string, unknown>[]>();

  const getTransactions = async (): Promise<Record<string, unknown>[]> => {
    const key = `${String(params.telegramUserId)}:credit:top_up`;

    if (queryCache.has(key)) {
      return queryCache.get(key) || [];
    }

    const { data, error } = await supabase
      .from('customer_balance_transactions')
      .select('*')
      .eq('telegram_user_id', params.telegramUserId)
      .eq('type', 'credit')
      .eq('reference_type', 'top_up');

    if (error || !data) {
      logger.error(' [QR] Error fetching transactions:', error);
      throw errorResponse('Failed to fetch transactions', 500);
    }

    const rows = data as Record<string, unknown>[];
    queryCache.set(key, rows);
    return rows;
  };

  const transactions = await getTransactions();
  const transaction = transactions.find((item) => {
    const metadata = toObject(item.metadata);
    return metadata.sekalipay_invoice === params.invoice;
  });

  if (!transaction) {
    logger.error(' [QR] Transaction not found for invoice:', params.invoice);
    throw new NotFoundError('Transaction');
  }

  return { transaction, metadata: toObject(transaction.metadata) };
};

export const POST = withErrorHandler(async (request: NextRequest) => {
  const { invoice, telegramUserId } = await parseRequestParams(request);

  logger.dev('[QR] Generating QR for invoice:', invoice);

  const { transaction, metadata } = await resolveTopupTransaction({
    invoice,
    telegramUserId
  });

  const amount = typeof transaction.amount === 'number' ? transaction.amount : 0;
  const qrLink = typeof metadata.qr_link === 'string' ? metadata.qr_link : null;
  const paymentLink = typeof metadata.payment_link === 'string' ? metadata.payment_link : null;
  const totalAmount =
    typeof metadata.total_amount === 'number' ? metadata.total_amount : amount;

  if (qrLink) {
    logger.dev('[QR] QR link found in metadata:', qrLink);
    return NextResponse.json({
      success: true,
      qr_link: qrLink,
      payment_link: paymentLink,
      invoice,
      amount,
      total_amount: totalAmount
    });
  }

  if (paymentLink) {
    logger.dev('[QR] No QR link, using payment link:', paymentLink);

    return NextResponse.json({
      success: true,
      qr_link: null,
      payment_link: paymentLink,
      invoice,
      amount,
      total_amount: totalAmount,
      message: 'QR code not available, use payment link'
    });
  }

  logger.error(' [QR] No QR link or payment link available');
  throw new NotFoundError('QR code');
});

export const GET = withErrorHandler(async (request: NextRequest) => {
  const { invoice, telegramUserId } = await parseRequestParams(request);

  logger.dev('[QR] Generating QR for invoice:', invoice);

  const { transaction, metadata } = await resolveTopupTransaction({
    invoice,
    telegramUserId
  });

  const amount = typeof transaction.amount === 'number' ? transaction.amount : 0;
  const qrLink = typeof metadata.qr_link === 'string' ? metadata.qr_link : null;
  const paymentLink = typeof metadata.payment_link === 'string' ? metadata.payment_link : null;
  const totalAmount =
    typeof metadata.total_amount === 'number' ? metadata.total_amount : amount;

  if (qrLink) {
    logger.dev('[QR] QR link found in metadata:', qrLink);
    return NextResponse.json({
      success: true,
      qr_link: qrLink,
      payment_link: paymentLink,
      invoice,
      amount,
      total_amount: totalAmount
    });
  }

  if (paymentLink) {
    logger.dev('[QR] No QR link, using payment link:', paymentLink);

    return NextResponse.json({
      success: true,
      qr_link: null,
      payment_link: paymentLink,
      invoice,
      amount,
      total_amount: totalAmount,
      message: 'QR code not available, use payment link'
    });
  }

  logger.error(' [QR] No QR link or payment link available');
  throw new NotFoundError('QR code');
});
