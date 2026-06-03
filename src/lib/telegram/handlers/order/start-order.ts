import { logger } from '@/lib/logger'
import { Context } from 'telegraf'
import { TelegramBotManager } from '../..'
import { supabase } from '@/lib/supabase'

export async function handleStartOrder(ctx: Context, manager: TelegramBotManager) {
    try {
        const botToken = manager.config.token
        logger.dev('[Order] Searching for bot with token:', botToken?.substring(0, 10) + '...')

        const { data: allBots, error: botError } = await supabase.from('bots').select('id, name, status').eq('telegram_token', botToken)

        logger.dev('[Order] Bot query result:', { allBots, botError, count: allBots?.length })

        if (botError || !allBots || allBots.length === 0) {
            logger.error(' [Order] Bot not found in database:', botError)
            ctx.reply(' Bot tidak ditemukan dalam sistem.')
            return
        }

        const botData = allBots[0]

        const { data: stores } = await supabase.from('stores').select('id').eq('bot_id', botData.id).eq('status', 'active')

        if (!stores?.length) {
            ctx.reply(' Maaf, belum ada toko yang terhubung dengan bot ini.')
            return
        }

        const storeIds = stores.map(s => s.id)

        const { data: products, error } = await supabase.from('products').select('*').in('store_id', storeIds).eq('status', 'active').gt('stock', 0).limit(6)

        if (error || !products?.length) {
            ctx.reply(' Maaf, tidak ada produk yang tersedia untuk dipesan.')
            return
        }

        const keyboard = products.map(product => {
            const categoryEmoji = manager.getCategoryEmoji(product.category || 'general')
            return [
                {
                    text: ` ${categoryEmoji} ${product.name} - Rp ${product.price.toLocaleString('id-ID')}`,
                    callback_data: `order_${product.id}`
                }
            ]
        })

        ctx.reply(' *PILIH PRODUK YANG INGIN DIPESAN:*', {
            parse_mode: 'Markdown',
            reply_markup: {
                inline_keyboard: keyboard
            }
        })
    } catch (error) {
        logger.error('Error in handleStartOrder:', error)
        ctx.reply(' Gagal memuat pilihan produk.')
    }
}
