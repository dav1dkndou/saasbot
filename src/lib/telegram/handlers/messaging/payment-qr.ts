import { logger } from '@/lib/logger';
import { Context } from 'telegraf';
import { TelegramBotManager } from '../..';
import { CallbackHandler } from '../callback.handler';
import type { PaymentResponseData } from '../../types';
import { buildPaymentKeyboard, startAutomaticPolling, storePaymentMessageContext } from './shared';

export async function sendQRCode(
    ctx: Context,
    data: PaymentResponseData,
    totalAmount: number,
    loadingMessage: { message_id: number } | null = null,
    manager: TelegramBotManager
) {
    try {
        logger.dev('[Bot] Starting optimized QR delivery process...');
        logger.dev('[Bot] Initial QR availability:', {
            qr_link: !!data.qr_link,
            payment_link: !!data.payment_link,
            invoice: data.invoice,
            hasLoadingMessage: !!loadingMessage
        });

        const fees = data.fee || data.customer_fee || 0;
        const baseAmount = data.amount || totalAmount - fees;
        const isProductOrder = data.transaction_type === 'product_purchase' || data.order_id;

        const checkoutUrl = `${process.env.NEXT_PUBLIC_APP_URL || ''}/checkout/${data.invoice || data.trx_id}`;

        const invoiceCaption = isProductOrder
            ? `<blockquote>INVOICE PEMBELIAN PRODUK</blockquote>\n\n` +
            `<b>Invoice:</b> ${data.invoice || data.trx_id || '-'}\n` +
            `<b>Ref Id:</b> ${data.ref_id || data.order_id || '-'}\n` +
            `<b>Produk:</b> ${data.product_name || 'Digital Product'}\n` +
            `<b>Quantity:</b> ${data.quantity || 1}\n` +
            `<b>Harga:</b> Rp ${baseAmount.toLocaleString('id-ID')}\n` +
            `<b>Biaya Admin:</b> Rp ${fees.toLocaleString('id-ID')}\n` +
            `<b>Total Bayar:</b> Rp ${totalAmount.toLocaleString('id-ID')}\n\n` +
            `<blockquote> Expired dalam 5 Menit</blockquote>\n` +
            `<b>Silahkan scan QR code di atas menggunakan Bank/E-wallet</b>\n\n` +
            ` <b>Checkout Page:</b>\n${checkoutUrl}`
            : `<blockquote>INVOICE TOP UP SALDO</blockquote>\n\n` + `<b>Invoice:</b> ${data.invoice || data.trx_id || '-'}\n` + `<b>Ref ID:</b> ${data.ref_id || '-'}\n` + `<b>Nominal Top Up:</b> Rp ${baseAmount.toLocaleString('id-ID')}\n` + `<b>Biaya Admin:</b> Rp ${fees.toLocaleString('id-ID')}\n` + `<b>Total Bayar:</b> Rp ${totalAmount.toLocaleString('id-ID')}\n\n` + `<blockquote> Expired dalam 5 Menit</blockquote>\n\n` + `<b>Silahkan scan QR code di atas menggunakan Bank/E-wallet</b>`;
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

                const telegramUserId = ctx.from?.id || 0;
                const inlineKeyboard = buildPaymentKeyboard(telegramUserId, ' Batal Pembelian');

                const qrMessage = await ctx.replyWithPhoto(data.qr_link, {
                    caption: invoiceCaption,
                    parse_mode: 'HTML',
                    reply_markup: {
                        inline_keyboard: inlineKeyboard
                    }
                });

                if (telegramUserId) {
                    storePaymentMessageContext(manager, telegramUserId, qrMessage.message_id, ctx.chat?.id);
                    logger.dev(`[Bot] Stored QR message context for user ${telegramUserId}: message_id=${qrMessage.message_id}`);
                }

                startAutomaticPolling(data.invoice, telegramUserId, manager);

                logger.dev('[Bot] QR code with invoice sent immediately (QR was ready)');
                return;
            } catch (qrError) {
                logger.error(' [Bot] Failed to send immediate QR as photo, trying text fallback:', qrError);

                try {
                    const textWithLink =
                        invoiceCaption +
                        `\n\n` +
                        `<blockquote>Gambar QR Code tidak dapat dimuat\n` +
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

                    const telegramUserId = ctx.from?.id || 0;
                    const textInlineKeyboard = buildPaymentKeyboard(telegramUserId, 'X Batal');

                    const textMessage = await ctx.reply(textWithLink, {
                        parse_mode: 'HTML',
                        reply_markup: {
                            inline_keyboard: textInlineKeyboard
                        }
                    });

                    if (telegramUserId) {
                        storePaymentMessageContext(manager, telegramUserId, textMessage.message_id, ctx.chat?.id);
                        logger.dev(`[Bot] Stored text QR message context for user ${telegramUserId}: message_id=${textMessage.message_id}`);
                    }

                    startAutomaticPolling(data.invoice, telegramUserId, manager);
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
        const polledData = await CallbackHandler.pollForQRCodeAggressive(pollingId, manager, gateway);

        if (polledData && polledData.qr_link) {
            logger.dev('[Bot] QR obtained via aggressive polling, sending with invoice...');
            try {
                const telegramUserId = ctx.from?.id || 0;
                const inlineKeyboard = buildPaymentKeyboard(telegramUserId);

                const polledQrMessage = await ctx.replyWithPhoto(polledData.qr_link, {
                    caption: invoiceCaption,
                    parse_mode: 'HTML',
                    reply_markup: {
                        inline_keyboard: inlineKeyboard
                    }
                });

                if (telegramUserId) {
                    storePaymentMessageContext(manager, telegramUserId, polledQrMessage.message_id, ctx.chat?.id);
                    logger.dev(`[Bot] Stored polled QR message context for user ${telegramUserId}: message_id=${polledQrMessage.message_id}`);
                }

                startAutomaticPolling(data.invoice, telegramUserId, manager);

                logger.dev('[Bot] QR code with invoice sent successfully after polling');
                return;
            } catch (qrError) {
                logger.error(' [Bot] Failed to send polled QR as image:', qrError);
                try {
                    const escapeMarkdown = (text: string) => {
                        return text.replace(/[_*[\]()~`>#+\-=|{}.!]/g, '\\$&');
                    };

                    const qrLinkEscaped = polledData.qr_link ? escapeMarkdown(polledData.qr_link) : 'Tidak tersedia';
                    const textFallback = invoiceCaption + `\n\n QR Code Link:\n${qrLinkEscaped}`;

                    const telegramUserId = ctx.from?.id || 0;
                    const inlineKeyboard = buildPaymentKeyboard(telegramUserId);

                    const polledTextMessage = await ctx.reply(textFallback, {
                        parse_mode: 'Markdown',
                        reply_markup: {
                            inline_keyboard: inlineKeyboard
                        }
                    });

                    if (telegramUserId) {
                        storePaymentMessageContext(manager, telegramUserId, polledTextMessage.message_id, ctx.chat?.id);
                        logger.dev(`[Bot] Stored polled text message context for user ${telegramUserId}: message_id=${polledTextMessage.message_id}`);
                    }

                    startAutomaticPolling(data.invoice, telegramUserId, manager);

                    logger.dev('[Bot] QR link with invoice sent as text fallback');
                    return;
                } catch (textError) {
                    logger.error(' [Bot] Failed to send QR as text:', textError);
                }
            }
        }

        const telegramUserId = ctx.from?.id;
        if (telegramUserId) {
            try {
                const isProductOrderCurrent = data.transaction_type === 'product_purchase' || data.order_id;
                const baseUrl = process.env.NEXT_PUBLIC_APP_URL || process.env.NEXT_PUBLIC_BASE_URL || '';
                const endpoint = isProductOrderCurrent ? `${baseUrl}/api/orders/generate-qr` : `${baseUrl}/api/topup/generate-qr`;

                logger.dev('[Bot] Trying generate-qr endpoint immediately:', endpoint);
                logger.dev('[Bot] Request payload:', { invoice: data.invoice, telegram_user_id: telegramUserId });

                const qrResponse = await fetch(endpoint, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'User-Agent': 'TelegramBot-QR/1.0'
                    },
                    body: JSON.stringify({
                        invoice: data.invoice,
                        telegram_user_id: telegramUserId
                    })
                });

                logger.dev('[Bot] Generate-QR response status:', qrResponse.status);

                if (qrResponse.ok) {
                    const qrData = await qrResponse.json();
                    logger.dev('[Bot] Generate-QR response:', JSON.stringify(qrData, null, 2));

                    if (qrData.success && qrData.qr_link) {
                        try {
                            const inlineKeyboard = buildPaymentKeyboard(ctx.from?.id || 0);

                            await ctx.replyWithPhoto(qrData.qr_link, {
                                caption: invoiceCaption,
                                parse_mode: 'HTML',
                                reply_markup: {
                                    inline_keyboard: inlineKeyboard
                                }
                            });

                            startAutomaticPolling(data.invoice, ctx.from?.id || 0, manager);

                            logger.dev('[Bot] QR code image with invoice caption sent successfully via generate-qr endpoint');
                            return;
                        } catch (photoError) {
                            logger.error(' [Bot] Failed to send QR photo:', photoError);
                            const textFallback = invoiceCaption + `\n\n *QR Code Link:*\n${qrData.qr_link}`;

                            const inlineKeyboard = buildPaymentKeyboard(ctx.from?.id || 0);

                            await ctx.reply(textFallback, {
                                parse_mode: 'Markdown',
                                reply_markup: {
                                    inline_keyboard: inlineKeyboard
                                }
                            });

                            startAutomaticPolling(data.invoice, ctx.from?.id || 0, manager);

                            logger.dev('[Bot] Invoice with QR link sent as text fallback');
                            return;
                        }
                    }
                } else {
                    const errorText = await qrResponse.text();
                    logger.error(' [Bot] Generate-QR failed:', {
                        status: qrResponse.status,
                        statusText: qrResponse.statusText,
                        body: errorText
                    });
                }
            } catch (generateError) {
                logger.error(' [Bot] Generate QR endpoint failed:', generateError);
            }
        }

        const loadingQrMessage = await ctx.reply(` *SEDANG MEMUAT QR CODE*\n\n`, { parse_mode: 'Markdown' });

        if (data.invoice) {
            const bgGateway: 'sakurupiah' | 'sekalipay' = data.gateway || (data.invoice?.startsWith?.('TOPUP-') ? 'sakurupiah' : 'sekalipay');
            const bgPollingId = (bgGateway === 'sekalipay' ? data.ref_id || data.invoice : data.invoice) ?? '';
            logger.dev('[Bot] Starting background polling for QR:', bgPollingId, 'gateway:', bgGateway);
            const backgroundPolledData = await CallbackHandler.pollForQRCode(bgPollingId, 8, 5000, bgGateway);

            if (backgroundPolledData && backgroundPolledData.qr_link) {
                logger.dev('[Bot] QR link obtained via background polling');
                try {
                    await ctx.telegram.deleteMessage(ctx.chat!.id, loadingQrMessage.message_id);

                    const inlineKeyboard = buildPaymentKeyboard(ctx.from?.id || 0);

                    await ctx.replyWithPhoto(backgroundPolledData.qr_link, {
                        caption: invoiceCaption,
                        parse_mode: 'HTML',
                        reply_markup: {
                            inline_keyboard: inlineKeyboard
                        }
                    });

                    logger.dev('[Bot] QR code image with invoice caption sent successfully via background polling');
                    return;
                } catch (finalQrError) {
                    logger.error(' [Bot] Failed to send background polled QR:', finalQrError);
                }
            }
        }

        logger.dev(' [Bot] QR not available after all attempts, sending manual instructions with invoice');

        const manualInstructions = invoiceCaption.replace('Scan QR code di atas dengan aplikasi', 'Gunakan aplikasi').replace('sesuai total bayar', `sesuai total bayar (Rp ${totalAmount.toLocaleString('id-ID')})`) + `\n\n *Bantuan:*\n` + `• Hubungi admin jika mengalami kesulitan\n` + `• QR code akan tersedia dalam beberapa menit\n` + `• Gunakan tombol "Kirim Ulang QR" untuk mencoba lagi\n\n` + `*Penting:*\n` + `Transfer manual ke rekening yang tersedia dengan keterangan invoice`;

        const inlineKeyboard = buildPaymentKeyboard(ctx.from?.id || 0);

        await ctx.reply(manualInstructions, {
            parse_mode: 'Markdown',
            reply_markup: {
                inline_keyboard: inlineKeyboard
            }
        });

        startAutomaticPolling(data.invoice, ctx.from?.id || 0, manager);

        logger.dev('[Bot] Manual payment instructions with invoice info sent');
    } catch (error) {
        logger.error(' [Bot] Error in sendQRCode:', error);
        ctx.reply(' Gagal menampilkan QR code. Silakan coba lagi atau hubungi admin.');
    }
}
