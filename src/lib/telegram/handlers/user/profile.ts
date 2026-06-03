import { logger } from '@/lib/logger'
import { Context } from 'telegraf'
import { supabase } from '@/lib/supabase'
import { MessagingHandler } from '../messaging.handler'

export async function handleProfile(ctx: Context) {
    try {
        const user = ctx.from
        if (!user) {
            MessagingHandler.sendOrEditMessage(ctx, ' Tidak dapat mengidentifikasi pengguna.')
            return
        }

        const { data: customer, error } = await supabase.from('customers').select('*, orders(count)').eq('telegram_user_id', user.id).single()

        if (error) {
            MessagingHandler.sendOrEditMessage(ctx, ' Gagal memuat profil Anda.')
            return
        }

        const { data: totalSpent } = await supabase.from('orders').select('total_amount').eq('telegram_user_id', user.id).eq('payment_status', 'paid')

        const total = totalSpent?.reduce((sum, order) => sum + Number(order.total_amount), 0) || 0

        let message = ' *PROFIL ANDA*\n\n'
        message += ` Nama: ${customer.first_name}${customer.last_name ? ' ' + customer.last_name : ''}\n`
        message += ` Username: ${customer.username ? '@' + customer.username : 'Tidak ada'}\n`
        message += `ID Telegram: ${customer.telegram_user_id}\n`
        message += ` Total Pesanan: ${customer.total_orders || 0}\n`
        message += ` Total Belanja: Rp ${total.toLocaleString('id-ID')}\n`
        message += ` Terakhir Aktif: ${new Date(customer.last_interaction).toLocaleString('id-ID')}\n\n`
        message += ` Informasi akun Anda aman dan terenkripsi`

        const keyboard = [[' Riwayat Transaksi', ' Cek Saldo'], [' Kembali ke Menu']]

        ctx.reply(message, {
            parse_mode: 'Markdown',
            reply_markup: {
                keyboard: keyboard,
                resize_keyboard: true,
                one_time_keyboard: false
            }
        })
    } catch (error) {
        logger.error('Error in handleProfile:', error)
        MessagingHandler.sendOrEditMessage(ctx, ' Gagal memuat profil.')
    }
}
