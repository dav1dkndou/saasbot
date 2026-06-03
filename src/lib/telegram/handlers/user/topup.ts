import { logger } from '@/lib/logger'
import { Context } from 'telegraf'
import { TelegramBotManager, supabaseServiceRole } from '../..'
import { MessagingHandler } from '../messaging.handler'
import { getInternalApiUrl } from '@/lib/url-utils'

export async function handleSaldoMenu(ctx: Context, manager: TelegramBotManager) {
    try {
        logger.dev('[Bot] Saldo menu requested')

        const telegramId = ctx.from?.id
        let saldo = 0
        let customerInfo = null

        if (telegramId) {
            const botId = await manager.getBotId()
            if (botId) {
                const { data: customer } = await supabaseServiceRole
                    .from('customers')
                    .select('*')
                    .eq('telegram_id', telegramId)
                    .eq('bot_id', botId)
                    .single()

                customerInfo = customer
                saldo = customer?.balance || 0
            }
        }

        const username = ctx.from?.username ? `@${ctx.from.username}` : customerInfo?.first_name || 'User'

        const message =
            `*INFORMASI SALDO*\n\n` +
            `User: ${username}\n` +
            `Saldo: Rp ${saldo.toLocaleString('id-ID')}\n` +
            `Update: ${new Date().toLocaleString('id-ID')}\n\n` +
            `Fitur:\n` +
            `• Top Up dengan QRIS\n` +
            `• Riwayat Transaksi\n` +
            `• Pembayaran Otomatis`

        const inlineKeyboard = [
            [
                { text: 'Top Up', callback_data: 'topup_saldo' },
                { text: 'Riwayat', callback_data: 'refresh_orders' }
            ],
            [
                { text: 'Refresh', callback_data: 'refresh_saldo' },
                { text: 'Menu', callback_data: 'back_to_menu' }
            ]
        ]

        if (ctx.callbackQuery && ctx.callbackQuery.message) {
            try {
                await ctx.editMessageText(message, {
                    parse_mode: 'Markdown',
                    reply_markup: {
                        inline_keyboard: inlineKeyboard
                    }
                })
            } catch (_error) {
                await ctx.reply(message, {
                    parse_mode: 'Markdown',
                    reply_markup: {
                        inline_keyboard: inlineKeyboard
                    }
                })
            }
        } else {
            await ctx.reply(message, {
                parse_mode: 'Markdown',
                reply_markup: {
                    inline_keyboard: inlineKeyboard
                }
            })
        }
    } catch (error) {
        logger.error('Error in handleSaldoMenu:', error)
        ctx.reply(' Gagal memuat menu saldo.')
    }
}

export async function handleTopUpSaldo(ctx: Context, manager: TelegramBotManager) {
    try {
        logger.dev('[Bot] Top up saldo requested')

        const message =
            `*TOP UP SALDO*\n\n` +
            `Pilih nominal atau input manual:\n\n` +
            `Metode: QRIS (Semua Bank & E-Wallet)\n` +
            `Proses: Otomatis & Instan\n\n` +
            `Min: Rp 1.000 | Max: Rp 10.000.000`

        const inlineKeyboard = [
            [
                { text: '1K', callback_data: 'topup_1000' },
                { text: '5K', callback_data: 'topup_5000' },
                { text: '10K', callback_data: 'topup_10000' }
            ],
            [
                { text: '25K', callback_data: 'topup_25000' },
                { text: '50K', callback_data: 'topup_50000' },
                { text: '100K', callback_data: 'topup_100000' }
            ],
            [
                { text: '200K', callback_data: 'topup_200000' },
                { text: '500K', callback_data: 'topup_500000' },
                { text: ' Manual', callback_data: 'topup_manual' }
            ],
            [{ text: ' Kembali', callback_data: 'refresh_saldo' }]
        ]

        if (ctx.from?.id) {
            manager.pendingTopupAmounts = manager.pendingTopupAmounts || new Map()
            manager.pendingTopupAmounts.delete(ctx.from.id)
        }

        if (ctx.callbackQuery && ctx.callbackQuery.message) {
            try {
                await ctx.editMessageText(message, {
                    parse_mode: 'Markdown',
                    reply_markup: {
                        inline_keyboard: inlineKeyboard
                    }
                })
            } catch (_error) {
                await ctx.reply(message, {
                    parse_mode: 'Markdown',
                    reply_markup: {
                        inline_keyboard: inlineKeyboard
                    }
                })
            }
        } else {
            await ctx.reply(message, {
                parse_mode: 'Markdown',
                reply_markup: {
                    inline_keyboard: inlineKeyboard
                }
            })
        }
    } catch (error) {
        logger.error('Error in handleTopUpSaldo:', error)
        ctx.reply(' Gagal memuat menu top up.')
    }
}

