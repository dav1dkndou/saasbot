import { logger } from '@/lib/logger'
import { Context } from 'telegraf'
import { TelegramBotManager, supabaseServiceRole } from '../..'
import { supabase } from '@/lib/supabase'
import { createSafeCredentialDisplay } from '@/lib/security-utils'
import { UserHandler } from '../user.handler'
import { canCreateTransaction } from '@/lib/plan-enforcement'

export async function handlePurchaseConfirmation(ctx: Context, buttonText: string, manager: TelegramBotManager) {
    try {
        logger.dev('[Bot] Purchase confirmation:', buttonText)

        const productName = buttonText.replace(' Beli ', '')

        const { data: product, error } = await supabaseServiceRole.from('products').select('*').ilike('name', `%${productName}%`).eq('status', 'active').single()

        if (error || !product) {
            ctx.reply(' Produk tidak ditemukan.')
            return
        }

        await executePurchase(ctx, product.id, manager)
    } catch (error) {
        logger.error('Error in handlePurchaseConfirmation:', error)
        ctx.reply(' Gagal memproses konfirmasi pembelian.')
    }
}

export async function executePurchase(ctx: Context, productId: string, manager: TelegramBotManager) {
    try {
        const user = ctx.from
        if (!user) return

        const { data: product, error: productError } = await supabase.from('products').select('*, stores!inner(user_id)').eq('id', productId).eq('status', 'active').single()

        if (productError || !product) {
            ctx.editMessageText(' Produk tidak ditemukan atau tidak tersedia.')
            return
        }

        const storeUserId = (product.stores as { user_id: string })?.user_id
        if (storeUserId) {
            const transactionCheck = await canCreateTransaction(supabaseServiceRole, storeUserId)
            if (!transactionCheck.allowed) {
                ctx.editMessageText(' ' + (transactionCheck.error || 'Seller has reached transaction limit'))
                return
            }
        }

        logger.dev('[Purchase] Product details:', {
            id: product.id,
            name: product.name,
            type: product.product_type,
            stock: product.stock,
            available_accounts: product.available_accounts
        })

        const balanceCheck = await UserHandler.checkCustomerBalance(user.id, manager)
        if (!balanceCheck.success || balanceCheck.balance < product.price) {
            ctx.editMessageText(' Saldo tidak mencukupi. Silakan top up terlebih dahulu.')
            return
        }

        const currentBalance = balanceCheck.balance

        try {
            const orderData = {
                store_id: product.store_id,
                telegram_user_id: user.id,
                user_name: `${user.first_name}${user.last_name ? ' ' + user.last_name : ''}`,
                total_amount: product.price,
                currency: 'IDR',
                status: 'confirmed',
                payment_status: 'paid'
            }

            const { data: order, error: orderError } = await supabaseServiceRole.from('orders').insert(orderData).select().single()

            if (orderError) {
                throw new Error('Failed to create order: ' + orderError.message)
            }

            const orderItemData = {
                order_id: order.id,
                product_id: product.id,
                product_name: product.name,
                quantity: 1,
                price: product.price
            }

            const { error: orderItemError } = await supabaseServiceRole.from('order_items').insert(orderItemData)

            if (orderItemError) {
                throw new Error('Failed to create order item: ' + orderItemError.message)
            }

            const balanceUpdate = await UserHandler.updateCustomerBalance(user.id, product.price, 'purchase', `Pembelian ${product.name}`, 'order', order.id, order.id)

            if (!balanceUpdate.success) {
                throw new Error('Failed to deduct balance: ' + balanceUpdate.error_message)
            }

            if (product.product_type === 'digital') {
                logger.dev('[Purchase] Assigning digital account for order:', order.id)

                const appUrl = process.env.NEXT_PUBLIC_APP_URL || ''
                const assignResponse = await fetch(`${appUrl}/api/orders/assign-account`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        order_id: order.id,
                        product_id: product.id
                    })
                })

                if (!assignResponse.ok) {
                    const errorData = await assignResponse.json()
                    throw new Error('Failed to assign digital account: ' + errorData.error)
                }

                const assignResult = await assignResponse.json()
                logger.dev('[Purchase] Digital account assigned:', assignResult.data)

                order.assigned_account = assignResult.data
            } else {
                if (product.stock > 0) {
                    await supabaseServiceRole
                        .from('products')
                        .update({ stock: product.stock - 1 })
                        .eq('id', product.id)
                }
            }

            await UserHandler.updateCustomerStats(user.id, manager)

            const newBalance = balanceUpdate.new_balance
            let message = ` PEMBELIAN BERHASIL\n` + `╭ - - - - - - - - - - - - - - - - - - - - - ╮\n` + `┊・Produk: ${product.name}\n` + `┊・Harga: Rp. ${product.price.toLocaleString('id-ID')}\n` + `┊・Order ID: #${order.id.slice(-8)}\n`

            if (product.product_type === 'digital' && order.assigned_account) {
                const account = order.assigned_account
                const safeDisplay = createSafeCredentialDisplay(account.email, account.password)

                message += `┊ - - - - - - - - - - - - - - - - - - - - - \n` + `┊・Email: ${safeDisplay.copyableEmail}\n` + `┊・Password: ${safeDisplay.displayPassword}\n`
            }

            message += `┊ - - - - - - - - - - - - - - - - - - - - - \n` + `┊・Saldo Sebelum: Rp. ${currentBalance.toLocaleString('id-ID')}\n` + `┊・Saldo Sekarang: Rp. ${newBalance.toLocaleString('id-ID')}\n` + `┊・Status: DIKONFIRMASI\n` + `┊・Proses: ${product.product_type === 'digital' ? 'Akun siap digunakan' : 'Pesanan sedang diproses'}\n` + `╰ - - - - - - - - - - - - - - - - - - - - - ╯`

            if (product.product_type === 'digital' && order.assigned_account) {
                const account = order.assigned_account
                const safeDisplay = createSafeCredentialDisplay(account.email, account.password)
                message += `\n\n *Copy Password:*\n\`${safeDisplay.copyablePassword}\``
            }

            const keyboard = [['Riwayat Transaksi', 'List Produk'], ['Kembali ke Menu']]

            ctx.reply(message, {
                parse_mode: 'Markdown',
                reply_markup: {
                    keyboard: keyboard,
                    resize_keyboard: true,
                    one_time_keyboard: false
                }
            })
        } catch (transactionError) {
            logger.error('Transaction error:', transactionError)
            ctx.editMessageText(' Terjadi kesalahan saat memproses pembelian.\n\n' + 'Saldo Anda tidak akan terpotong.\n' + 'Silakan coba lagi atau hubungi admin.')
        }
    } catch (error) {
        logger.error(' [Purchase] Error in executePurchase:', error)

        let errorMessage = ' Terjadi kesalahan saat memproses pembelian.\n\n'

        if (error instanceof Error) {
            if (error.message.includes('Failed to assign digital account')) {
                errorMessage += ' Gagal mengassign akun digital.\n' + 'Kemungkinan akun sedang habis atau ada masalah sistem.\n\n' + ' Saldo Anda tidak akan terpotong.\n' + 'Silakan coba lagi atau hubungi admin.'
            } else if (error.message.includes('No available accounts')) {
                errorMessage += ' Akun digital untuk produk ini sedang habis.\n\n' + ' Saldo Anda tidak akan terpotong.\n' + 'Silakan coba produk lain atau hubungi admin.'
            } else if (error.message.includes('Insufficient balance')) {
                errorMessage += ' Saldo tidak mencukupi untuk pembelian ini.\n\n' + ' Silakan top up saldo terlebih dahulu.'
            } else {
                errorMessage += ' Terjadi kesalahan sistem.\n\n' + ' Saldo Anda tidak akan terpotong.\n' + 'Silakan coba lagi atau hubungi admin.'
            }
        } else {
            errorMessage += ' Terjadi kesalahan sistem.\n\n' + ' Saldo Anda tidak akan terpotong.\n' + 'Silakan coba lagi atau hubungi admin.'
        }

        ctx.reply(errorMessage, {
            reply_markup: {
                keyboard: [
                    ['List Produk', 'Cek Saldo'],
                    ['Hubungi Admin', 'Kembali ke Menu']
                ],
                resize_keyboard: true,
                one_time_keyboard: false
            }
        })
    }
}
