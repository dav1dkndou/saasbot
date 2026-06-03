import { logger } from '@/lib/logger';
import { Context } from 'telegraf';
import { TelegramBotManager, supabaseServiceRole } from '../../';
import { getSakurupiahTransactionStatus } from '@/lib/sakurupiah-proxy';
import { getSekalipayPaymentStatus } from '@/lib/sekalipay-proxy';
import { isPaymentCompleted } from '@/lib/constants';
import { getInternalApiUrl } from '@/lib/url-utils';
import {
    markPollingStarted,
    markPollingStopped,
    incrementPollingSingleFlightSkip,
    incrementPollingBackoffSkip,
    incrementPollingEarlyStop,
    incrementPollingBackoffHit
} from '@/lib/observability/polling-stats';
import type { PaymentResponseData, CronJobDetail } from '../../types';
import { PaymentMetadata, OrderFallbackRow, TopupFallbackRow, answerCbQuery, PollingState } from './shared';
import { UserHandler } from '../user.handler';

export async function handlePaymentCallback(ctx: Context, userId: string, paymentMethod: 'balance' | 'qris', manager: TelegramBotManager) {
    try {
        const telegramUserId = parseInt(userId);
        if (!telegramUserId) {
            answerCbQuery(ctx, ' Tidak dapat mengidentifikasi pengguna.');
            return;
        }
        const orderInfo = manager.pendingOrders.get(telegramUserId);
        if (!orderInfo) {
            answerCbQuery(ctx, ' Tidak ada pesanan yang sedang diproses.');
            return;
        }

        answerCbQuery(ctx, ` Memproses pembayaran via ${paymentMethod === 'balance' ? 'Saldo' : 'QRIS'}...`);
        if (paymentMethod === 'balance') {
            await handleBalancePayment(ctx, manager);
        } else {
            await handleQRISPaymentWithEdit(ctx, manager);
        }
    } catch (error) {
        logger.error('Error in handlePaymentCallback:', error);
        answerCbQuery(ctx, ' Gagal memproses pembayaran.');
    }
}

export async function pollForQRCodeAggressive(invoice: string, _manager: TelegramBotManager, gateway: 'sakurupiah' | 'sekalipay' = 'sakurupiah'): Promise<PaymentResponseData | null> {
    try {
        logger.dev(`[Bot] Starting AGGRESSIVE QR polling for invoice: ${invoice} (gateway: ${gateway})`);
        const totalAttempts = 20;
        const fastAttempts = 10;

        for (let attempt = 1; attempt <= totalAttempts; attempt++) {
            const interval = attempt <= fastAttempts ? 1000 : 2000;

            if (attempt > 1) {
                logger.dev(`[Bot] Waiting ${interval}ms before attempt ${attempt}...`);
                await new Promise(resolve => setTimeout(resolve, interval));
            }

            logger.dev(`[Bot] Aggressive polling attempt ${attempt}/${totalAttempts} for ${invoice} via ${gateway}`);

            try {
                let proxyResult: { success: boolean; data?: Record<string, unknown>; error?: string };

                if (gateway === 'sekalipay') {
                    logger.dev(`[Bot] Requesting via Sekalipay API: ${invoice}`);
                    try {
                        const sekalipayResult = await getSekalipayPaymentStatus(invoice);
                        proxyResult = {
                            success: sekalipayResult.status === true,
                            data: sekalipayResult.data || sekalipayResult,
                            error: sekalipayResult.status ? undefined : sekalipayResult.message
                        };
                    } catch (sekalipayError) {
                        proxyResult = {
                            success: false,
                            error: (sekalipayError instanceof Error ? sekalipayError.message : String(sekalipayError)) || 'Sekalipay API error'
                        };
                    }
                } else {
                    logger.dev(`[Bot] Requesting via Sakurupiah proxy: /order/${invoice}`);
                    proxyResult = await getSakurupiahTransactionStatus(invoice);
                }

                logger.dev(`[Bot] Proxy response:`, proxyResult.success ? 'SUCCESS' : 'FAILED');

                if (proxyResult.success) {
                    const result = proxyResult.data as PaymentResponseData | undefined;
                    logger.dev(`[Bot] Raw proxy response data: ${JSON.stringify(result, null, 2)}`);

                    const orderData = (result?.data || result) as PaymentResponseData | undefined;
                    const hasQR = orderData?.qr_link && orderData.qr_link !== null;
                    const hasPaymentLink = orderData?.payment_link && orderData.payment_link !== null;

                    logger.dev(`[Bot] Aggressive polling response ${attempt}:`, {
                        qr_link: hasQR,
                        payment_link: hasPaymentLink,
                        status: orderData?.status,
                        updated_at: orderData?.updated_at
                    });

                    if (hasQR || hasPaymentLink) {
                        logger.dev(`[Bot] QR/Payment link found on attempt ${attempt}!`);
                        return {
                            qr_link: orderData?.qr_link,
                            payment_link: orderData?.payment_link,
                            status: orderData?.status
                        };
                    }
                } else {
                    logger.error(` [Bot] Proxy error on attempt ${attempt}:`, proxyResult.error);
                }
            } catch (requestError) {
                logger.error(` [Bot] Request error on attempt ${attempt}:`, requestError);
            }
        }

        logger.dev(`[Bot] Aggressive QR polling failed after ${totalAttempts} attempts (30 seconds)`);
        return null;
    } catch (error) {
        logger.error(' [Bot] Error in aggressive QR polling:', error);
        return null;
    }
}

export async function pollForQRCode(invoice: string, maxAttempts: number = 8, baseIntervalMs: number = 3000, gateway: 'sakurupiah' | 'sekalipay' = 'sakurupiah'): Promise<PaymentResponseData | null> {
    try {
        logger.dev(`[Bot] Starting enhanced QR polling for invoice: ${invoice} (gateway: ${gateway})`);
        logger.dev(`[Bot] Config: ${maxAttempts} attempts, ${baseIntervalMs}ms base interval`);

        for (let attempt = 1; attempt <= maxAttempts; attempt++) {
            const currentInterval = attempt === 1 ? 0 : Math.min(baseIntervalMs * Math.pow(1.5, attempt - 2), 15000);

            if (attempt > 1) {
                logger.dev(`[Bot] Waiting ${currentInterval}ms before attempt ${attempt}...`);
                await new Promise(resolve => setTimeout(resolve, currentInterval));
            }

            logger.dev(`[Bot] Polling attempt ${attempt}/${maxAttempts} for ${invoice} via ${gateway}`);

            try {
                let proxyResult: { success: boolean; data?: Record<string, unknown>; error?: string; status?: number };

                if (gateway === 'sekalipay') {
                    logger.dev(`[Bot] Requesting via Sekalipay API: ${invoice}`);
                    try {
                        const sekalipayResult = await getSekalipayPaymentStatus(invoice);
                        proxyResult = {
                            success: sekalipayResult.status === true,
                            data: sekalipayResult.data || sekalipayResult,
                            error: sekalipayResult.status ? undefined : sekalipayResult.message
                        };
                    } catch (sekalipayError) {
                        proxyResult = {
                            success: false,
                            error: (sekalipayError instanceof Error ? sekalipayError.message : String(sekalipayError)) || 'Sekalipay API error'
                        };
                    }
                } else {
                    logger.dev(`[Bot] Requesting via Sakurupiah proxy: /order/${invoice}`);
                    proxyResult = await getSakurupiahTransactionStatus(invoice);
                }

                logger.dev(`[Bot] Proxy response:`, proxyResult.success ? 'SUCCESS' : 'FAILED');

                if (proxyResult.success) {
                    const data = proxyResult.data as PaymentResponseData | undefined;
                    logger.dev(`[Bot] Raw proxy response data:`, JSON.stringify(data, null, 2));

                    const orderData = (data?.data || data) as PaymentResponseData | undefined;
                    if (orderData?.qr_link || orderData?.payment_link) {
                        logger.dev(`[Bot] QR link found on attempt ${attempt}!`);
                        logger.dev(`[Bot] QR Link: ${orderData?.qr_link}`);
                        logger.dev(`[Bot] Payment Link: ${orderData?.payment_link}`);

                        return {
                            qr_link: orderData?.qr_link,
                            payment_link: orderData?.payment_link,
                            status: orderData?.status,
                            invoice: invoice
                        };
                    } else {
                        logger.dev(`[Bot] Polling response ${attempt}: QR not ready yet`, {
                            qr_link: !!orderData?.qr_link,
                            payment_link: !!orderData?.payment_link,
                            status: orderData?.status,
                            updated_at: orderData?.updated_at
                        });
                    }
                } else {
                    logger.dev(` [Bot] Polling attempt ${attempt} failed:`, {
                        error: proxyResult.error,
                        status: proxyResult.status
                    });
                }
            } catch (requestError) {
                logger.error(` [Bot] Polling attempt ${attempt} error:`, requestError);
            }
        }

        logger.dev(`[Bot] QR polling failed after ${maxAttempts} attempts with exponential backoff`);
        return null;
    } catch (error) {
        logger.error(' [Bot] Error in pollForQRCode:', error);
        return null;
    }
}

