import { logger } from '../../../logger'
import { Context } from 'telegraf'
import { TelegramBotManager } from '../..'
import type { DbCustomer } from '../../types'
import { postInternalApi, requireAdminAccess, trySetLoadingState } from './shared'

const CUSTOMERS_ENDPOINT = '/api/customers'
const CUSTOMERS_FETCH_LIMIT = 10
const CUSTOMERS_PREVIEW_LIMIT = 5
const CUSTOMERS_ERROR_MESSAGE = ' Gagal memuat data customer.'
const CUSTOMERS_EMPTY_MESSAGE = ' Tidak ada customer ditemukan.'
const CUSTOMERS_EMPTY_EDIT_MESSAGE = ' *CUSTOMER MANAGEMENT*\n\n Tidak ada customer ditemukan.'

const CUSTOMERS_REPLY_KEYBOARD = [
    ['Refresh Customers', ' Kembali ke Menu Utama']
]

const CUSTOMERS_INLINE_KEYBOARD = {
    inline_keyboard: [[
        { text: 'Refresh', callback_data: 'admin_customers' },
        { text: ' Kembali', callback_data: 'admin_back_main' }
    ]]
}

type CustomersResponse = { success: boolean; data?: DbCustomer[]; total?: number }

function buildCustomersMessage(customersData: CustomersResponse): string {
    let message = ' *CUSTOMER MANAGEMENT*\n\n'
    message += `Total: ${customersData.total || 0} customer\n\n`

    ;(customersData.data || []).slice(0, CUSTOMERS_PREVIEW_LIMIT).forEach((customer, index) => {
        const name = customer.first_name || customer.username || 'Unknown'
        message += `${index + 1}. ${name}\n`
        message += ` Balance: Rp ${Number(customer.balance || 0).toLocaleString()}\n`
        message += ` Total Spent: Rp ${Number(customer.total_spent || 0).toLocaleString()}\n`
        message += ` Orders: ${customer.total_orders || 0}\n\n`
    })

    return message
}

function hasCustomers(customersData: CustomersResponse): boolean {
    return Boolean(customersData.success && customersData.data?.length)
}

async function handleAdminCustomers(ctx: Context, manager: TelegramBotManager) {
    try {
        const telegramId = await requireAdminAccess(ctx, manager)
        if (!telegramId) {
            return
        }

        const customersData = await postInternalApi<CustomersResponse>(manager, CUSTOMERS_ENDPOINT, CUSTOMERS_FETCH_LIMIT)

        if (!hasCustomers(customersData)) {
            ctx.reply(CUSTOMERS_EMPTY_MESSAGE)
            return
        }

        const message = buildCustomersMessage(customersData)

        ctx.reply(message, {
            parse_mode: 'Markdown',
            reply_markup: {
                keyboard: CUSTOMERS_REPLY_KEYBOARD,
                resize_keyboard: true,
                one_time_keyboard: false
            }
        })
    } catch (error) {
        logger.error('Error in handleAdminCustomers:', error)
        ctx.reply(CUSTOMERS_ERROR_MESSAGE)
    }
}

async function handleAdminCustomersEdit(ctx: Context, manager: TelegramBotManager) {
    try {
        const telegramId = await requireAdminAccess(ctx, manager, 'edit')
        if (!telegramId) {
            return
        }

        await trySetLoadingState(ctx, ' Loading data customer...')
        const customersData = await postInternalApi<CustomersResponse>(manager, CUSTOMERS_ENDPOINT, CUSTOMERS_FETCH_LIMIT)

        if (!hasCustomers(customersData)) {
            await ctx.editMessageText(CUSTOMERS_EMPTY_EDIT_MESSAGE, {
                parse_mode: 'Markdown',
                reply_markup: CUSTOMERS_INLINE_KEYBOARD
            })
            return
        }

        const message = buildCustomersMessage(customersData)

        await ctx.editMessageText(message, {
            parse_mode: 'Markdown',
            reply_markup: CUSTOMERS_INLINE_KEYBOARD
        })
    } catch (error) {
        logger.error('Error in handleAdminCustomersEdit:', error)
        try {
            await ctx.editMessageText(CUSTOMERS_ERROR_MESSAGE)
        } catch (_e) {
            ctx.reply(CUSTOMERS_ERROR_MESSAGE)
        }
    }
}

export {
    handleAdminCustomers,
    handleAdminCustomersEdit
}
