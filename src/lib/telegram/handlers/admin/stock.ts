import { logger } from '../../../logger'
import { Context } from 'telegraf'
import { TelegramBotManager, supabaseServiceRole } from '../..'
import type { InlineKeyboard, InlineKeyboardRow } from '../../types'
import {
    getAccountCredentials,
    getProductIdFromVariant,
    getProductNameFromVariant,
    getVariantRefFromAccount,
    parseStockInputRow,
    requireAdminAccess,
    type StockInputRow
} from './shared'

function maskString(str: string): string {
    if (!str || str.length < 4) return '***'
    const visible = Math.min(3, Math.floor(str.length / 3))
    return str.substring(0, visible) + '***' + str.substring(str.length - visible)
}

async function handleAdminVariantStock(ctx: Context, manager: TelegramBotManager, variantId: string) {
    try {
        const telegramId = await requireAdminAccess(ctx, manager, 'edit', 'Akses ditolak.')
        if (!telegramId) {
            return
        }

        const { data: variant } = await supabaseServiceRole
            .from('product_variants')
            .select('*, products(id, name, product_type)')
            .eq('id', variantId)
            .single()

        if (!variant) {
            await ctx.editMessageText('Varian tidak ditemukan.')
            return
        }

        const { count: stockCount } = await supabaseServiceRole
            .from('product_accounts')
            .select('id', { count: 'exact', head: true })
            .eq('variant_id', variantId)
            .eq('status', 'available')

        let message = 'ADMIN - KELOLA STOK\n\n'
        message += ` ${getProductNameFromVariant(variant)} - ${variant.name} \n\n`
        message += `Harga: Rp ${Number(variant.price).toLocaleString('id-ID')}\n`
        message += `Stok Tersedia: ${stockCount || 0} akun\n`

        const keyboard: InlineKeyboard = [
            [
                { text: 'Lihat Stok', callback_data: `adm_stk_view_${variantId}` },
                { text: 'Tambah Stok', callback_data: `adm_stk_add_${variantId}` }
            ],
            [
                { text: 'Ambil Stok', callback_data: `adm_stk_take_${variantId}` },
                { text: 'Upload File', callback_data: `adm_stk_file_${variantId}` }
            ],
            [
                { text: 'Edit Varian', callback_data: `adm_var_edit_${variantId}` },
                { text: 'Hapus Varian', callback_data: `adm_var_del_${variantId}` }
            ],
            [{ text: 'Kembali', callback_data: `adm_prod_${getProductIdFromVariant(variant)}` }]
        ]

        await ctx.editMessageText(message, {
            reply_markup: {
                inline_keyboard: keyboard
            }
        })
    } catch (error) {
        logger.error('Error in handleAdminVariantStock:', error)
        await ctx.editMessageText('Gagal memuat detail varian.')
    }
}