export async function handleInputManualTopup(ctx: Context, manager: TelegramBotManager) {
    try {
        const userId = ctx.from?.id
        if (!userId) {
            ctx.reply(' Tidak dapat mengidentifikasi pengguna.')
            return
        }

        manager.pendingTopupAmounts.set(userId, true)

        const message =
            ` *INPUT MANUAL TOP UP*\n\n` +
            ` Ketik nominal yang ingin ditop up\n` +
            ` Min: Rp 10.000 | Max: Rp 10.000.000\n\n` +
            `Format yang diterima:\n` +
            `• 50000\n` +
            `• 50.000\n` +
            `• 50,000\n\n` +
            `Ketik angka saja tanpa "Rp"`

        const inlineKeyboard = [[{ text: ' Batal', callback_data: 'topup_saldo' }]]

        if (ctx.callbackQuery && ctx.callbackQuery.message) {
            try {
                await ctx.editMessageText(message, {
                    parse_mode: 'Markdown',
                    reply_markup: {
                        inline_keyboard: inlineKeyboard
                    }
                })
            } catch (_error) {
                await ctx.reply(message, {
                    parse_mode: 'Markdown',
                    reply_markup: {
                        inline_keyboard: inlineKeyboard
                    }
                })
            }
        } else {
            await ctx.reply(message, {
                parse_mode: 'Markdown',
                reply_markup: {
                    inline_keyboard: inlineKeyboard
                }
            })
        }
    } catch (error) {
        logger.error('Error in handleInputManualTopup:', error)
        ctx.reply(' Gagal memuat input manual.')
    }
}

export async function handleManualTopupInput(ctx: Context, inputText: string, manager: TelegramBotManager) {
    try {
        const userId = ctx.from?.id
        if (!userId) {
            ctx.reply(' Tidak dapat mengidentifikasi pengguna.')
            return
        }

        logger.dev('[Bot] Manual topup input received:', inputText)

        const cleanText = inputText.replace(/[^\d]/g, '')
        const amount = parseInt(cleanText)

        if (isNaN(amount) || amount < 1000) {
            ctx.reply(' Nominal minimum top up adalah Rp 10.000\n\n Silakan ketik nominal yang valid (contoh: 50000 atau 50.000)')
            return
        }

        if (amount > 10000000) {
            ctx.reply(' Nominal maximum top up adalah Rp 10.000.000\n\n Silakan ketik nominal yang valid')
            return
        }

        manager.pendingTopupAmounts.delete(userId)

        logger.dev(`[Bot] Valid manual amount: ${amount}`)

        await processTopupAmount(ctx, amount, false, manager)
    } catch (error) {
        logger.error('Error in handleManualTopupInput:', error)
        ctx.reply(' Gagal memproses input manual.')
    }
}

export async function handleTopUpAmount(ctx: Context, buttonText: string, manager: TelegramBotManager) {
    try {
        logger.dev('[Bot] Top up amount selected:', buttonText)

        let match = buttonText.match(/ Rp ([\d.,]+)/)
        if (!match) {
            match = buttonText.match(/ Top Up Rp ([\d.,]+)/)
        }
        if (!match) {
            ctx.reply(' Format nominal tidak valid.')
            return
        }

        const amountStr = match[1].replace(/[.,]/g, '')
        const amount = parseInt(amountStr)

        if (isNaN(amount) || amount < 10000) {
            ctx.reply(' Nominal minimum top up adalah Rp 10.000')
            return
        }

        await processTopupAmount(ctx, amount, false, manager)
    } catch (error) {
        logger.error('Error in handleTopUpAmount:', error)
        ctx.reply(' Gagal memproses top up.')
    }
}