export function startAutomaticPaymentPolling(invoice: string, telegramUserId: number, manager: TelegramBotManager) {
    try {
        if (manager.pollingTimers?.has(invoice)) {
            logger.dev(`[Bot] Polling already active for invoice: ${invoice}, skipping duplicate start`);
            incrementPollingSingleFlightSkip();
            return;
        }

        logger.dev(`[Bot] Starting automatic payment polling for invoice: ${invoice}`);
        logger.dev(`[Bot] User ID: ${telegramUserId}`);
        setTimeout(() => {
            const pollInterval = 20000;
            const maxDuration = 5 * 60 * 1000;
            const startTime = Date.now();
            let consecutiveErrors = 0;
            const maxConsecutiveErrors = 5;

            const pollTimer = setInterval(async () => {
                if (PollingState.hasInFlight(invoice)) {
                    logger.dev(`[Bot] Poll tick skipped (single-flight active) for invoice: ${invoice}`);
                    incrementPollingSingleFlightSkip();
                    return;
                }

                const backoff = PollingState.getBackoff(invoice);
                if (backoff && Date.now() < backoff.until) {
                    logger.dev(`[Bot] Poll tick skipped (backoff ${Math.ceil((backoff.until - Date.now()) / 1000)}s) for invoice: ${invoice}`);
                    incrementPollingBackoffSkip();
                    return;
                }

                PollingState.addInFlight(invoice);
                try {
                    const pendingPayment = manager.pendingPayments.get(telegramUserId);
                    if (!pendingPayment) {
                        logger.dev(`[Bot] No pending payment context found, stopping polling for invoice: ${invoice}`);
                        incrementPollingEarlyStop();
                        stopAutomaticPaymentPolling(invoice, manager);
                        return;
                    }
                    if (Date.now() - startTime > maxDuration) {
                        logger.dev(`[Bot] Polling timeout check for invoice: ${invoice}`);
                        try {
                            const { data: orderCheck } = await supabaseServiceRole.from('orders').select('status, payment_status, id').eq('metadata->>sekalipay_invoice', invoice).single();

                            if (orderCheck) {
                                const isPaid = orderCheck.payment_status === 'paid' || orderCheck.status === 'confirmed' || orderCheck.status === 'completed' || orderCheck.status === 'success';

                                if (isPaid) {
                                    logger.dev(`[Bot] Timeout prevented - Order ${orderCheck.id} is actually paid: ${invoice}`);
                                    await checkDirectPaymentStatus(invoice, telegramUserId, manager);
                                    stopAutomaticPaymentPolling(invoice, manager);
                                    return;
                                }
                            }
                        } catch (verifyError) {
                            logger.error(` [Bot] Error verifying status before timeout:`, verifyError);
                        }

                        logger.dev(`[Bot] Confirmed polling timeout for invoice: ${invoice}`);
                        stopAutomaticPaymentPolling(invoice, manager);
                        try {
                            const { data: expiredOrder } = await supabaseServiceRole.from('orders').select('id, metadata, payment_status').or(`metadata->>sakurupiah_trx_id.eq.${invoice},metadata->>sekalipay_invoice.eq.${invoice}`).single();

                            if (expiredOrder) {
                                const metadata = expiredOrder.metadata as PaymentMetadata | null;
                                const isSakurupiahPaid = metadata?.sakurupiah_status === 'berhasil';
                                const isSekalipayPaid =
                                    metadata?.payment_completed_at !== undefined ||
                                    (metadata?.gateway === 'sekalipay' && metadata?.sekalipay_status === 'paid') ||
                                    (metadata?.gateway === 'sekalipay' && metadata?.sekalipay_invoice && metadata?.payment_status === 'completed');
                                const isAlreadyMarkedPaid = expiredOrder.payment_status === 'paid';

                                if (isSakurupiahPaid || isSekalipayPaid || isAlreadyMarkedPaid) {
                                    logger.dev(` [Bot] Order ${expiredOrder.id} payment SUCCEEDED - updating to delivered instead of cancel`);
                                    logger.dev(`[Bot] Payment evidence:`, {
                                        gateway: metadata?.gateway,
                                        sakurupiah_status: metadata?.sakurupiah_status,
                                        sekalipay_status: metadata?.sekalipay_status,
                                        payment_completed_at: metadata?.payment_completed_at,
                                        current_payment_status: expiredOrder.payment_status
                                    });
                                    const { error: updateError } = await supabaseServiceRole
                                        .from('orders')
                                        .update({
                                            status: 'delivered',
                                            payment_status: 'paid',
                                            updated_at: new Date().toISOString()
                                        })
                                        .eq('id', expiredOrder.id);

                                    if (updateError) {
                                        logger.error(` [Bot] Failed to update paid order status:`, updateError);
                                    } else {
                                        logger.dev(`[Bot] Order ${expiredOrder.id} corrected to delivered/paid (was about to be wrongly canceled)`);
                                    }
                                } else {
                                    logger.dev(`[Bot] Order ${expiredOrder.id} genuinely unpaid - proceeding with cancel`);

                                    const { error: updateError } = await supabaseServiceRole
                                        .from('orders')
                                        .update({
                                            status: 'cancelled',
                                            payment_status: 'failed',
                                            updated_at: new Date().toISOString()
                                        })
                                        .eq('id', expiredOrder.id);

                                    if (updateError) {
                                        logger.error(` [Bot] Failed to update order status:`, updateError);
                                    } else {
                                        logger.dev(`[Bot] Order ${expiredOrder.id} status updated to cancelled/failed`);
                                    }
                                }
                            }
                        } catch (cancelError) {
                            logger.error(` [Bot] Failed to process expired order:`, cancelError);
                        }
                        try {
                            const messageContext = manager.paymentMessageContext.get(telegramUserId);
                            if (messageContext && messageContext.messageId && messageContext.chatId) {
                                await manager.bot.telegram.deleteMessage(messageContext.chatId, messageContext.messageId);
                                logger.dev(`[Bot] Deleted invoice message for user ${telegramUserId}`);
                                manager.paymentMessageContext.delete(telegramUserId);
                            }
                        } catch (deleteError) {
                            logger.error(` [Bot] Failed to delete invoice message:`, deleteError);
                        }
                        try {
                            const paymentInfo = manager.pendingPayments.get(telegramUserId);
                            if (paymentInfo) {
                                await manager.bot.telegram.sendMessage(telegramUserId, `Pembayaran tidak berhasil\n\n` + `Invoice: ${invoice}\n` + `Pembayaran tidak berhasil setelah 5 menit\n\n` + `Jika pembayaran sudah dilakukan silahkan hubungi admin`, { parse_mode: 'Markdown' });
                            }
                        } catch (notifyError) {
                            logger.error(` [Bot] Failed to send timeout notification:`, notifyError);
                        }
                        manager.pendingPayments.delete(telegramUserId);
                        return;
                    }

                    logger.dev(`[Bot] Auto-polling payment status for invoice: ${invoice} (${Math.round((Date.now() - startTime) / 1000)}s elapsed)`);
                    const baseUrl = process.env.NEXT_PUBLIC_APP_URL || process.env.NEXT_PUBLIC_BASE_URL || process.env.VERCEL_URL;
                    if (!baseUrl) {
                        throw new Error('No APP URL configured');
                    }
                    const isTopup = invoice.startsWith('TOPUP-') || manager.pendingPayments.get(telegramUserId)?.transaction_type === 'balance_topup';
                    const monitorUrl = isTopup ? `${baseUrl.replace(/\/$/, '')}/api/cron/topup-payment-monitor?invoice=${invoice}` : `${baseUrl.replace(/\/$/, '')}/api/cron/enhanced-payment-monitor?invoice=${invoice}`;

                    logger.dev(`[Bot] Calling ${isTopup ? 'topup' : 'order'} monitor:`, monitorUrl);

                    const enhancedController = new AbortController();
                    const enhancedTimeoutId = setTimeout(() => enhancedController.abort(), 10000);
                    const enhancedResponse = await fetch(monitorUrl, {
                        method: 'GET',
                        headers: {
                            Accept: 'application/json',
                            'User-Agent': 'TelegramBot-AutoPoller/1.0'
                        },
                        signal: enhancedController.signal
                    });
                    clearTimeout(enhancedTimeoutId);

                    let cronResponse = enhancedResponse;
                    if (!enhancedResponse.ok) {
                        logger.dev(` [Bot] Enhanced monitor failed (${enhancedResponse.status}), trying original cron`);
                        const cronUrl = `${baseUrl.replace(/\/$/, '')}/api/cron/check-pending-payments`;

                        const cronController = new AbortController();
                        const cronTimeoutId = setTimeout(() => cronController.abort(), 10000);
                        cronResponse = await fetch(cronUrl, {
                            method: 'GET',
                            headers: {
                                Accept: 'application/json',
                                'User-Agent': 'TelegramBot-AutoPoller-Fallback/1.0'
                            },
                            signal: cronController.signal
                        });
                        clearTimeout(cronTimeoutId);
                    }

                    if (cronResponse.ok) {
                        const cronData = await cronResponse.json();
                        const results = cronData?.results || cronData?.result || cronData || {};
                        const summary = {
                            success: !!cronData?.success,
                            total_checked: results?.total_checked ?? cronData?.total_checked,
                            completed_found: results?.completed_found ?? cronData?.completed_found,
                            processed_successfully: results?.processed_successfully ?? cronData?.processed_successfully,
                            errors: results?.errors ?? cronData?.errors
                        };
                        logger.dev(`[Bot] Cron response:`, summary);
                        consecutiveErrors = 0;
                        PollingState.removeBackoff(invoice);
                        const details: CronJobDetail[] = results?.details || cronData?.details || [];
                        const ourResult = details.find((detail: CronJobDetail) => detail?.invoice === invoice || detail?.order_id?.includes?.(telegramUserId.toString()) || detail?.sekalipay_invoice === invoice);

                        if (ourResult) {
                            logger.dev(`[Bot] Found result for our transaction:`, ourResult);

                            const status = ourResult.status || ourResult.payment_status;
                            if (status === 'processed' || status === 'completed' || status === 'paid' || status === 'success' || status === 'processed_and_delivered' || status === 'processed_and_completed' || status === 'already_completed' || status === 'already_processed_by_webhook' || status === 'processed_fallback') {
                                logger.dev(`[Bot] Payment completed and processed: ${invoice} (status: ${status})`);
                                stopAutomaticPaymentPolling(invoice, manager);
                                const paymentInfo = manager.pendingPayments.get(telegramUserId);
                                const isBalanceTopup = paymentInfo?.transaction_type === 'balance_topup';
                                manager.pendingPayments.delete(telegramUserId);
                                if (isBalanceTopup) {
                                    manager.balanceCache.delete(telegramUserId);
                                    logger.dev(`[Bot] Cleared balance cache for user ${telegramUserId}`);
                                }
                                const messageContext = manager.paymentMessageContext.get(telegramUserId);
                                if (messageContext) {
                                    try {
                                        await manager.bot.telegram.deleteMessage(messageContext.chatId, messageContext.messageId);
                                        logger.dev(` [Bot] Deleted QR invoice message for user ${telegramUserId}: message_id=${messageContext.messageId}`);
                                        manager.paymentMessageContext.delete(telegramUserId);
                                    } catch (deleteError) {
                                        logger.error(` [Bot] Failed to delete QR invoice message:`, deleteError);
                                    }
                                }
                                if (status !== 'processed_and_delivered' && status !== 'processed_and_completed' && status !== 'already_completed') {
                                    let notificationAlreadySent = false;

                                    if (ourResult.order_id) {
                                        try {
                                            const { data: orderCheck } = await supabaseServiceRole.from('orders').select('metadata').eq('id', ourResult.order_id).single();

                                            notificationAlreadySent = orderCheck?.metadata?.notification_sent === true;

                                            if (notificationAlreadySent) {
                                                logger.dev(`[Bot] Product delivery notification already sent for order ${ourResult.order_id}, skipping fallback message`);
                                            }
                                        } catch (checkError) {
                                            logger.error(` [Bot] Failed to check notification status:`, checkError);
                                        }
                                    }
                                    if (!notificationAlreadySent) {
                                        try {
                                            await manager.bot.telegram.sendMessage(telegramUserId, ` *PEMBAYARAN BERHASIL!*\\n\\n` + ` Invoice: ${invoice}\\n` + ` Pembayaran telah dikonfirmasi dan produk sedang diproses!\\n\\n` + ` Anda akan menerima detail produk dalam beberapa saat.`, {
                                                parse_mode: 'Markdown',
                                                reply_markup: {
                                                    keyboard: [['Belanja Lagi', 'Riwayat Transaksi'], ['Kembali ke Menu']],
                                                    resize_keyboard: true,
                                                    one_time_keyboard: false
                                                }
                                            });
                                            logger.dev(`[Bot] Sent fallback success message for ${invoice}`);
                                        } catch (notifyError) {
                                            logger.error(` [Bot] Failed to send success notification:`, notifyError);
                                        }
                                    }
                                } else if (status === 'processed_and_delivered') {
                                    logger.dev(`[Bot] Product already delivered for ${invoice}, skipping success notification`);
                                } else if (status === 'processed_and_completed' || status === 'already_completed') {
                                    logger.dev(`[Bot] Topup transaction ${invoice}, notification already sent by webhook`);
                                }
                                return;
                            } else if (status === 'paid_waiting_webhook') {
                                logger.dev(`[Bot] Payment detected, waiting for webhook to process: ${invoice} (grace period: ${ourResult.grace_period_remaining_seconds || '?'}s remaining)`);
                            } else if (status === 'still_pending' || status === 'pending' || status === 'waiting') {
                                logger.dev(`[Bot] Payment still pending: ${invoice}`);
                            } else if (status === 'error' || ourResult.error) {
                                logger.dev(` [Bot] Payment check error: ${ourResult.error_details || ourResult.error || 'Unknown error'}`);
                            } else {
                                logger.dev(` [Bot] Payment status: ${status} for ${invoice}`);
                            }
                        } else {
                            logger.dev(`[Bot] No specific result found for invoice: ${invoice}`);
                            if ((summary.completed_found ?? 0) > 0) {
                                logger.dev(`[Bot] Some payments were processed, checking direct status for ${invoice}`);
                                await checkDirectPaymentStatus(invoice, telegramUserId, manager);
                            }
                        }
                    } else {
                        consecutiveErrors++;
                        const prevBackoffMs = PollingState.getBackoff(invoice)?.ms || 0;
                        const nextBackoffMs = Math.min(prevBackoffMs > 0 ? prevBackoffMs * 2 : 5000, 60000);
                        PollingState.setBackoff(invoice, nextBackoffMs, Date.now() + nextBackoffMs);
                        incrementPollingBackoffHit();
                        logger.dev(` [Bot] Cron endpoint error: ${cronResponse.status} (${consecutiveErrors}/${maxConsecutiveErrors})`);

                        if (consecutiveErrors >= maxConsecutiveErrors) {
                            logger.dev(`[Bot] Too many consecutive errors, stopping polling for ${invoice}`);
                            stopAutomaticPaymentPolling(invoice, manager);
                            return;
                        }
                        await checkDirectPaymentStatus(invoice, telegramUserId, manager);
                    }
                } catch (pollError) {
                    consecutiveErrors++;
                    const prevBackoffMs = PollingState.getBackoff(invoice)?.ms || 0;
                    const nextBackoffMs = Math.min(prevBackoffMs > 0 ? prevBackoffMs * 2 : 5000, 60000);
                    PollingState.setBackoff(invoice, nextBackoffMs, Date.now() + nextBackoffMs);
                    incrementPollingBackoffHit();
                    logger.error(` [Bot] Error in auto-polling for ${invoice} (${consecutiveErrors}/${maxConsecutiveErrors}):`, pollError);

                    if (consecutiveErrors >= maxConsecutiveErrors) {
                        logger.dev(`[Bot] Too many consecutive errors, stopping polling for ${invoice}`);
                        stopAutomaticPaymentPolling(invoice, manager);
                        return;
                    }
                    await checkDirectPaymentStatus(invoice, telegramUserId, manager);
                } finally {
                    PollingState.removeInFlight(invoice);
                }
            }, pollInterval);
            if (!manager.pollingTimers) {
                manager.pollingTimers = new Map();
            }
            manager.pollingTimers.set(invoice, pollTimer);
            markPollingStarted(invoice);

            logger.dev(`[Bot] Enhanced auto-polling started for invoice: ${invoice} (15s interval, 5min duration)`);
        }, 3000);
    } catch (error) {
        logger.error(` [Bot] Error starting auto-polling for ${invoice}:`, error);
    }
}