async function handleAdminViewStock(ctx: Context, manager: TelegramBotManager, variantId: string, page: number = 1) {
    try {
        const telegramId = await requireAdminAccess(ctx, manager, 'edit', 'Akses ditolak.')
        if (!telegramId) {
            return
        }

        const { data: variant } = await supabaseServiceRole
            .from('product_variants')
            .select('name, product_id, products(name)')
            .eq('id', variantId)
            .single()

        if (!variant) {
            await ctx.editMessageText('Varian tidak ditemukan.')
            return
        }

        const limit = 5
        const offset = (page - 1) * limit
        const { count: totalStock } = await supabaseServiceRole
            .from('product_accounts')
            .select('id', { count: 'exact', head: true })
            .eq('variant_id', variantId)
            .eq('status', 'available')

        const { data: accounts } = await supabaseServiceRole
            .from('product_accounts')
            .select('id, account_data, expired_date')
            .eq('variant_id', variantId)
            .eq('status', 'available')
            .order('created_at', { ascending: false })
            .range(offset, offset + limit - 1)

        const totalPages = Math.ceil((totalStock || 0) / limit) || 1
        let message = 'ADMIN - LIHAT STOK\n\n'
        message += ` ${getProductNameFromVariant(variant)} - ${variant.name} \n\n`
        message += `(page ${page}/${totalPages}) - ${totalStock || 0} akun:\n\n`

        if (!accounts?.length) {
            message += 'Tidak ada stok tersedia.\n'
        } else {
            accounts.forEach((acc, index) => {
                const { email, password } = getAccountCredentials(acc.account_data)
                const maskedEmail = maskString(email)
                const maskedPassword = maskString(password)
                message += `[${offset + index + 1}] ${maskedEmail} | ${maskedPassword}\n`
            })
        }

        const keyboard: InlineKeyboard = []
        if (accounts?.length) {
            const takeRow: InlineKeyboardRow = accounts.map((acc, index) => ({
                text: `Ambil #${offset + index + 1}`,
                callback_data: `adm_stk_take_id_${acc.id}`
            }))
            for (let i = 0; i < takeRow.length; i += 3) {
                keyboard.push(takeRow.slice(i, i + 3))
            }
        }

        if (totalPages > 1) {
            const paginationRow: InlineKeyboardRow = []
            if (page > 1) {
                paginationRow.push({ text: 'Prev', callback_data: `adm_stk_view_page_${page - 1}_${variantId}` })
            }
            paginationRow.push({ text: `${page}/${totalPages}`, callback_data: 'noop' })
            if (page < totalPages) {
                paginationRow.push({ text: 'Next', callback_data: `adm_stk_view_page_${page + 1}_${variantId}` })
            }
            keyboard.push(paginationRow)
        }

        keyboard.push([{ text: 'Kembali', callback_data: `adm_var_${variantId}` }])

        await ctx.editMessageText(message, {
            reply_markup: {
                inline_keyboard: keyboard
            }
        })
    } catch (error) {
        logger.error('Error in handleAdminViewStock:', error)
        await ctx.editMessageText('Gagal memuat daftar stok.')
    }
}

async function handleAdminAddStock(ctx: Context, manager: TelegramBotManager, variantId: string) {
    try {
        const telegramId = await requireAdminAccess(ctx, manager, 'edit', 'Akses ditolak.')
        if (!telegramId) {
            return
        }

        const { data: variant } = await supabaseServiceRole
            .from('product_variants')
            .select('name, product_id, products(name)')
            .eq('id', variantId)
            .single()

        if (!variant) {
            await ctx.editMessageText('Varian tidak ditemukan.')
            return
        }

        manager.pendingStockUpdates.set(telegramId, variantId)
        let message = 'ADMIN - TAMBAH STOK\n\n'
        message += ` ${getProductNameFromVariant(variant)} - ${variant.name} \n\n`
        message += 'Kirim data stok (1 baris = 1 stok):\n\n'
        message += 'Format:\n'
        message += 'data_akun\n'
        message += 'data_akun::2026-01-30\n\n'
        message += 'Contoh:\n'
        message += 'emailpassword123\n'
        message += 'voucher-ABC-123::2026-02-15\n'
        message += 'user@email.com|pass123\n\n'
        message += 'Gunakan :: untuk set expired date\n'
        message += 'Atau kirim file .txt / .csv'

        const keyboard: InlineKeyboard = [
            [{ text: 'Batal', callback_data: `adm_var_${variantId}` }]
        ]

        await ctx.editMessageText(message, {
            reply_markup: {
                inline_keyboard: keyboard
            }
        })
    } catch (error) {
        logger.error('Error in handleAdminAddStock:', error)
        await ctx.editMessageText('Gagal memuat form tambah stok.')
    }
}

async function handleAdminTakeStock(ctx: Context, manager: TelegramBotManager, variantId: string) {
    try {
        const telegramId = await requireAdminAccess(ctx, manager, 'edit', 'Akses ditolak.')
        if (!telegramId) {
            return
        }

        const { data: variant } = await supabaseServiceRole
            .from('product_variants')
            .select('name, product_id, products(name)')
            .eq('id', variantId)
            .single()

        if (!variant) {
            await ctx.editMessageText('Varian tidak ditemukan.')
            return
        }

        const { data: account } = await supabaseServiceRole
            .from('product_accounts')
            .select('id, account_data')
            .eq('variant_id', variantId)
            .eq('status', 'available')
            .order('created_at', { ascending: true })
            .limit(1)
            .single()

        if (!account) {
            await ctx.editMessageText(
                'ADMIN - AMBIL STOK\n\n' +
                ` ${getProductNameFromVariant(variant)} - ${variant.name} \n\n` +
                'Tidak ada stok tersedia untuk diambil.',
                {
                    reply_markup: {
                        inline_keyboard: [[{ text: 'Kembali', callback_data: `adm_var_${variantId}` }]]
                    }
                }
            )
            return
        }

        const { email, password } = getAccountCredentials(account.account_data)
        let message = 'ADMIN - AMBIL STOK\n\n'
        message += ` ${getProductNameFromVariant(variant)} - ${variant.name} \n\n`
        message += 'Akun yang akan diambil:\n\n'
        message += `Email: ${email}\n`
        message += `Password: ${password}\n\n`
        message += 'Konfirmasi pengambilan?'

        const keyboard: InlineKeyboard = [
            [
                { text: 'Ya, Ambil', callback_data: `adm_stk_take_confirm_${account.id}` },
                { text: 'Batal', callback_data: `adm_var_${variantId}` }
            ]
        ]

        await ctx.editMessageText(message, {
            reply_markup: {
                inline_keyboard: keyboard
            }
        })
    } catch (error) {
        logger.error('Error in handleAdminTakeStock:', error)
        await ctx.editMessageText('Gagal memuat daftar stok untuk diambil.')
    }
}

