import { logger } from '../../../logger'
import { Context } from 'telegraf'
import { TelegramBotManager, supabaseServiceRole } from '../..'
import type { DbProduct, InlineKeyboard, InlineKeyboardRow } from '../../types'
import { formatJakartaTime, postInternalApi, requireAdminAccess } from './shared'

async function handleAdminProducts(ctx: Context, manager: TelegramBotManager) {
    try {
        const telegramId = await requireAdminAccess(ctx, manager)
        if (!telegramId) {
            return
        }

        const productsData = await postInternalApi<{ success: boolean; data?: DbProduct[]; total?: number }>(manager, '/api/products', 10)

        if (!productsData.success || !productsData.data?.length) {
            ctx.reply(' Tidak ada produk ditemukan.')
            return
        }

        let message = ' *STOCK MANAGEMENT*\n\n'
        message += `Total: ${productsData.total || 0} produk\n\n`

        productsData.data.slice(0, 5).forEach((product: DbProduct, index: number) => {
            const stockText = product.product_type === 'digital'
                ? `${product.available_accounts || 0} akun`
                : (product.stock ? `${product.stock} unit` : 'Unlimited')

            message += `${index + 1}. ${product.name}\n`
            message += ` Rp ${Number(product.price).toLocaleString()}\n`
            message += ` Stok: ${stockText}\n`
            message += ` ${product.status} | ${product.product_type}\n\n`
        })

        const keyboard = [
            [' Atur Stok Produk', 'Refresh Products'],
            [' Kembali ke Menu Utama']
        ]

        ctx.reply(message, {
            parse_mode: 'Markdown',
            reply_markup: {
                keyboard,
                resize_keyboard: true,
                one_time_keyboard: false
            }
        })
    } catch (error) {
        logger.error('Error in handleAdminProducts:', error)
        ctx.reply(' Gagal memuat data produk.')
    }
}

async function handleAdminProductsEdit(ctx: Context, manager: TelegramBotManager, page: number = 1) {
    try {
        const telegramId = await requireAdminAccess(ctx, manager, 'edit', 'Akses ditolak. Hanya admin yang dapat menggunakan fitur ini.')
        if (!telegramId) {
            return
        }

        const { data: botData } = await supabaseServiceRole
            .from('bots')
            .select('id')
            .eq('telegram_token', manager.config.token)
            .single()

        if (!botData) {
            await ctx.editMessageText('ADMIN - STOCK MANAGEMENT\n\nBot tidak ditemukan dalam database.')
            return
        }

        const { data: stores } = await supabaseServiceRole
            .from('stores')
            .select('id')
            .eq('bot_id', botData.id)
            .eq('status', 'active')

        if (!stores?.length) {
            await ctx.editMessageText('ADMIN - STOCK MANAGEMENT\n\nTidak ada toko aktif ditemukan.')
            return
        }

        const storeIds = stores.map(s => s.id)
        const limit = 5
        const offset = (page - 1) * limit
        const { count: totalProducts } = await supabaseServiceRole
            .from('products')
            .select('id', { count: 'exact', head: true })
            .in('store_id', storeIds)

        if (!totalProducts || totalProducts === 0) {
            await ctx.editMessageText(
                'ADMIN - STOCK MANAGEMENT\n\n' +
                ' DAFTAR PRODUK \n\n' +
                'Tidak ada produk ditemukan.',
                {
                    reply_markup: {
                        inline_keyboard: [
                            [{ text: 'Refresh', callback_data: 'adm_prod_list' }],
                            [{ text: 'Kembali', callback_data: 'admin_back_main' }]
                        ]
                    }
                }
            )
            return
        }

        const { data: products } = await supabaseServiceRole
            .from('products')
            .select('id, name, price, status, product_type, stock')
            .in('store_id', storeIds)
            .order('created_at', { ascending: false })
            .range(offset, offset + limit - 1)

        if (!products?.length) {
            await ctx.editMessageText('ADMIN - STOCK MANAGEMENT\n\nGagal memuat produk.')
            return
        }

        const productIds = products.map(p => p.id)
        const { data: stockCounts } = await supabaseServiceRole
            .from('product_accounts')
            .select('product_id')
            .in('product_id', productIds)
            .eq('status', 'available')

        const stockByProduct: { [key: string]: number } = {}
        stockCounts?.forEach(acc => {
            stockByProduct[acc.product_id] = (stockByProduct[acc.product_id] || 0) + 1
        })

        const totalPages = Math.ceil(totalProducts / limit)
        const timeString = formatJakartaTime()
        let message = 'ADMIN - STOCK MANAGEMENT\n\n'
        message += ' DAFTAR PRODUK \n\n'
        message += `(page ${page}/${totalPages}):\n\n`

        products.forEach((product, index) => {
            const stockCount = product.product_type === 'digital'
                ? (stockByProduct[product.id] || 0)
                : (product.stock || 0)

            const statusIndicator = product.status === 'active' ? '' : ' [nonaktif]'
            message += `[${offset + index + 1}] ${product.name} - ${stockCount} Stok${statusIndicator}\n`
        })

        message += `\nRefresh at ${timeString} WIB`
        const keyboard: InlineKeyboard = []
        const numberRow: InlineKeyboardRow = []
        products.forEach((product, index) => {
            numberRow.push({
                text: String(offset + index + 1),
                callback_data: `adm_prod_${product.id}`
            })
        })
        keyboard.push(numberRow)

        const paginationRow: InlineKeyboardRow = []
        if (page > 1) {
            paginationRow.push({ text: 'Prev', callback_data: `adm_prod_page_${page - 1}` })
        }
        if (page < totalPages) {
            paginationRow.push({ text: 'Next', callback_data: `adm_prod_page_${page + 1}` })
        }
        keyboard.push(paginationRow)
        keyboard.push([{ text: '+ Tambah Produk', callback_data: 'adm_prod_add' }])
        keyboard.push([
            { text: 'Refresh', callback_data: 'adm_prod_list' },
            { text: 'Kembali', callback_data: 'admin_back_main' }
        ])

        await ctx.editMessageText(message, {
            reply_markup: {
                inline_keyboard: keyboard
            }
        })
    } catch (error) {
        logger.error('Error in handleAdminProductsEdit:', error)
        try {
            await ctx.editMessageText('Gagal memuat data produk.')
        } catch (_e) {
            ctx.reply('Gagal memuat data produk.')
        }
    }
}