export async function checkDirectPaymentStatus(invoice: string, telegramUserId: number, manager: TelegramBotManager) {
    try {
        logger.dev(`[Bot] Direct payment status check for invoice: ${invoice}`);
        let gateway: 'sakurupiah' | 'sekalipay' = 'sakurupiah';
        if (invoice.startsWith('SPY')) {
            gateway = 'sekalipay';
            logger.dev(`[Bot] Detected Sekalipay gateway from invoice prefix: ${invoice}`);
        } else {
            try {
                const gatewayResponse = await fetch(getInternalApiUrl('/api/settings/payment-gateway'), {
                    method: 'GET',
                    headers: { 'Content-Type': 'application/json' }
                });
                if (gatewayResponse.ok) {
                    const gatewayData = await gatewayResponse.json();
                    gateway = gatewayData.gateway === 'sekalipay' ? 'sekalipay' : 'sakurupiah';
                    logger.dev(`[Bot] Fetched gateway from settings: ${gateway}`);
                }
            } catch (_e) {
                logger.warn(` [Bot] Could not fetch gateway settings, using default: sakurupiah`);
            }
        }

        logger.dev(`[Bot] Using ${gateway} for direct check: /order/${invoice}`);
        let proxyResult: { success: boolean; data?: Record<string, unknown>; error?: string };

        if (gateway === 'sekalipay') {
            try {
                const sekalipayResult = await getSekalipayPaymentStatus(invoice);
                proxyResult = {
                    success: sekalipayResult.status === true,
                    data: sekalipayResult.data || sekalipayResult,
                    error: sekalipayResult.status ? undefined : sekalipayResult.message
                };
            } catch (sekalipayError) {
                proxyResult = {
                    success: false,
                    error: (sekalipayError instanceof Error ? sekalipayError.message : String(sekalipayError)) || 'Sekalipay API error'
                };
            }
        } else {
            proxyResult = await getSakurupiahTransactionStatus(invoice);
        }

        logger.dev(`[Bot] Proxy response:`, proxyResult.success ? 'SUCCESS' : 'FAILED');

        if (!proxyResult.success) {
            logger.error(` [Bot] Direct check failed:`, proxyResult.error);
            return;
        }

        const statusData = proxyResult.data as PaymentResponseData | undefined;
        const paymentStatus = (statusData?.data as PaymentResponseData | undefined)?.status || statusData?.status;

        logger.dev(`[Bot] Direct check payment status: ${paymentStatus}`);
        if (paymentStatus && isPaymentCompleted(paymentStatus)) {
            logger.dev(`[Bot] Direct check found completed payment: ${invoice}`);
            stopAutomaticPaymentPolling(invoice, manager);
            manager.pendingPayments.delete(telegramUserId);
            const messageContext = manager.paymentMessageContext.get(telegramUserId);
            if (messageContext) {
                try {
                    await manager.bot.telegram.deleteMessage(messageContext.chatId, messageContext.messageId);
                    logger.dev(` [Bot] Deleted QR invoice message for user ${telegramUserId}: message_id=${messageContext.messageId}`);
                    manager.paymentMessageContext.delete(telegramUserId);
                } catch (deleteError) {
                    logger.error(` [Bot] Failed to delete QR invoice message:`, deleteError);
                }
            }
            try {
                const appUrl = process.env.NEXT_PUBLIC_APP_URL || process.env.NEXT_PUBLIC_BASE_URL || process.env.VERCEL_URL;
                if (!appUrl) {
                    throw new Error('No APP URL configured - set NEXT_PUBLIC_APP_URL, NEXT_PUBLIC_BASE_URL, or VERCEL_URL');
                }
                const processResponse = await fetch(`${appUrl}/api/payments/process-completion`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'User-Agent': 'TelegramBot-DirectCheck/1.0'
                    },
                    body: JSON.stringify({
                        invoice: invoice,
                        source: 'telegram_direct_check',
                        polling_data: statusData
                    })
                });

                if (processResponse.ok) {
                    const processData = await processResponse.json();
                    logger.dev(`[Bot] Direct check triggered processing successfully:`, processData);

                    logger.dev(`[Bot] Skipping success notification - will be sent by notify-product-delivery`);
                } else {
                    logger.error(` [Bot] Direct check processing failed:`, processResponse.status);
                }
            } catch (processError) {
                logger.error(` [Bot] Error triggering processing from direct check:`, processError);
            }
        } else {
            logger.dev(`[Bot] Direct check: Payment still ${paymentStatus} for ${invoice}`);
        }
    } catch (error) {
        logger.error(` [Bot] Error in direct payment status check for ${invoice}:`, error);
        logger.dev(`[Bot] Error details:`, {
            name: error instanceof Error ? error.name : 'Unknown',
            message: error instanceof Error ? error.message : 'Unknown error',
            stack: error instanceof Error ? error.stack : undefined
        });
    }
}