async function handleAdminTakeStockConfirm(ctx: Context, manager: TelegramBotManager, accountId: string) {
    try {
        const telegramId = await requireAdminAccess(ctx, manager, 'edit', 'Akses ditolak.')
        if (!telegramId) {
            return
        }

        const { data: account } = await supabaseServiceRole
            .from('product_accounts')
            .select('*, product_variants(id, name, products(name))')
            .eq('id', accountId)
            .single()

        if (!account) {
            await ctx.editMessageText('Akun tidak ditemukan atau sudah diambil.')
            return
        }

        const variantRef = getVariantRefFromAccount(account)
        const variantId = variantRef?.id
        const variantName = variantRef?.name
        const productName = variantRef?.products?.name

        if (!variantId || !variantName) {
            await ctx.editMessageText('Varian tidak ditemukan.')
            return
        }

        const { error } = await supabaseServiceRole
            .from('product_accounts')
            .update({
                status: 'sold',
                sold_at: new Date().toISOString(),
                notes: `Diambil manual oleh admin (Telegram ID: ${telegramId})`
            })
            .eq('id', accountId)

        if (error) {
            await ctx.editMessageText('Gagal mengambil stok: ' + error.message)
            return
        }

        const { count: remainingStock } = await supabaseServiceRole
            .from('product_accounts')
            .select('id', { count: 'exact', head: true })
            .eq('variant_id', variantId)
            .eq('status', 'available')

        const { email, password } = getAccountCredentials(account.account_data)
        let message = 'ADMIN - STOK DIAMBIL\n\n'
        message += ` ${productName} - ${variantName} \n\n`
        message += 'Akun berhasil diambil:\n\n'
        message += `Email: ${email}\n`
        message += `Password: ${password}\n\n`
        message += `Sisa stok: ${remainingStock || 0} akun`

        const keyboard: InlineKeyboard = [
            [{ text: 'Ambil Lagi', callback_data: `adm_stk_take_${variantId}` }],
            [{ text: 'Kembali ke Varian', callback_data: `adm_var_${variantId}` }]
        ]

        await ctx.editMessageText(message, {
            reply_markup: {
                inline_keyboard: keyboard
            }
        })
    } catch (error) {
        logger.error('Error in handleAdminTakeStockConfirm:', error)
        await ctx.editMessageText('Gagal mengambil stok.')
    }
}

async function handleAdminTakeStockById(ctx: Context, manager: TelegramBotManager, accountId: string) {
    try {
        const telegramId = await requireAdminAccess(ctx, manager, 'edit', 'Akses ditolak.')
        if (!telegramId) {
            return
        }

        const { data: account } = await supabaseServiceRole
            .from('product_accounts')
            .select('*, product_variants(id, name, products(name))')
            .eq('id', accountId)
            .single()

        if (!account) {
            await ctx.editMessageText('Akun tidak ditemukan.')
            return
        }

        const variantRef = getVariantRefFromAccount(account)
        const variantId = variantRef?.id

        if (!variantId) {
            await ctx.editMessageText('Varian tidak ditemukan.')
            return
        }

        const { email, password } = getAccountCredentials(account.account_data)
        let message = 'ADMIN - AMBIL STOK\n\n'
        message += ` ${variantRef?.products?.name || '-'} - ${variantRef?.name || '-'} \n\n`
        message += 'Akun yang akan diambil:\n\n'
        message += `Email: ${email}\n`
        message += `Password: ${password}\n\n`
        message += 'Konfirmasi pengambilan?'

        const keyboard: InlineKeyboard = [
            [
                { text: 'Ya, Ambil', callback_data: `adm_stk_take_confirm_${accountId}` },
                { text: 'Batal', callback_data: `adm_stk_view_${variantId}` }
            ]
        ]

        await ctx.editMessageText(message, {
            reply_markup: {
                inline_keyboard: keyboard
            }
        })
    } catch (error) {
        logger.error('Error in handleAdminTakeStockById:', error)
        await ctx.editMessageText('Gagal memuat detail akun.')
    }
}

