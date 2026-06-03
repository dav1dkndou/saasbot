import { logger } from '@/lib/logger';
import { NextRequest, NextResponse } from 'next/server';
import { createServiceRoleSupabase } from '@/lib/supabase';
import { getSekalipayPaymentStatus } from '@/lib/sekalipay-proxy';
import { withErrorHandler, errorResponse, ValidationError, NotFoundError } from '@/features/common';
import { isPaymentCompleted } from '@/lib/constants';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type JsonObject = Record<string, unknown>;

type CheckStatusRequest = {
  invoice?: string;
  telegram_user_id?: string | number;
};

type TopupRpcResult = {
  success: boolean;
  already_processed: boolean;
  new_balance: number;
  balance_before: number;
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

  const sekalipayResult = await getSekalipayPaymentStatus(invoice);

  if (!sekalipayResult.status) {
    logger.error(' [TopUp] Sekalipay status check error via proxy:', sekalipayResult.message);
    return errorResponse('Payment gateway error via proxy', 500);
  }

  const sekalipayData = sekalipayResult.data;
  logger.dev('[TopUp] Sekalipay status response via proxy:', {
    hasData: !!sekalipayData,
    status: sekalipayData?.status
  });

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
    return metadata.sekalipay_invoice === invoice;
  });

  if (!transaction) {
    logger.error(' [TopUp] Transaction not found for invoice:', invoice);
    throw new NotFoundError('Transaction');
  }

  const transactionMetadata = toObject(transaction.metadata);
  const paymentStatus = sekalipayData?.status || 'pending';
  const isPaymentSuccess = isPaymentCompleted(paymentStatus);

  logger.dev('[TopUp] Payment status from Sekalipay:', paymentStatus);
  logger.dev('[TopUp] Is payment successful:', isPaymentSuccess);

  if (isPaymentSuccess && transactionMetadata.payment_status !== 'completed') {
    logger.dev('[TopUp] Payment confirmed, updating balance...');

    const { data: customer, error: customerError } = await supabase
      .from('customers')
      .select('id, balance')
      .eq('telegram_id', telegramUserId)
      .single();

    if (customerError || !customer) {
      logger.error(' [TopUp] Customer not found:', customerError);
      throw new NotFoundError('Customer');
    }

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
            processing_claimed_by: 'check_status',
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
            processing_claimed_by: 'check_status',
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

    const { data: result, error: rpcError } = await supabase
      .rpc('process_topup_payment', {
        p_transaction_id: transaction.id,
        p_customer_id: customer.id,
        p_amount: transaction.amount
      })
      .single();

    if (rpcError || !result) {
      logger.error(' [TopUp] RPC error:', rpcError);
      return errorResponse('Failed to process topup payment', 500);
    }

    const rpcResult = result as TopupRpcResult;

    if (rpcResult.already_processed) {
      logger.dev(' [TopUp] Payment already processed by another request');
      return NextResponse.json({
        success: true,
        payment_status: 'completed',
        already_processed: true
      });
    }

    if (!rpcResult.success) {
      logger.error(' [TopUp] Payment processing failed');
      return errorResponse('Payment processing failed', 500);
    }

    const currentBalance = rpcResult.balance_before;
    const newBalance = rpcResult.new_balance;

    logger.dev(`[TopUp] Balance updated: ${currentBalance} -> ${newBalance}`);

    const freshTxnMetadata = await getTransactionMetadata(String(transaction.id), true);

    const updatedMetadata = {
      ...freshTxnMetadata,
      sekalipay_response: sekalipayData
    };

    await supabase
      .from('customer_balance_transactions')
      .update({
        metadata: updatedMetadata
      })
      .eq('id', transaction.id);

    setTransactionMetadata(String(transaction.id), updatedMetadata);

    return NextResponse.json({
      success: true,
      payment_status: 'completed',
      amount: transaction.amount,
      balance_before: currentBalance,
      balance_after: newBalance,
      transaction_id: transaction.id
    });
  }

  return NextResponse.json({
    success: true,
    payment_status: paymentStatus || 'pending',
    amount: transaction.amount,
    invoice,
    sekalipay_data: sekalipayData
  });
});