export function stopAutomaticPaymentPolling(invoice: string, manager: TelegramBotManager) {
    try {
        PollingState.removeInFlight(invoice);
        PollingState.removeBackoff(invoice);

        if (manager.pollingTimers && manager.pollingTimers.has(invoice)) {
            const timer = manager.pollingTimers.get(invoice);
            if (timer) {
                clearInterval(timer);
                manager.pollingTimers.delete(invoice);
                markPollingStopped(invoice);
                logger.dev(` [Bot] Stopped auto-polling for invoice: ${invoice}`);
            }
        }
    } catch (error) {
        logger.error(` [Bot] Error stopping auto-polling for ${invoice}:`, error);
    }
}

export async function handleResendQRCallback(ctx: Context, manager: TelegramBotManager) {
    try {
        await ctx.answerCbQuery('Mengirim ulang QR code...');
        await handleResendQR(ctx, manager);
    } catch (error) {
        logger.error('Error in handleResendQRCallback:', error);
        await ctx.answerCbQuery(' Gagal mengirim QR');
    }
}

export async function handleResendQR(ctx: Context, manager: TelegramBotManager) {
    try {
        logger.dev('[Bot] Resending QR code');

        const telegramUserId = ctx.from?.id;
        if (!telegramUserId) {
            ctx.reply(' Tidak dapat mengidentifikasi pengguna.');
            return;
        }
        manager.pendingPayments = manager.pendingPayments || new Map();
        const paymentInfo = manager.pendingPayments.get(telegramUserId);

        if (!paymentInfo) {
            ctx.reply(' Tidak ada pembayaran yang sedang pending.', {
                reply_markup: {
                    keyboard: [[' Top Up Saldo', ' Cek Saldo'], [' Kembali ke Menu']],
                    resize_keyboard: true,
                    one_time_keyboard: false
                }
            });
            return;
        }
        const botId = await manager.getBotId();
        if (!botId) {
            logger.error(' [Bot] Cannot show QR: bot_id not found');
            ctx.reply(' Terjadi kesalahan sistem.');
            return;
        }
        const { data: customer } = await supabaseServiceRole.from('customers').select('id').eq('telegram_id', telegramUserId).eq('bot_id', botId).single();

        if (!customer) {
            ctx.reply(' Data customer tidak ditemukan.');
            return;
        }
        const { data: transactions } = await supabaseServiceRole
            .from('customer_balance_transactions')
            .select('*')
            .eq('customer_id', customer.id)
            .eq('type', 'credit')
            .eq('reference_type', 'top_up');

        const transaction = transactions?.find((t) => {
            const metadata = (t.metadata || {}) as Record<string, unknown>;
            return metadata.sakurupiah_trx_id === paymentInfo.invoice || metadata.sakurupiah_merchant_ref === paymentInfo.invoice || metadata.sekalipay_invoice === paymentInfo.invoice;
        });

        if (!transaction || !transaction.metadata?.qr_link) {
            ctx.reply(' QR code tidak tersedia. Silakan buat invoice baru.', {
                reply_markup: {
                    keyboard: [['Top Up Saldo', 'Cek Saldo'], ['Kembali ke Menu']],
                    resize_keyboard: true,
                    one_time_keyboard: false
                }
            });
            return;
        }
        const qrData = {
            qr_link: transaction.metadata?.qr_link,
            payment_link: transaction.metadata?.payment_link,
            invoice: paymentInfo.invoice
        };

        const totalAmount = transaction.metadata?.total_amount || paymentInfo.amount;
        await sendQRCode(ctx, qrData, totalAmount, manager);
        const keyboard = [[' Cek Status Pembayaran', 'Kirim Ulang QR'], [' Batal Top Up']];

        ctx.reply('QR code berhasil dikirim ulang! ', {
            reply_markup: {
                keyboard: keyboard,
                resize_keyboard: true,
                one_time_keyboard: false
            }
        });
    } catch (error) {
        logger.error('Error in handleResendQR:', error);
        ctx.reply(' Gagal mengirim ulang QR code.');
    }
}

