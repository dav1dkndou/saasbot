import { logger } from '@/lib/logger';
import { NextRequest, NextResponse } from 'next/server';
import { createServiceRoleSupabase } from '@/lib/supabase';
import { getSakurupiahTransactionStatus } from '@/lib/sakurupiah-proxy';
import { withErrorHandler, errorResponse, ValidationError, NotFoundError } from '@/features/common';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type JsonObject = Record<string, unknown>;

type CheckStatusRequest = {
  invoice?: string;
  telegram_user_id?: string | number;
};

type TopupRpcResult = {
  already_processed?: boolean;
  balance_before?: number;
  new_balance?: number;
};

const CLAIM_TIMEOUT_MS = 60000;

const toObject = (value: unknown): JsonObject => {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as JsonObject;
  }
  return {};
};

const nowIso = (): string => new Date().toISOString();

export const POST = withErrorHandler(async (request: NextRequest) => {
  const payload = (await request.json()) as CheckStatusRequest;
  const invoice = typeof payload.invoice === 'string' ? payload.invoice : '';
  const telegramUserId = payload.telegram_user_id;

  logger.dev('[TopUp] Checking payment status for invoice:', invoice);

  if (!invoice || (typeof telegramUserId !== 'string' && typeof telegramUserId !== 'number')) {
    throw new ValidationError('Missing invoice or telegram_user_id');
  }

  const sakurupiahResult = await getSakurupiahTransactionStatus(invoice);

  if (!sakurupiahResult.success) {
    logger.error(' [TopUp] Sakurupiah status check error:', sakurupiahResult.error);
    return errorResponse('Payment gateway error', sakurupiahResult.status || 500);
  }

  const sakurupiahData = sakurupiahResult.data;
  logger.dev('[TopUp] Sakurupiah status response:', {
    hasData: !!sakurupiahData,
    response_time: sakurupiahResult.response_time
  });

  const supabase = createServiceRoleSupabase();
  const transactionMetadataCache = new Map<string, JsonObject>();

  const getTransactionMetadata = async (transactionId: string, forceRefresh = false): Promise<JsonObject> => {
    if (!forceRefresh && transactionMetadataCache.has(transactionId)) {
      return transactionMetadataCache.get(transactionId) || {};
    }

    const { data } = await supabase
      .from('customer_balance_transactions')
      .select('metadata')
      .eq('id', transactionId)
      .single();

    const metadata = toObject(data?.metadata);
    transactionMetadataCache.set(transactionId, metadata);
    return metadata;
  };

  const setTransactionMetadata = (transactionId: string, metadata: JsonObject): void => {
    transactionMetadataCache.set(transactionId, metadata);
  };

  const { data: transactions, error: transactionError } = await supabase
    .from('customer_balance_transactions')
    .select('*')
    .eq('telegram_user_id', telegramUserId)
    .eq('type', 'credit')
    .eq('reference_type', 'top_up');

  if (transactionError || !transactions) {
    logger.error(' [TopUp] Error fetching transactions:', transactionError);
    return errorResponse('Failed to fetch transactions', 500);
  }

  const transaction = transactions.find((t) => {
    const metadata = toObject(t.metadata);
    return metadata.sakurupiah_trx_id === invoice || metadata.sakurupiah_merchant_ref === invoice;
  });

  if (!transaction) {
    logger.error(' [TopUp] Transaction not found for invoice:', invoice);
    throw new NotFoundError('Transaction');
  }

  const sakurupiahObject = toObject(sakurupiahData);
  const nestedData = toObject(sakurupiahObject.data);
  const paymentStatus =
    (typeof sakurupiahObject.status === 'string' ? sakurupiahObject.status : undefined) ||
    (typeof nestedData.status === 'string' ? nestedData.status : undefined) ||
    'pending';
  const isPaymentSuccess = paymentStatus === 'berhasil' || paymentStatus === 'success' || paymentStatus === 'completed';

  logger.dev('[TopUp] Payment status from Sakurupiah:', paymentStatus);
  logger.dev('[TopUp] Is payment successful:', isPaymentSuccess);

  const transactionMetadata = toObject(transaction.metadata);

  if (isPaymentSuccess && transactionMetadata.payment_status !== 'completed') {
    logger.dev('[TopUp] Payment confirmed, processing atomically via RPC...');

    const existingClaimAt =
      typeof transactionMetadata.processing_claimed_at === 'string'
        ? transactionMetadata.processing_claimed_at
        : null;
    const isClaimExpired =
      !!existingClaimAt &&
      Date.now() - new Date(existingClaimAt).getTime() > CLAIM_TIMEOUT_MS &&
      transactionMetadata.payment_status !== 'completed';

    let claimed = null;
    let claimError = null;

    if (isClaimExpired) {
      logger.dev('[TopUp] Expired claim detected, forcing re-claim:', transaction.id);
      const result = await supabase
        .from('customer_balance_transactions')
        .update({
          metadata: {
            ...transactionMetadata,
            processing_claimed_by: 'check_status_sakurupiah',
            processing_claimed_at: nowIso(),
            previous_claim_expired: true
          }
        })
        .eq('id', transaction.id)
        .select('id')
        .maybeSingle();
      claimed = result.data;
      claimError = result.error;
    } else {
      const result = await supabase
        .from('customer_balance_transactions')
        .update({
          metadata: {
            ...transactionMetadata,
            processing_claimed_by: 'check_status_sakurupiah',
            processing_claimed_at: nowIso()
          }
        })
        .eq('id', transaction.id)
        .is('metadata->>processing_claimed_by', null)
        .select('id')
        .maybeSingle();
      claimed = result.data;
      claimError = result.error;
    }

    if (claimError) {
      logger.warn('[TopUp] Claim error (non-fatal):', claimError);
    }

    if (!claimed && !isClaimExpired) {
      logger.dev(' [TopUp] Already claimed by another process, skipping:', transaction.id);
      return NextResponse.json({
        success: true,
        payment_status: 'completed',
        already_processed: true
      });
    }

    logger.dev(' [TopUp] Claim acquired:', transaction.id);

    const { data: rpcResultRaw, error: rpcError } = await supabase
      .rpc('process_topup_payment', {
        p_transaction_id: transaction.id,
        p_customer_id: transaction.customer_id,
        p_amount: transaction.amount
      })
      .single();

    if (rpcError) {
      logger.error(' [TopUp] RPC process_topup_payment error:', rpcError);
      return errorResponse('Failed to process payment atomically', 500);
    }

    const rpcResult = (rpcResultRaw || {}) as TopupRpcResult;

    if (rpcResult.already_processed) {
      logger.dev('[TopUp] Payment already processed (idempotent check passed)');
      return NextResponse.json({
        success: true,
        payment_status: 'completed',
        amount: transaction.amount,
        balance_before: rpcResult.balance_before,
        balance_after: rpcResult.new_balance,
        transaction_id: transaction.id,
        already_processed: true
      });
    }

    const freshTxnMetadata = await getTransactionMetadata(String(transaction.id), true);

    const updatedMetadata = {
      ...freshTxnMetadata,
      payment_status: 'completed',
      completed_at: nowIso(),
      sakurupiah_response: sakurupiahData
    };

    const { error: transactionUpdateError } = await supabase
      .from('customer_balance_transactions')
      .update({
        metadata: updatedMetadata
      })
      .eq('id', transaction.id);

    setTransactionMetadata(String(transaction.id), updatedMetadata);

    if (transactionUpdateError) {
      logger.error(' [TopUp] Transaction metadata update error:', transactionUpdateError);
    }

    logger.dev(`[TopUp] Balance updated atomically: ${rpcResult?.balance_before} -> ${rpcResult?.new_balance}`);

    return NextResponse.json({
      success: true,
      payment_status: 'completed',
      amount: transaction.amount,
      balance_before: rpcResult?.balance_before,
      balance_after: rpcResult?.new_balance,
      transaction_id: transaction.id
    });
  }

  return NextResponse.json({
    success: true,
    payment_status: paymentStatus || 'pending',
    amount: transaction.amount,
    invoice,
    sakurupiah_data: sakurupiahData
  });
});