export async function processTopupAmount(ctx: Context, amount: number, isFromCallback: boolean = false, manager: TelegramBotManager) {
    try {
        const telegramUserId = ctx.from?.id
        if (!telegramUserId) {
            ctx.reply(' Tidak dapat mengidentifikasi pengguna.')
            return
        }

        const loadingText = `*MEMPROSES TOP UP SALDO*\n\n` + `Membuat invoice pembayaran...\n` + `Mohon tunggu sebentar`

        let loadingMessage: { message_id: number } | undefined

        if (isFromCallback && ctx.callbackQuery?.message) {
            try {
                await ctx.editMessageText(loadingText, {
                    parse_mode: 'Markdown'
                })
                loadingMessage = ctx.callbackQuery.message
                logger.dev('[Bot] Edited message to loading state (from button)')
            } catch (_editError) {
                logger.dev(' [Bot] Could not edit message, sending new one')
                loadingMessage = await ctx.reply(loadingText, {
                    parse_mode: 'Markdown'
                })
            }
        } else {
            loadingMessage = await ctx.reply(loadingText, {
                parse_mode: 'Markdown'
            })
            logger.dev('[Bot] Sent new loading message (from manual input)')
        }

        try {
            const botId = await manager.getBotId()
            if (!botId) {
                throw new Error('bot_id not found')
            }

            let gatewayEndpoint = '/api/topup/create-invoice-sakurupiah'
            try {
                const gatewayResponse = await fetch(getInternalApiUrl('/api/settings/payment-gateway'), {
                    method: 'GET',
                    headers: { 'Content-Type': 'application/json' }
                })

                if (gatewayResponse.ok) {
                    const gatewayData = await gatewayResponse.json()
                    const activeGateway = gatewayData.gateway || 'sakurupiah'

                    logger.dev('[Bot] Active payment gateway:', activeGateway)

                    if (activeGateway === 'sekalipay') {
                        gatewayEndpoint = '/api/topup/create-invoice-sekalipay'
                    }
                } else {
                    logger.warn('[Bot] Failed to fetch gateway settings, using default (sakurupiah)')
                }
            } catch (gatewayError) {
                logger.warn('[Bot] Gateway selection error, using default:', gatewayError)
            }

            logger.dev('[Bot] Creating topup invoice via:', gatewayEndpoint)
            const response = await fetch(`${process.env.NEXT_PUBLIC_BASE_URL}${gatewayEndpoint}`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    telegram_user_id: telegramUserId,
                    amount: amount,
                    bot_id: botId
                })
            })

            const responseText = await response.text()

            if (!response.ok) {
                logger.error(' [Bot] API request failed:', {
                    status: response.status,
                    statusText: response.statusText,
                    responseText: responseText.substring(0, 200)
                })
                throw new Error(`Server error (${response.status}): ${response.statusText}`)
            }

            if (!responseText || responseText.trim() === '') {
                logger.error(' [Bot] Empty response from API')
                throw new Error('Server memberikan response kosong')
            }

            let data
            try {
                data = JSON.parse(responseText)
            } catch (parseError) {
                logger.error(' [Bot] Failed to parse API response:', parseError)
                logger.error(' [Bot] Raw response:', responseText.substring(0, 500))
                throw new Error('Response dari server tidak valid')
            }

            if (!response.ok || !data.success) {
                throw new Error(data.error || 'Failed to create invoice')
            }

            logger.dev('[Bot] Invoice created:', data.invoice)

            manager.paymentMessageContext.set(telegramUserId, {
                messageId: loadingMessage.message_id,
                chatId: ctx.chat!.id
            })

            manager.pendingPayments = manager.pendingPayments || new Map()
            const paymentData = {
                invoice: data.invoice,
                amount: amount,
                ref_id: data.ref_id,
                created_at: new Date(),
                transaction_type: 'balance_topup'
            }

            logger.dev('[Bot] STORING BALANCE TOPUP PAYMENT DATA:', JSON.stringify(paymentData, null, 2))
            manager.pendingPayments.set(telegramUserId, paymentData)
            logger.dev('[Bot] Balance topup payment data stored for user:', telegramUserId)

            const totalAmount = data.total_amount || amount
            const _fees = data.customer_fee || 0

            if (isFromCallback) {
                try {
                    await ctx.telegram.deleteMessage(ctx.chat!.id, loadingMessage.message_id)
                    logger.dev('[Bot] Deleted loading message (from button)')
                } catch (_deleteError) {
                    logger.dev(' [Bot] Could not delete loading message')
                }
            }

            logger.dev('[Bot] Sending QR code with invoice data:', {
                has_qr_link: !!data.qr_link,
                has_payment_link: !!data.payment_link,
                invoice: data.invoice,
                total_amount: totalAmount,
                isFromCallback: isFromCallback
            })

            try {
                await MessagingHandler.sendQRCode(ctx, data, totalAmount, isFromCallback ? null : loadingMessage, manager)
                logger.dev('[Bot] QR code with invoice sent successfully')
            } catch (qrError) {
                logger.error(' [Bot] QR code sending failed:', qrError)
                await ctx.reply(' Gagal mengirim QR code. Silakan coba lagi atau hubungi admin.', { parse_mode: 'Markdown' })
            }
        } catch (apiError) {
            logger.error(' [Bot] Create invoice error:', apiError)

            try {
                await ctx.telegram.editMessageText(
                    ctx.chat!.id,
                    loadingMessage.message_id,
                    undefined,
                    `GAGAL MEMBUAT INVOICE\n\n` +
                    `Terjadi kesalahan sistem\n` +
                    `Silakan coba lagi\n` +
                    {
                        parse_mode: 'Markdown'
                    }
                )
            } catch (editError) {
                logger.error(' [Bot] Failed to edit message, sending new message instead:', editError)
                await ctx.reply(
                    `GAGAL MEMBUAT INVOICE\n\n` +
                    `Terjadi kesalahan sistem\n` +
                    `Silakan coba lagi\n` +
                    {
                        parse_mode: 'Markdown'
                    }
                )
            }

            await ctx.reply('Silakan pilih menu lain:', {
                reply_markup: await manager.getStandardKeyboard(ctx)
            })
        }
    } catch (error) {
        logger.error('Error in handleTopUpAmount:', error)
        ctx.reply(' Gagal memproses top up.')
    }
}