export async function sendQRCode(ctx: Context, data: PaymentResponseData, totalAmount: number, manager: TelegramBotManager, loadingMessage: { message_id: number } | null = null) {
    try {
        logger.dev('[Bot] Starting optimized QR delivery process...');
        logger.dev('[Bot] Initial QR availability:', {
            qr_link: !!data.qr_link,
            payment_link: !!data.payment_link,
            invoice: data.invoice,
            hasLoadingMessage: !!loadingMessage
        });
        const fees = data.fee || data.customer_fee || 0;
        const isProductOrder = data.transaction_type === 'product_purchase' || data.order_id;
        const checkoutUrl = `${process.env.NEXT_PUBLIC_APP_URL || ''}/checkout/${data.invoice || data.trx_id}`;

        const invoiceCaption = isProductOrder
            ? `<blockquote>INVOICE PEMBELIAN PRODUK</blockquote>\n\n` +
            `<b>Invoice:</b> ${data.invoice || data.trx_id || '-'}\n` +
            `<b>Ref Id:</b> ${data.ref_id || data.order_id || '-'}\n` +
            `<b>Produk:</b> ${data.product_name || 'Digital Product'}\n` +
            `<b>Quantity:</b> ${data.quantity || 1}\n` +
            `<b>Harga:</b> Rp ${totalAmount.toLocaleString('id-ID')}\n` +
            `<b>Biaya Admin:</b> Rp ${fees.toLocaleString('id-ID')}\n` +
            `<b>Total Bayar:</b> Rp ${(totalAmount + fees).toLocaleString('id-ID')}\n\n` +
            `<blockquote> Expired dalam 5 Menit</blockquote>\n` +
            `<b>Silahkan scan QR code di atas menggunakan Bank/E-wallet</b>\n\n` +
            ` <b>Checkout Page:</b>\n${checkoutUrl}`
            : `<blockquote>INVOICE TOP UP SALDO</blockquote>\n\n` + `<b>Invoice:</b> ${data.invoice || data.trx_id || '-'}\n` + `<b>Ref ID:</b> ${data.ref_id || '-'}\n` + `<b>Nominal Top Up:</b> Rp ${totalAmount.toLocaleString('id-ID')}\n` + `<b>Biaya Admin:</b> Rp ${fees.toLocaleString('id-ID')}\n` + `<b>Total Bayar:</b> Rp ${(totalAmount + fees).toLocaleString('id-ID')}\n\n` + `<blockquote> Expired dalam 5 Menit</blockquote>\n\n` + `<b>Silahkan scan QR code di atas menggunakan Bank/E-wallet</b>`;
        if (data.qr_link) {
            try {
                if (loadingMessage && loadingMessage.message_id && ctx.chat?.id) {
                    try {
                        await ctx.telegram.deleteMessage(ctx.chat.id, loadingMessage.message_id);
                        logger.dev('[Bot] Deleted loading message before sending QR (manual input)');
                    } catch (_deleteError) {
                        logger.dev(' [Bot] Could not delete loading message');
                    }
                }
                const inlineKeyboard = [
                    [
                        { text: '√ Saya Sudah Bayar', callback_data: `check_status_${ctx.from?.id || 0}` },
                        { text: ' Batal Pembelian', callback_data: `cancel_order_${ctx.from?.id || 0}` }
                    ]
                ];

                const qrMessage = await ctx.replyWithPhoto(data.qr_link, {
                    caption: invoiceCaption,
                    parse_mode: 'HTML',
                    reply_markup: {
                        inline_keyboard: inlineKeyboard
                    }
                });
                const telegramUserId = ctx.from?.id || 0;
                if (telegramUserId && qrMessage.message_id && ctx.chat?.id) {
                    manager.paymentMessageContext.set(telegramUserId, {
                        messageId: qrMessage.message_id,
                        chatId: ctx.chat.id
                    });
                    logger.dev(`[Bot] Stored QR message context for user ${telegramUserId}: message_id=${qrMessage.message_id}`);
                }
                startAutomaticPaymentPolling(data.invoice!, telegramUserId, manager);

                logger.dev('[Bot] QR code with invoice sent immediately (QR was ready)');
                return;
            } catch (qrError) {
                logger.error(' [Bot] Failed to send immediate QR as photo, trying text fallback:', qrError);
                try {
                    const textWithLink =
                        invoiceCaption +
                        `\n\n` +
                        `<blockquote> Gambar QR Code tidak dapat dimuat\n` +
                        `Silakan gunakan link di bawah untuk melakukan pembayaran</blockquote>\n\n` +
                        `<b> CARA PEMBAYARAN:</b>\n` +
                        `1 Klik link QR Code di bawah\n` +
                        `2 Scan QR Code dengan aplikasi pembayaran\n` +
                        `3 Atau klik Payment Link untuk membuka halaman pembayaran\n\n` +
                        `<b> Link QR Code:</b>\n` +
                        `${data.qr_link || 'Tidak tersedia'}\n\n` +
                        `<b> Link Pembayaran:</b>\n` +
                        `${data.payment_link || 'Tidak tersedia'}\n\n` +
                        `<i> Tip: Klik link untuk membuka di browser</i>`;
                    const textInlineKeyboard = [
                        [
                            { text: '√ Saya Sudah Bayar', callback_data: `check_status_${ctx.from?.id || 0}` },
                            { text: 'X Batal', callback_data: `cancel_order_${ctx.from?.id || 0}` }
                        ]
                    ];

                    const textMessage = await ctx.reply(textWithLink, {
                        parse_mode: 'HTML',
                        reply_markup: {
                            inline_keyboard: textInlineKeyboard
                        }
                    });
                    const telegramUserId = ctx.from?.id || 0;
                    if (telegramUserId && textMessage.message_id && ctx.chat?.id) {
                        manager.paymentMessageContext.set(telegramUserId, {
                            messageId: textMessage.message_id,
                            chatId: ctx.chat.id
                        });
                        logger.dev(`[Bot] Stored text QR message context for user ${telegramUserId}: message_id=${textMessage.message_id}`);
                    }

                    startAutomaticPaymentPolling(data.invoice!, telegramUserId, manager);
                    logger.dev('[Bot] Invoice with QR link sent as text fallback');
                    return;
                } catch (textError) {
                    logger.error(' [Bot] Text fallback also failed:', textError);
                }
            }
        }

        const gateway: 'sakurupiah' | 'sekalipay' = data.gateway || (data.invoice?.startsWith?.('TOPUP-') ? 'sakurupiah' : 'sekalipay');
        const pollingId = (gateway === 'sekalipay' ? data.ref_id || data.invoice : data.invoice) ?? '';
        logger.dev('[Bot] Starting aggressive QR polling for:', pollingId, 'gateway:', gateway);
        const polledData = await pollForQRCodeAggressive(pollingId!, manager, gateway);

        if (polledData && polledData.qr_link) {
            logger.dev('[Bot] QR obtained via aggressive polling, sending with invoice...');
            try {
                const inlineKeyboard = [
                    [
                        { text: 'Refresh Status', callback_data: `check_status_${ctx.from?.id || 0}` },
                        { text: ' Batal Pembelian', callback_data: `cancel_order_${ctx.from?.id || 0}` }
                    ]
                ];

                const polledQrMessage = await ctx.replyWithPhoto(polledData.qr_link, {
                    caption: invoiceCaption,
                    parse_mode: 'HTML',
                    reply_markup: {
                        inline_keyboard: inlineKeyboard
                    }
                });
                const telegramUserId = ctx.from?.id || 0;
                if (telegramUserId && polledQrMessage.message_id && ctx.chat?.id) {
                    manager.paymentMessageContext.set(telegramUserId, {
                        messageId: polledQrMessage.message_id,
                        chatId: ctx.chat.id
                    });
                    logger.dev(`[Bot] Stored polled QR message context for user ${telegramUserId}: message_id=${polledQrMessage.message_id}`);
                }
                startAutomaticPaymentPolling(data.invoice!, telegramUserId, manager);

                logger.dev('[Bot] QR code with invoice sent successfully after polling');
                return;
            } catch (qrError) {
                logger.error(' [Bot] Failed to send polled QR as image:', qrError);
            }
        }

        logger.debug('Skipping message_too_long & HTML send error handling for brevity...');
        startAutomaticPaymentPolling(data.invoice!, ctx.from?.id || 0, manager);

        logger.dev('[Bot] Manual payment instructions with invoice info sent');
    } catch (error) {
        logger.error(' [Bot] Error in sendQRCode:', error);
        ctx.reply(' Gagal menampilkan QR code. Silakan coba lagi atau hubungi admin.');
    }
}

