import { logger } from '@/lib/logger'
import { Context, Telegraf } from 'telegraf'
import { HttpsProxyAgent } from 'https-proxy-agent'
import { SocksProxyAgent } from 'socks-proxy-agent'

const PROXIFLY_API_URL = 'https://api.proxifly.dev/proxy'
const DEFAULT_PROXY_REGION = 'SG'
const WEBHOOK_RETRY_COUNT = 5
const RETRY_DELAY_MS = 3000
const API_CLEAR_DELAY_MS = 5000

type TelegramWithAgent = typeof Telegraf.prototype.telegram & { agent?: unknown }

function sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms))
}

function getErrorMessage(error: unknown): string {
    return error instanceof Error ? error.message : 'Unknown error'
}

function getErrorRecord(error: unknown): Record<string, unknown> {
    return typeof error === 'object' && error !== null ? (error as Record<string, unknown>) : {}
}

function setShutdownHooks(bot: Telegraf<Context>): void {
    process.once('SIGINT', () => bot.stop('SIGINT'))
    process.once('SIGTERM', () => bot.stop('SIGTERM'))
}

function logConflict409Details(): void {
    logger.error('')
    logger.error('============================================')
    logger.error(' ERROR 409: Bot Instance Already Running')
    logger.error('============================================')
    logger.error('')
    logger.error(' Possible causes:')
    logger.error(' 1. Another instance of this bot is running')
    logger.error(' 2. Webhook is still active')
    logger.error(' 3. PM2 has duplicate processes')
    logger.error('')
    logger.error(' Solutions:')
    logger.error(' 1. Run: pm2 delete all && pm2 start ecosystem.config.js')
    logger.error(' 2. Wait 30 seconds and try again')
    logger.error(' 3. Check: pm2 list (ensure no duplicates)')
    logger.error('============================================')
    logger.error('')
}

async function removeWebhookWithRetry(bot: Telegraf<Context>): Promise<void> {
    let webhookRemoved = false
    let retries = WEBHOOK_RETRY_COUNT

    logger.dev('[Polling] Removing webhook...')
    while (!webhookRemoved && retries > 0) {
        try {
            await bot.telegram.deleteWebhook({ drop_pending_updates: true })
            webhookRemoved = true
            logger.dev('[Polling] Webhook removed successfully')
        } catch (webhookError) {
            retries--
            logger.warn(`[Polling] Failed to remove webhook (${retries} retries left):`, getErrorMessage(webhookError))

            if (retries > 0) {
                await sleep(RETRY_DELAY_MS)
            } else {
                logger.warn('[Polling] Could not remove webhook after all retries')
            }
        }
    }
}

export async function initProxyAgent(bot: Telegraf<Context>): Promise<void> {
    try {
        const apiKey = process.env.PROXIFLY_API_KEY || ''
        if (!apiKey) {
            logger.dev('[Proxy] No PROXIFLY_API_KEY provided, skipping proxy.')
            return
        }

        const region = (process.env.PROXIFLY_REGION || DEFAULT_PROXY_REGION).toUpperCase()
        const response = await fetch(PROXIFLY_API_URL, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Accept: 'application/json'
            },
            body: JSON.stringify({
                apiKey,
                country: region,
                protocol: ['http', 'socks5', 'socks4'],
                https: true,
                format: 'json',
                quantity: 1
            })
        })

        if (!response.ok) {
            const text = await response.text()
            logger.warn(`[Proxy] Failed to get proxy (Status ${response.status}): ${text.substring(0, 100)}`)
            return
        }

        const data = await response.json()
        const item = Array.isArray(data) ? data[0] : data
        const proxyUrl: string | undefined = item?.proxy

        if (!proxyUrl) return

        const agent = proxyUrl.startsWith('socks') ? new SocksProxyAgent(proxyUrl) : new HttpsProxyAgent(proxyUrl)
        const telegramWithAgent = bot.telegram as TelegramWithAgent
        telegramWithAgent.agent = agent
        logger.dev('[Proxy] Initialized successfully')
    } catch (e) {
        logger.error('Failed to initialize Proxifly proxy agent', (e as Error)?.message || e)
    }
}

export async function setupWebhook(bot: Telegraf<Context>, webhookUrl?: string): Promise<void> {
    if (webhookUrl) {
        await bot.telegram.setWebhook(webhookUrl)
        logger.dev(`Webhook setup: ${webhookUrl}`)
    }
}

export async function startPolling(bot: Telegraf<Context>): Promise<void> {
    try {
        logger.dev('[Polling] Preparing to start polling mode...')

        try {
            await bot.stop('Preparing for restart')
            logger.dev('[Polling] Stopped existing bot instance')
            await sleep(RETRY_DELAY_MS)
        } catch (_stopError) {
            logger.dev(' [Polling] No existing instance to stop')
        }

        await removeWebhookWithRetry(bot)

        logger.dev('[Polling] Waiting for Telegram API to clear...')
        await sleep(API_CLEAR_DELAY_MS)

        logger.dev('[Polling] Starting bot in polling mode...')
        await bot.launch({
            dropPendingUpdates: true,
            allowedUpdates: ['message', 'callback_query', 'inline_query']
        })
        logger.dev('[Polling] Bot started successfully in polling mode')

        setShutdownHooks(bot)
    } catch (error) {
        const errorRecord = getErrorRecord(error)

        logger.error(' [Polling] Failed to start polling:', error)
        logger.error('Error details:', {
            name: error instanceof Error ? error.name : 'Unknown',
            message: error instanceof Error ? error.message : 'Unknown error',
            code: errorRecord.code,
            errno: errorRecord.errno
        })

        if (errorRecord.code === 409) {
            logConflict409Details()
        }

        throw error
    }
}

export async function launchPolling(bot: Telegraf<Context>): Promise<void> {
    try {
        await bot.launch()
        logger.dev('Bot started with polling')

        setShutdownHooks(bot)
    } catch (error) {
        logger.error('Failed to start bot:', error)
    }
}
