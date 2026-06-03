import { logger } from '@/lib/logger'
import { SupabaseClient } from '@supabase/supabase-js'
import { Context } from 'telegraf'
import type { StandardReplyKeyboard } from './types'

export type { StandardReplyKeyboard } from './types'

const ZERO_BALANCE = 0

function formatBalance(balance: number): string {
    return `Saldo: Rp. ${balance.toLocaleString('id-ID')}`
}

function createKeyboard(balance: number, isAdmin: boolean): string[][] {
    const keyboard = [
        ['List Produk', formatBalance(balance)],
        ['Riwayat Transaksi', 'Cara Order'],
        ['Informasi']
    ]

    if (isAdmin) {
        keyboard.push(['Admin Panel'])
    }

    return keyboard
}

function createReplyKeyboard(keyboard: string[][]): StandardReplyKeyboard {
    return {
        keyboard,
        resize_keyboard: true
    }
}

async function getCustomerState(
    ctx: Context,
    db: SupabaseClient,
    getBotId: () => Promise<string | null>
): Promise<{ saldo: number; isAdmin: boolean }> {
    const telegramId = ctx.from?.id

    if (!telegramId) {
        return { saldo: ZERO_BALANCE, isAdmin: false }
    }

    const botId = await getBotId()

    if (!botId) {
        return { saldo: ZERO_BALANCE, isAdmin: false }
    }

    const { data: customer } = await db
        .from('customers')
        .select('balance, is_admin')
        .eq('telegram_id', telegramId)
        .eq('bot_id', botId)
        .single()

    return {
        saldo: customer?.balance || ZERO_BALANCE,
        isAdmin: customer?.is_admin || false
    }
}

export async function getStandardKeyboard(
    ctx: Context,
    db: SupabaseClient,
    getBotId: () => Promise<string | null>
): Promise<StandardReplyKeyboard> {
    try {
        const { saldo, isAdmin } = await getCustomerState(ctx, db, getBotId)
        return createReplyKeyboard(createKeyboard(saldo, isAdmin))
    } catch (error) {
        logger.error('Error in getStandardKeyboard:', error)
        return createReplyKeyboard([['List Produk', 'Saldo: Rp. 0'], ['Riwayat Transaksi'], [' Cara Order']])
    }
}