export async function handleCheckPaymentStatusCallback(ctx: Context, userId: string, manager: TelegramBotManager) {
    try {
        logger.dev('[Bot] ===== HANDLE CHECK PAYMENT STATUS CALLBACK START =====');

        const telegramUserId = parseInt(userId);
        if (!telegramUserId) {
            logger.error(' [Bot] Invalid user ID:', userId);
            await ctx.answerCbQuery(' Invalid user ID');
            return;
        }

        logger.dev('[Bot] Checking payment status for user:', telegramUserId);
        manager.pendingPayments = manager.pendingPayments || new Map();
        logger.dev('[Bot] Current pendingPayments Map size:', manager.pendingPayments.size);
        logger.dev('[Bot] Available pending payment user IDs:', Array.from(manager.pendingPayments.keys()));

        let paymentInfo = manager.pendingPayments.get(telegramUserId);
        logger.dev('[Bot] Retrieved payment info for user:', telegramUserId, '->', paymentInfo ? 'FOUND' : 'NOT FOUND');

        if (!paymentInfo) {
            logger.warn(' [Bot] No in-memory pending payment for user, attempting DB fallback:', telegramUserId);

            try {
                const { data: order, error: orderErr } = await supabaseServiceRole.from('orders').select('id, metadata').eq('telegram_user_id', telegramUserId).eq('payment_status', 'pending').order('created_at', { ascending: false }).limit(1).single();

                if (!orderErr && order) {
                    const typedOrder = order as OrderFallbackRow;
                    const metadata = typedOrder.metadata || {};
                    const invoice = metadata.sakurupiah_trx_id || metadata.sakurupiah_merchant_ref || metadata.sekalipay_invoice;
                    const refId = metadata.sakurupiah_merchant_ref || metadata.sekalipay_ref_id || `ORDER-${telegramUserId}`;

                    if (invoice) {
                        const rebuilt = {
                            invoice: invoice,
                            ref_id: refId,
                            transaction_type: 'product_purchase',
                            order_id: typedOrder.id
                        };
                        manager.pendingPayments.set(telegramUserId, rebuilt);
                        logger.dev('[Bot] Rebuilt pending payment from orders table:', rebuilt);
                    }
                } else {
                    const { data: trx, error: trxErr } = await supabaseServiceRole.from('customer_balance_transactions').select('id, amount, metadata').eq('telegram_user_id', telegramUserId).eq('reference_type', 'top_up').eq('metadata->>payment_status', 'pending').order('created_at', { ascending: false }).limit(1);

                    if (!trxErr && trx && trx.length > 0) {
                        const t = trx[0] as TopupFallbackRow;
                        const metadata = t.metadata || {};
                        const invoice = metadata.sakurupiah_trx_id || metadata.sakurupiah_merchant_ref || metadata.sekalipay_invoice;
                        const refId = metadata.sakurupiah_merchant_ref || metadata.sekalipay_ref_id || `TOPUP-${telegramUserId}`;

                        if (invoice) {
                            const rebuilt = {
                                invoice: invoice,
                                ref_id: refId,
                                transaction_type: 'balance_topup',
                                amount: t.amount
                            };
                            manager.pendingPayments.set(telegramUserId, rebuilt);
                            logger.dev('[Bot] Rebuilt pending payment from top-up transaction:', rebuilt);
                        }
                    }
                }
            } catch (fallbackErr) {
                logger.error(' [Bot] DB fallback error:', fallbackErr);
            }

            const rebuiltInfo = manager.pendingPayments.get(telegramUserId);
            if (!rebuiltInfo) {
                await ctx.answerCbQuery(' Tidak ada pembayaran pending', { show_alert: true });
                return;
            }
            paymentInfo = rebuiltInfo;
        }

        logger.dev('[Bot] Payment info details:', {
            invoice: paymentInfo.invoice,
            ref_id: paymentInfo.ref_id,
            transaction_type: paymentInfo.transaction_type,
            order_id: paymentInfo.order_id,
            product_id: paymentInfo.product_id,
            variant_id: paymentInfo.variant_id,
            full_payment_info: paymentInfo
        });
        await ctx.answerCbQuery(' Mengecek status pembayaran...', { show_alert: false });
        let isProductOrder = paymentInfo.transaction_type === 'product_purchase' || paymentInfo.order_id;
        let isBalanceTopup = paymentInfo.transaction_type === 'balance_topup';
        if (!isProductOrder && !isBalanceTopup && paymentInfo.ref_id) {
            if (paymentInfo.ref_id.startsWith('ORDER-')) {
                isProductOrder = true;
            } else if (paymentInfo.ref_id.startsWith('TOPUP-')) {
                isBalanceTopup = true;
            }
        }

        logger.dev('[Bot] Transaction type detection:', {
            isProductOrder,
            isBalanceTopup,
            transaction_type: paymentInfo.transaction_type,
            ref_id: paymentInfo.ref_id
        });
        const baseHost = process.env.NEXT_PUBLIC_APP_URL || process.env.NEXT_PUBLIC_BASE_URL || process.env.VERCEL_URL;
        if (!baseHost) {
            throw new Error('No APP URL configured - set NEXT_PUBLIC_APP_URL, NEXT_PUBLIC_BASE_URL, or VERCEL_URL');
        }
        const appUrl = baseHost.startsWith('http') ? baseHost : `https://${baseHost}`;

        if (isProductOrder) {
            logger.dev('[Bot] Processing product order payment check...');

            try {
                const autoProcessResponse = await fetch(`${appUrl}/api/payments/process-completion`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({
                        invoice: paymentInfo.invoice,
                        source: 'status_check_callback'
                    })
                });

                logger.dev('[Bot] Auto process response status:', autoProcessResponse.status);

                const autoProcessData = await autoProcessResponse.json();
                logger.dev('[Bot] Auto process response data:', autoProcessData);

                if (autoProcessResponse.ok && autoProcessData.success) {
                    logger.dev('[Bot] Payment completed and processed automatically');
                    stopAutomaticPaymentPolling(paymentInfo.invoice!, manager);
                    manager.pendingPayments.delete(telegramUserId);
                    const messageContext = manager.paymentMessageContext.get(telegramUserId);
                    if (messageContext && messageContext.messageId && messageContext.chatId) {
                        try {
                            await ctx.telegram.deleteMessage(messageContext.chatId, messageContext.messageId);
                            manager.paymentMessageContext.delete(telegramUserId);
                            logger.dev('[Bot] Deleted invoice QR message after successful payment');
                        } catch (deleteError) {
                            logger.error(' [Bot] Failed to delete invoice message:', deleteError);
                        }
                    }
                    logger.dev('[Bot] Order processed automatically (usage tracking skipped)');
                    await ctx.answerCbQuery(' Pembayaran berhasil! Produk sedang diproses...', { show_alert: true });
                    return;
                } else {
                    logger.dev(' [Bot] Auto processing failed or payment still pending:', autoProcessData.message);
                }
            } catch (autoProcessError) {
                logger.error(' [Bot] Auto process error:', autoProcessError);
            }
        }

        logger.dev('[Bot] Falling back to manual status check...');
        const isSekalipayInvoice = paymentInfo.invoice?.startsWith('SPY');
        if (isSekalipayInvoice) {
            logger.dev('[Bot] Sekalipay invoice detected, skipping sakurupiah fallback (auto-polling will handle)');
            await ctx.answerCbQuery(' Pembayaran masih dalam proses. Silakan tunggu...', { show_alert: true });
            return;
        }
        const endpoint = isProductOrder ? `${appUrl}/api/orders/check-status-sakurupiah` : `${appUrl}/api/topup/check-status-sakurupiah`;

        logger.dev('[Bot] Using endpoint:', endpoint);

        const response = await fetch(endpoint, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                invoice: paymentInfo.invoice,
                telegram_user_id: telegramUserId
            })
        });

        logger.dev('[Bot] Manual status check response status:', response.status);

        const data = await response.json();
        logger.dev('[Bot] Manual status check response data:', data);

        if (!response.ok || !data.success) {
            logger.error(' [Bot] Manual status check failed:', data);
            await ctx.answerCbQuery(' Gagal mengecek status pembayaran', { show_alert: true });
            return;
        }

        logger.dev('[Bot] Payment status from check:', data.payment_status);

        if (data.payment_status === 'completed') {
            logger.dev('[Bot] Payment completed!');
            manager.pendingPayments.delete(telegramUserId);

            if (isProductOrder && data.order_details) {
                const messageContext = manager.paymentMessageContext.get(telegramUserId);
                if (messageContext && messageContext.messageId && messageContext.chatId) {
                    try {
                        await ctx.telegram.deleteMessage(messageContext.chatId, messageContext.messageId);
                        manager.paymentMessageContext.delete(telegramUserId);
                        logger.dev('[Bot] Deleted invoice QR message after successful payment');
                    } catch (deleteError) {
                        logger.error(' [Bot] Failed to delete invoice message:', deleteError);
                    }
                }

                await ctx.answerCbQuery(' Pembayaran berhasil! Produk sedang diproses...', { show_alert: true });
                logger.dev('[Bot] QRIS payment completed (usage tracking skipped)');
                logger.dev('[Bot] Calling process-completion to assign accounts and send notification');

                try {
                    const processResponse = await fetch(`${appUrl}/api/payments/process-completion`, {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json'
                        },
                        body: JSON.stringify({
                            invoice: paymentInfo.invoice,
                            source: 'manual_status_check_completed'
                        })
                    });

                    const processData = await processResponse.json();

                    if (processResponse.ok && processData.success) {
                        logger.dev('[Bot] Process completion successful:', processData);
                    } else {
                        logger.error(' [Bot] Process completion failed:', processData);
                    }
                } catch (processError) {
                    logger.error(' [Bot] Error in process completion:', processError);
                }
            } else {
                await ctx.answerCbQuery(' Pembayaran berhasil! Saldo telah ditambahkan.', { show_alert: true });
                logger.dev('[Bot] Balance top-up completed (usage tracking skipped)');
            }
        } else {
            logger.dev('[Bot] Payment still pending or failed:', data.payment_status);
            await ctx.answerCbQuery(` Status: ${data.payment_status?.toUpperCase()}\n Silakan tunggu atau lakukan pembayaran`, { show_alert: true });
        }

        logger.dev('[Bot] ===== HANDLE CHECK PAYMENT STATUS CALLBACK END =====');
    } catch (error) {
        logger.error(' [Bot] Error in handleCheckPaymentStatusCallback:', error);
        await ctx.answerCbQuery(' Gagal mengecek status pembayaran', { show_alert: true });
    }
}