async function handleAdminProductDetail(ctx: Context, manager: TelegramBotManager, productId: string, variantPage: number = 1) {
    try {
        const telegramId = await requireAdminAccess(ctx, manager, 'edit', 'Akses ditolak.')
        if (!telegramId) {
            return
        }

        const { data: product } = await supabaseServiceRole
            .from('products')
            .select('*')
            .eq('id', productId)
            .single()

        if (!product) {
            await ctx.editMessageText('Produk tidak ditemukan.')
            return
        }

        const variantsPerPage = 5
        const variantOffset = (variantPage - 1) * variantsPerPage
        const { count: totalVariants } = await supabaseServiceRole
            .from('product_variants')
            .select('id', { count: 'exact', head: true })
            .eq('product_id', productId)
            .eq('is_active', true)

        const { data: variants } = await supabaseServiceRole
            .from('product_variants')
            .select('id, name, price')
            .eq('product_id', productId)
            .eq('is_active', true)
            .order('created_at', { ascending: true })
            .range(variantOffset, variantOffset + variantsPerPage - 1)

        let totalStock = 0
        const variantStocks: { [key: string]: number } = {}

        if (product.product_type === 'digital') {
            const { data: stockData } = await supabaseServiceRole
                .from('product_accounts')
                .select('variant_id')
                .eq('product_id', productId)
                .eq('status', 'available')

            stockData?.forEach(acc => {
                variantStocks[acc.variant_id] = (variantStocks[acc.variant_id] || 0) + 1
                totalStock++
            })
        } else {
            totalStock = product.stock || 0
        }

        const timeString = formatJakartaTime()
        const totalVariantPages = Math.ceil((totalVariants || 0) / variantsPerPage)
        let message = 'ADMIN - DETAIL PRODUK\n\n'
        message += ` ${product.name} \n\n`
        message += `Deskripsi: ${product.description || '-'}\n`
        message += `Status: ${product.status === 'active' ? 'Aktif' : 'Nonaktif'}\n`
        message += `Total Stok: ${totalStock}\n\n`

        if (variants?.length) {
            message += `VARIAN (${totalVariants})${totalVariantPages > 1 ? ` - hal ${variantPage}/${totalVariantPages}` : ''}:\n`
            variants.forEach((v, i) => {
                const stock = variantStocks[v.id] || 0
                const priceStr = new Intl.NumberFormat('id-ID').format(v.price || 0)
                const displayNum = variantOffset + i + 1
                message += `[${displayNum}] ${v.name} - Rp ${priceStr} (${stock} stok)\n`
            })
        } else {
            message += 'Belum ada varian.\n'
        }

        message += `\nRefresh at ${timeString} WIB`
        const keyboard: InlineKeyboard = []

        if (variants?.length) {
            for (let i = 0; i < variants.length; i += 2) {
                const row: InlineKeyboardRow = []
                const displayNum1 = variantOffset + i + 1
                row.push({ text: `${displayNum1}`, callback_data: `adm_var_${variants[i].id}` })
                if (variants[i + 1]) {
                    const displayNum2 = variantOffset + i + 2
                    row.push({ text: `${displayNum2}`, callback_data: `adm_var_${variants[i + 1].id}` })
                }
                keyboard.push(row)
            }
        }

        if (totalVariantPages > 1) {
            const paginationRow: InlineKeyboardRow = []
            if (variantPage > 1) {
                paginationRow.push({ text: ' Prev', callback_data: `adm_prod_${productId}_vp_${variantPage - 1}` })
            }
            paginationRow.push({ text: `${variantPage}/${totalVariantPages}`, callback_data: 'noop' })
            if (variantPage < totalVariantPages) {
                paginationRow.push({ text: 'Next ', callback_data: `adm_prod_${productId}_vp_${variantPage + 1}` })
            }
            keyboard.push(paginationRow)
        }

        keyboard.push([{ text: '+ Tambah Varian', callback_data: `adm_var_add_${productId}` }])
        keyboard.push([
            { text: 'Edit', callback_data: `adm_prod_edit_${productId}` },
            { text: 'Hapus', callback_data: `adm_prod_del_${productId}` }
        ])
        keyboard.push([{ text: product.status === 'active' ? 'Nonaktifkan' : 'Aktifkan', callback_data: `adm_prod_toggle_${productId}` }])
        keyboard.push([{ text: 'Kembali', callback_data: 'adm_prod_list' }])

        await ctx.editMessageText(message, {
            reply_markup: {
                inline_keyboard: keyboard
            }
        })
    } catch (error) {
        logger.error('Error in handleAdminProductDetail:', error)
        await ctx.editMessageText('Gagal memuat detail produk.')
    }
}

export {
    handleAdminProductDetail,
    handleAdminProducts,
    handleAdminProductsEdit
}