async function handleAdminStockInput(ctx: Context, manager: TelegramBotManager, text: string) {
    const telegramId = ctx.from?.id
    if (!telegramId) return false

    const variantId = manager.pendingStockUpdates.get(telegramId)
    if (!variantId) return false

    const isAdmin = await requireAdminAccess(ctx, manager)
    if (!isAdmin) {
        manager.pendingStockUpdates.delete(telegramId)
        return true
    }

    try {
        const { data: variant } = await supabaseServiceRole
            .from('product_variants')
            .select('id, name, product_id, products(name)')
            .eq('id', variantId)
            .single()

        if (!variant) {
            await ctx.reply('Varian tidak ditemukan.')
            manager.pendingStockUpdates.delete(telegramId)
            return true
        }

        const lines = text.trim().split('\n')
        const accounts = lines
            .map(parseStockInputRow)
            .filter((row): row is StockInputRow => row !== null)

        if (accounts.length === 0) {
            await ctx.reply(
                'Tidak ada data yang valid.\n\n' +
                'Kirim 1 baris = 1 stok:\n' +
                'data_akun\n' +
                'data_akun::2026-01-30\n'
            )
            return true
        }

        const processingMsg = await ctx.reply(`Memproses ${accounts.length} stok...`)
        const accountsToInsert = accounts.map(acc => ({
            variant_id: variantId,
            product_id: variant.product_id,
            email: acc.email,
            password: '',
            status: 'available',
            expired_date: acc.expired_date,
            created_at: new Date().toISOString()
        }))

        const { data: insertedAccounts, error: insertError } = await supabaseServiceRole
            .from('product_accounts')
            .insert(accountsToInsert)
            .select('id')

        if (insertError) {
            logger.error('Error inserting accounts:', insertError)
            await ctx.telegram.editMessageText(
                ctx.chat?.id,
                processingMsg.message_id,
                undefined,
                `Gagal menambahkan stok: ${insertError.message}`
            )
            manager.pendingStockUpdates.delete(telegramId)
            return true
        }

        const { count: newStockCount } = await supabaseServiceRole
            .from('product_accounts')
            .select('id', { count: 'exact', head: true })
            .eq('variant_id', variantId)
            .eq('status', 'available')

        manager.pendingStockUpdates.delete(telegramId)
        let successMessage = 'ADMIN - STOK DITAMBAHKAN\n\n'
        successMessage += ` ${getProductNameFromVariant(variant)} - ${variant.name} \n\n`
        successMessage += `Berhasil menambahkan ${insertedAccounts?.length || accounts.length} stok\n`
        successMessage += `\nTotal stok sekarang: ${newStockCount || 0}`

        await ctx.telegram.editMessageText(
            ctx.chat?.id,
            processingMsg.message_id,
            undefined,
            successMessage,
            {
                reply_markup: {
                    inline_keyboard: [
                        [{ text: 'Tambah Lagi', callback_data: `adm_stk_add_${variantId}` }],
                        [{ text: 'Kembali ke Varian', callback_data: `adm_var_${variantId}` }]
                    ]
                }
            }
        )

        return true
    } catch (error) {
        logger.error('Error in handleAdminStockInput:', error)
        await ctx.reply('Gagal memproses input stok.')
        manager.pendingStockUpdates.delete(telegramId)
        return true
    }
}

export {
    handleAdminAddStock,
    handleAdminStockInput,
    handleAdminTakeStock,
    handleAdminTakeStockById,
    handleAdminTakeStockConfirm,
    handleAdminVariantStock,
    handleAdminViewStock
}