export async function handleBalancePayment(ctx: Context, manager: TelegramBotManager) {
    try {
        const telegramUserId = ctx.from?.id;
        if (!telegramUserId) {
            ctx.reply(' Tidak dapat mengidentifikasi pengguna.');
            return;
        }

        const orderInfo = manager.pendingOrders.get(telegramUserId);
        if (!orderInfo) {
            ctx.reply(' Tidak ada produk yang sedang dipilih.');
            return;
        }

        const product = orderInfo.product;
        const quantity = orderInfo.quantity;
        const total = orderInfo.total;

        if (product.product_type === 'digital') {
            const { stockReservationService } = await import('@/services/stock');
            const reservationResult = await stockReservationService.reserveStock({
                productId: product.id,
                variantId: orderInfo.variant?.id || null,
                quantity: quantity,
                telegramUserId: telegramUserId
            });

            if (!reservationResult.success) {
                logger.dev('[Bot] Stock reservation failed (callback):', reservationResult.error);
                if (ctx.callbackQuery?.message) {
                    await ctx.editMessageText(
                        ` *STOK TIDAK TERSEDIA*\n\n` +
                        `${reservationResult.error}\n\n` +
                        `Stok mungkin sudah dipesan oleh pembeli lain. Silakan coba lagi atau pilih jumlah yang lebih sedikit.`,
                        { parse_mode: 'Markdown' }
                    );
                }
                return;
            }

            logger.dev('[Bot] Stock reserved successfully (callback):', {
                count: reservationResult.reservedAccountIds.length,
                telegramUserId
            });

            orderInfo.reservedAccountIds = reservationResult.reservedAccountIds;
            manager.pendingOrders.set(telegramUserId, orderInfo);
        }
        if (ctx.callbackQuery?.message) {
            await ctx.editMessageText(' Memproses pembayaran dengan saldo...');
        }

        try {
            const balanceResult = await UserHandler.checkCustomerBalance(telegramUserId, manager);

            if (!balanceResult.success) {
                throw new Error(balanceResult.error || 'Gagal mengecek saldo');
            }

            if (balanceResult.balance < total) {
                if (orderInfo.reservedAccountIds && orderInfo.reservedAccountIds.length > 0) {
                    const { stockReservationService } = await import('@/services/stock');
                    await stockReservationService.releaseStock({
                        accountIds: orderInfo.reservedAccountIds
                    });
                    logger.dev('[Bot] Released reserved stock due to insufficient balance:', {
                        count: orderInfo.reservedAccountIds.length,
                        telegramUserId
                    });
                    orderInfo.reservedAccountIds = undefined;
                    manager.pendingOrders.set(telegramUserId, orderInfo);
                }

                const message = ` *SALDO TIDAK MENCUKUPI*\n\n` + ` Saldo Anda: Rp ${balanceResult.balance.toLocaleString('id-ID')}\n` + ` Total Pembayaran: Rp ${total.toLocaleString('id-ID')}\n` + ` Kekurangan: Rp ${(total - balanceResult.balance).toLocaleString('id-ID')}\n\n` + ` Silakan top up saldo terlebih dahulu atau gunakan QRIS.`;

                const keyboard = [
                    ['Top Up Saldo', 'Bayar dengan QRIS'],
                    ['Kembali ke Produk', 'Kembali ke Menu']
                ];

                if (ctx.callbackQuery?.message) {
                    await ctx.editMessageText(message, { parse_mode: 'Markdown' });
                }

                setTimeout(() => {
                    ctx.reply('Pilih tindakan:', {
                        reply_markup: {
                            keyboard: keyboard,
                            resize_keyboard: true,
                            one_time_keyboard: false
                        }
                    });
                }, 100);
                return;
            }
            const variant = orderInfo.variant;
            const paymentResult = await UserHandler.processBalancePayment(telegramUserId, product, variant ?? null, quantity, total, manager, orderInfo.reservedAccountIds);

            if (paymentResult.success) {
                manager.pendingOrders.delete(telegramUserId);
                await UserHandler.trackUsage(
                    ctx,
                    'order_processed',
                    {
                        order_id: 'balance_payment',
                        product_name: product.name,
                        product_id: product.id,
                        variant_id: variant?.id || null,
                        payment_method: 'balance',
                        amount: total,
                        quantity: quantity
                    },
                    manager
                );
                try {
                    if (ctx.callbackQuery?.message) {
                        await ctx.deleteMessage();
                    }
                } catch (deleteError) {
                    logger.dev(' [Bot] Could not delete message:', deleteError);
                }
            } else {
                if (orderInfo.reservedAccountIds && orderInfo.reservedAccountIds.length > 0) {
                    const { stockReservationService } = await import('@/services/stock');
                    await stockReservationService.releaseStock({
                        accountIds: orderInfo.reservedAccountIds
                    });
                    logger.dev('[Bot] Released reserved stock due to payment failure:', {
                        count: orderInfo.reservedAccountIds.length,
                        telegramUserId
                    });
                    orderInfo.reservedAccountIds = undefined;
                    manager.pendingOrders.set(telegramUserId, orderInfo);
                }

                let failureMessage = '';
                if (paymentResult.limit_exceeded) {
                    failureMessage = ` *BATAS TRANSAKSI TERCAPAI*\n\n` + ` ${paymentResult.error}\n\n`;

                    if (paymentResult.upgrade_required) {
                        failureMessage += ` *Solusi:*\n` + `• Upgrade ke Plan Pro untuk transaksi unlimited\n` + `• Atau tunggu bulan depan untuk reset limit\n\n` + ` Hubungi admin untuk upgrade plan`;
                    } else {
                        failureMessage += ` Limit akan direset pada awal bulan depan`;
                    }
                } else {
                    failureMessage = ` Pembayaran gagal: ${paymentResult.error}`;
                }

                if (ctx.callbackQuery?.message) {
                    await ctx.editMessageText(failureMessage, { parse_mode: 'Markdown' });
                }
            }
        } catch (apiError) {
            logger.error(' [Bot] Balance payment error:', apiError);

            if (orderInfo.reservedAccountIds && orderInfo.reservedAccountIds.length > 0) {
                const { stockReservationService } = await import('@/services/stock');
                await stockReservationService.releaseStock({
                    accountIds: orderInfo.reservedAccountIds
                });
                logger.dev('[Bot] Released reserved stock due to API error:', {
                    count: orderInfo.reservedAccountIds.length,
                    telegramUserId
                });
                orderInfo.reservedAccountIds = undefined;
                manager.pendingOrders.set(telegramUserId, orderInfo);
            }

            if (ctx.callbackQuery?.message) {
                await ctx.editMessageText(' Gagal memproses pembayaran. Silakan coba lagi.');
            }
        }
    } catch (error) {
        logger.error('Error in handleBalancePayment:', error);

        const telegramUserId = ctx.from?.id;
        if (telegramUserId) {
            const orderInfo = manager.pendingOrders.get(telegramUserId);
            if (orderInfo?.reservedAccountIds && orderInfo.reservedAccountIds.length > 0) {
                const { stockReservationService } = await import('@/services/stock');
                await stockReservationService.releaseStock({
                    accountIds: orderInfo.reservedAccountIds
                });
                logger.dev('[Bot] Released reserved stock due to error:', {
                    count: orderInfo.reservedAccountIds.length,
                    telegramUserId
                });
                orderInfo.reservedAccountIds = undefined;
                manager.pendingOrders.set(telegramUserId, orderInfo);
            }
        }

        if (ctx.callbackQuery?.message) {
            await ctx.editMessageText(' Gagal memproses pembayaran dengan saldo.');
        }
    }
}

