import { logger } from '@/lib/logger';
import { NextRequest, NextResponse } from 'next/server';
import { createServiceRoleSupabase } from '@/lib/supabase';
import { generateQRCode, generatePaymentInstructions, validateQRLink } from '@/lib/qr-generator';
import { createSakurupiahInvoice } from '@/lib/sakurupiah-proxy';
import { withErrorHandler, errorResponse, ValidationError, NotFoundError } from '@/features/common';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type JsonObject = Record<string, unknown>;

type CreateInvoicePayload = {
  telegram_user_id?: string | number;
  amount?: number;
  bot_id?: string;
};

type PaymentMethod = 'QRIS' | 'QRIS2';

const toObject = (value: unknown): JsonObject => {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as JsonObject;
  }
  return {};
};

const toNumber = (value: unknown, fallback: number): number => {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
};

const toInteger = (value: unknown): number | null => {
  const num = typeof value === 'string' ? parseInt(value, 10) : toNumber(value, NaN);
  return Number.isFinite(num) ? num : null;
};

export const POST = withErrorHandler(async (request: NextRequest) => {
  const payload = (await request.json()) as CreateInvoicePayload;
  const telegram_user_id = payload.telegram_user_id;
  const amount = payload.amount;
  const bot_id = payload.bot_id;

  logger.dev('[TopUp] Creating invoice for user:', telegram_user_id, 'amount:', amount, 'bot_id:', bot_id);

  if (!telegram_user_id || !amount || !bot_id) {
    throw new ValidationError('Missing telegram_user_id, amount, or bot_id');
  }

  if (amount < 1000) {
    throw new ValidationError('Minimum top-up amount is Rp 1.000');
  }

  const telegramIdNumber =
    typeof telegram_user_id === 'string' ? parseInt(telegram_user_id, 10) : telegram_user_id;

  if (!Number.isFinite(telegramIdNumber)) {
    throw new ValidationError('Invalid telegram_user_id');
  }

  logger.dev('[TopUp] Querying customer with telegram_id:', telegramIdNumber, 'bot_id:', bot_id);

  const supabase = createServiceRoleSupabase();
  const { data: customer, error: customerError } = await supabase.from('customers').select('id, telegram_id, bot_id, first_name, email, phone').eq('telegram_id', telegramIdNumber).eq('bot_id', bot_id).single();

  logger.dev('[TopUp] Customer query result:', { customer, customerError });

  if (customerError || !customer) {
    logger.error(' [TopUp] Customer lookup failed:', {
      telegram_id_searched: telegramIdNumber,
      bot_id_searched: bot_id,
      customerError,
      customer_found: !!customer
    });
    throw new NotFoundError('Customer');
  }

  const timestamp = Date.now();
  const ref_id = `TOPUP-${telegramIdNumber}-${timestamp}`;

  const phoneNumber = customer?.phone || process.env.DEFAULT_PHONE_FALLBACK || '628000000000';

  let paymentMethod: PaymentMethod;
  let feePercentage: number;
  let extraFee: number = 0;

  if (amount < 500) {
    paymentMethod = 'QRIS2';
    feePercentage = 0.009;
    extraFee = 0;
  } else if (amount < 175000) {
    paymentMethod = 'QRIS2';
    feePercentage = 0.009;
    extraFee = 0;
  } else if (amount <= 2000000) {
    paymentMethod = 'QRIS';
    feePercentage = 0.007;
    extraFee = 350;
  } else if (amount <= 10000000) {
    paymentMethod = 'QRIS2';
    feePercentage = 0.009;
    extraFee = 0;
  } else {
    logger.error(' [TopUp] Amount exceeds maximum limit:', amount);
    throw new ValidationError('Amount exceeds maximum limit of Rp 10,000,000');
  }

  logger.dev('[TopUp] Selected payment method:', {
    method: paymentMethod,
    amount: amount,
    feePercentage: (feePercentage * 100).toFixed(2) + '%',
    extraFee: extraFee,
    reason: amount < 500 ? 'Below QRIS minimum' : amount < 175000 ? 'QRIS2 cheaper' : amount <= 2000000 ? 'QRIS cheaper' : 'Above QRIS max'
  });

  const metadataCache = new Map<string, JsonObject>();

  const getCachedMetadata = (transactionId: string): JsonObject => {
    return metadataCache.get(transactionId) || {};
  };

  const setCachedMetadata = (transactionId: string, metadata: JsonObject): void => {
    metadataCache.set(transactionId, metadata);
  };

  const updateTransactionMetadata = async (transactionId: string, patch: JsonObject): Promise<void> => {
    const nextMetadata = {
      ...getCachedMetadata(transactionId),
      ...patch
    };

    await supabase
      .from('customer_balance_transactions')
      .update({ metadata: nextMetadata })
      .eq('id', transactionId);

    setCachedMetadata(transactionId, nextMetadata);
  };

  const { data: transaction, error: transactionError } = await supabase
    .from('customer_balance_transactions')
    .insert({
      customer_id: customer.id,
      telegram_user_id: telegramIdNumber,
      type: 'credit',
      amount: amount,
      balance_before: 0,
      balance_after: 0,
      description: `Top-up via Sakurupiah - ${ref_id}`,
      reference_type: 'top_up',
      reference_id: null,
      metadata: {
        sakurupiah_merchant_ref: ref_id,
        payment_status: 'draft',
        payment_method: paymentMethod,
        fee_percentage: (feePercentage * 100).toFixed(2) + '%',
        fee_bearer: 'customer',
        extra_fee: extraFee,
        gateway: 'sakurupiah',
        transaction_type: 'topup'
      }
    })
    .select()
    .single();

  if (transactionError || !transaction) {
    logger.error(' [TopUp] Transaction record error:', transactionError);
    return errorResponse('Failed to create transaction record', 500);
  }

  setCachedMetadata(String(transaction.id), toObject(transaction.metadata));

  const sakurupiahRequest = {
    user_id: 1,
    ref_id: ref_id,
    method: paymentMethod,
    amount: amount,
    phone: phoneNumber,
    name: customer?.first_name || 'Customer',
    email: customer?.email || 'customer@example.com',
    merchant_fee: 2
  };

  logger.dev('[TopUp] Sending request to Sakurupiah via proxy:', sakurupiahRequest);

  const sakurupiahResult = await createSakurupiahInvoice(sakurupiahRequest);

  if (!sakurupiahResult.success) {
    logger.error(' [TopUp] Sakurupiah API error via proxy:', {
      error: sakurupiahResult.error,
      status: sakurupiahResult.status,
      response_time: sakurupiahResult.response_time
    });
    await updateTransactionMetadata(String(transaction.id), {
      payment_status: 'failed',
      gateway_error: sakurupiahResult.error
    });
    return errorResponse('Payment gateway error via proxy', sakurupiahResult.status || 500);
  }

  const sakurupiahData = sakurupiahResult.data;
  const sakurupiahDataObj = toObject(sakurupiahData);
  const dataList = Array.isArray(sakurupiahDataObj.data) ? sakurupiahDataObj.data : [];
  const transactionData = toObject(dataList[0]);

  logger.dev('[TopUp] Sakurupiah response via proxy:', {
    hasData: !!sakurupiahDataObj,
    hasDataArray: dataList.length > 0,
    trx_id: transactionData.trx_id,
    response_time: sakurupiahResult.response_time
  });
  logger.dev('[TopUp] Status:', sakurupiahDataObj.status);
  logger.dev('[TopUp] Amount:', sakurupiahDataObj.amount);

  let qrLink =
    (typeof transactionData.qr === 'string' ? transactionData.qr : undefined) ||
    (typeof transactionData.qr_code === 'string' ? transactionData.qr_code : undefined) ||
    (typeof transactionData.payment_qr === 'string' ? transactionData.payment_qr : undefined);
  const paymentLink =
    (typeof transactionData.checkout_url === 'string' ? transactionData.checkout_url : undefined) ||
    (typeof transactionData.payment_url === 'string' ? transactionData.payment_url : undefined) ||
    (typeof transactionData.payment_link === 'string' ? transactionData.payment_link : undefined);

  logger.dev('[TopUp] Extracted QR Link:', qrLink ? 'Available: ' + qrLink : 'Not available');
  logger.dev('[TopUp] Extracted Payment Link:', paymentLink ? 'Available: ' + paymentLink : 'Not available');

  if (!qrLink) {
    logger.dev('[TopUp] No QR from Sakurupiah, attempting to generate QR code...');

    try {
      const qrResult = await generateQRCode({
        invoice: (typeof sakurupiahDataObj.trx_id === 'string' ? sakurupiahDataObj.trx_id : undefined) || 'UNKNOWN',
        amount: amount,
        merchantName: 'ERZY STORE',
        merchantCity: 'JAKARTA'
      });

      if (qrResult.success && qrResult.qr_link) {
        qrLink = qrResult.qr_link;
        logger.dev('[TopUp] Generated QR code:', qrLink);

        if (!validateQRLink(qrLink)) {
          logger.dev('[TopUp] Generated QR link failed validation');
        }
      } else {
        logger.dev('[TopUp] QR generation failed:', qrResult.error);
      }
    } catch (generateError) {
      logger.error(' [TopUp] QR generation error:', generateError);
    }
  }

  const sakurupiahFee = toInteger(transactionData.fee);
  const sakurupiahTotal = toInteger(transactionData.total);
  const calculatedFee = Math.ceil(amount * feePercentage) + extraFee;
  const customerFee = sakurupiahFee ?? calculatedFee;
  const totalWithFee = sakurupiahTotal ?? amount + customerFee;

  await updateTransactionMetadata(String(transaction.id), {
    sakurupiah_trx_id: sakurupiahDataObj.trx_id,
    payment_status: 'pending',
    customer_fee: customerFee,
    qr_link: qrLink,
    payment_link: paymentLink,
    total_amount: parseFloat(String(sakurupiahDataObj.amount || amount)),
    sakurupiah_response: sakurupiahData
  });

  const invoice =
    (typeof sakurupiahDataObj.trx_id === 'string' ? sakurupiahDataObj.trx_id : undefined) || ref_id;
  logger.dev('[TopUp] Transaction created successfully:', invoice);

  logger.dev('[TopUp] Fee calculation:', {
    baseAmount: amount,
    feePercentage: (feePercentage * 100).toFixed(2) + '%',
    customerFee: customerFee,
    totalWithFee: totalWithFee,
    paymentMethod: paymentMethod,
    fromSakurupiah: !!sakurupiahFee,
    sakurupiahRawFee: transactionData.fee,
    sakurupiahRawTotal: transactionData.total
  });

  return NextResponse.json({
    success: true,
    invoice: invoice,
    trx_id: sakurupiahDataObj.trx_id,
    ref_id: ref_id,
    amount: amount,
    total_amount: totalWithFee,
    customer_fee: customerFee,
    fee_percentage: (feePercentage * 100).toFixed(2) + '%',
    payment_method: paymentMethod,
    qr_link: qrLink || null,
    qr_url: qrLink || null,
    payment_link: paymentLink || null,
    qr_code: qrLink || null,
    payment_url: paymentLink || null,
    transaction_id: transaction.id,
    expires_at: null,
    status: (typeof sakurupiahDataObj.status === 'string' ? sakurupiahDataObj.status : undefined) || 'pending',
    gateway: 'sakurupiah',
    payment_instructions: generatePaymentInstructions({
      invoice: invoice,
      amount: totalWithFee,
      merchantName: 'ERZY STORE',
      merchantCity: 'JAKARTA'
    })
  });
});