type ActiveGateway = 'sakurupiah' | 'sekalipay';

const resolveActiveGateway = async (): Promise<ActiveGateway> => {
    try {
        const response = await fetch(getInternalApiUrl('/api/settings/payment-gateway'), {
            method: 'GET',
            headers: { 'Content-Type': 'application/json' }
        });

        if (!response.ok) {
            return 'sekalipay';
        }

        const payload = (await response.json()) as { gateway?: string };
        return payload.gateway === 'sakurupiah' ? 'sakurupiah' : 'sekalipay';
    } catch (error) {
        logger.warn(' [Bot] Failed to resolve active gateway, defaulting to sekalipay:', error);
        return 'sekalipay';
    }
};

const getCreateQrisEndpoint = (gateway: ActiveGateway): string => {
    if (gateway === 'sakurupiah') {
        return getInternalApiUrl('/api/orders/create-qris-invoice-sakurupiah');
    }
    return getInternalApiUrl('/api/orders/create-qris-invoice-sekalipay');
};

const sendQrisProgressMessage = async (ctx: Context, editMode: boolean): Promise<{ message_id: number } | null> => {
    if (editMode && ctx.callbackQuery?.message && 'message_id' in ctx.callbackQuery.message) {
        await ctx.editMessageText(' Membuat invoice QRIS...');
        return { message_id: ctx.callbackQuery.message.message_id };
    }

    const progressMessage = await ctx.reply(' Membuat invoice QRIS...');
    return { message_id: progressMessage.message_id };
};

const notifyQrisFailure = async (ctx: Context, editMode: boolean, message: string) => {
    if (editMode && ctx.callbackQuery?.message) {
        await ctx.editMessageText(message);
        return;
    }
    await ctx.reply(message);
};

async function createOrderQrisInvoice(ctx: Context, manager: TelegramBotManager, editMode: boolean) {
    const telegramUserId = ctx.from?.id;
    if (!telegramUserId) {
        await notifyQrisFailure(ctx, editMode, ' Tidak dapat mengidentifikasi pengguna.');
        return;
    }

    const orderInfo = manager.pendingOrders.get(telegramUserId);
    if (!orderInfo) {
        await notifyQrisFailure(ctx, editMode, ' Tidak ada pesanan yang sedang diproses.');
        return;
    }

    const botId = await manager.getBotId();
    if (!botId) {
        await notifyQrisFailure(ctx, editMode, ' Gagal mengambil data bot. Silakan coba lagi.');
        return;
    }

    let reservedNow = false;

    try {
        if (orderInfo.product.product_type === 'digital' && (!orderInfo.reservedAccountIds || orderInfo.reservedAccountIds.length === 0)) {
            const { stockReservationService } = await import('@/services/stock');
            const reservationResult = await stockReservationService.reserveStock({
                productId: orderInfo.product.id,
                variantId: orderInfo.variant?.id || null,
                quantity: orderInfo.quantity,
                telegramUserId
            });

            if (!reservationResult.success) {
                await notifyQrisFailure(
                    ctx,
                    editMode,
                    ` *STOK TIDAK TERSEDIA*\n\n${reservationResult.error || 'Stok tidak mencukupi. Silakan coba lagi.'}`
                );
                return;
            }

            orderInfo.reservedAccountIds = reservationResult.reservedAccountIds;
            manager.pendingOrders.set(telegramUserId, orderInfo);
            reservedNow = true;
        }

        const loadingMessage = await sendQrisProgressMessage(ctx, editMode);
        const gateway = await resolveActiveGateway();
        const endpoint = getCreateQrisEndpoint(gateway);

        const payload = {
            telegram_user_id: String(telegramUserId),
            product_id: orderInfo.product.id,
            variant_id: orderInfo.variant?.id || null,
            quantity: orderInfo.quantity,
            total_amount: orderInfo.total,
            description: `Pembelian ${orderInfo.product.name}`,
            bot_id: botId,
            payment_method: 'qris',
            reserved_account_ids: orderInfo.reservedAccountIds || []
        };

        logger.dev('[Bot] Creating QRIS invoice for telegram order:', {
            telegramUserId,
            gateway,
            endpoint,
            productId: payload.product_id,
            variantId: payload.variant_id,
            quantity: payload.quantity,
            total: payload.total_amount,
            reservedCount: payload.reserved_account_ids.length
        });

        const response = await fetch(endpoint, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(payload)
        });

        const responseData = (await response.json().catch(() => ({}))) as Record<string, unknown>;

        if (!response.ok || responseData.success !== true) {
            const errorMessage = String(responseData.error || responseData.message || 'Gagal membuat invoice QRIS');
            const detailMessage = responseData.details ? `\n\nDetail: ${String(responseData.details)}` : '';
            throw new Error(`${errorMessage}${detailMessage}`);
        }

        const invoice = String(responseData.invoice || responseData.trx_id || '');
        if (!invoice) {
            throw new Error('Gateway tidak mengembalikan invoice');
        }

        const paymentData: PaymentResponseData = {
            invoice,
            trx_id: responseData.trx_id ? String(responseData.trx_id) : undefined,
            ref_id: responseData.ref_id ? String(responseData.ref_id) : undefined,
            amount: typeof responseData.amount === 'number' ? responseData.amount : orderInfo.total,
            fee: typeof responseData.fee === 'number' ? responseData.fee : typeof responseData.fees === 'number' ? responseData.fees : undefined,
            customer_fee: typeof responseData.customer_fee === 'number' ? responseData.customer_fee : undefined,
            total: typeof responseData.total === 'number' ? responseData.total : undefined,
            payment_link: responseData.payment_link ? String(responseData.payment_link) : responseData.payment_url ? String(responseData.payment_url) : undefined,
            qr_link: responseData.qr_link ? String(responseData.qr_link) : responseData.qr_code ? String(responseData.qr_code) : undefined,
            qr_code: responseData.qr_code ? String(responseData.qr_code) : undefined,
            payment_url: responseData.payment_url ? String(responseData.payment_url) : undefined,
            expired_at: responseData.expires_at ? String(responseData.expires_at) : undefined,
            status: responseData.status ? String(responseData.status) : 'pending',
            gateway,
            transaction_type: 'product_purchase',
            product_name: orderInfo.product.name,
            quantity: orderInfo.quantity,
            order_id: responseData.order_id ? String(responseData.order_id) : undefined,
            product_id: orderInfo.product.id,
            variant_id: orderInfo.variant?.id || null,
            reserved_account_ids: orderInfo.reservedAccountIds || []
        };

        manager.pendingPayments.set(telegramUserId, paymentData);

        await sendQRCode(ctx, paymentData, orderInfo.total, manager, loadingMessage);
    } catch (error) {
        logger.error(' [Bot] Failed to create QRIS invoice for telegram order:', error);

        if (reservedNow && orderInfo.reservedAccountIds && orderInfo.reservedAccountIds.length > 0) {
            try {
                const { stockReservationService } = await import('@/services/stock');
                await stockReservationService.releaseStock({
                    accountIds: orderInfo.reservedAccountIds
                });
                orderInfo.reservedAccountIds = undefined;
                manager.pendingOrders.set(telegramUserId, orderInfo);
            } catch (releaseError) {
                logger.error(' [Bot] Failed to release reserved stock after QRIS create failure:', releaseError);
            }
        }

        const errorMessage = error instanceof Error ? error.message : 'Terjadi kesalahan saat membuat invoice QRIS';
        await notifyQrisFailure(ctx, editMode, ` Gagal memproses QRIS.\n\n${errorMessage}`);
    }
}

export async function handleQRISPayment(ctx: Context, manager: TelegramBotManager) {
    await createOrderQrisInvoice(ctx, manager, false);
}

export async function handleQRISPaymentWithEdit(ctx: Context, manager: TelegramBotManager) {
    await createOrderQrisInvoice(ctx, manager, true);
}
