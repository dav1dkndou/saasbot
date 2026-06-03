import { logger } from '@/lib/logger';
import { createServiceRoleSupabase } from '@/lib/supabase'
import { ValidationError, NotFoundError, AuthenticationError } from '@/features/common'
import type { NextRequest } from 'next/server'

const BROADCAST_STATUS_PROCESSING = 'processing'
const BROADCAST_STATUS_COMPLETED = 'completed'
const BROADCAST_STATUS_ALREADY_PROCESSING = 'already_processing'
const JOB_STATUS_QUEUED = 'queued'
const JOB_STATUS_PROCESSING = 'processing'
const JOB_STATUS_COMPLETED = 'completed'
const TELEGRAM_PARSE_MODE_HTML = 'HTML'
const TELEGRAM_PARSE_MODE_MARKDOWN = 'Markdown'
const TELEGRAM_API_BASE = 'https://api.telegram.org'

export interface BroadcastInput {
  message: string
  image_url?: string
  send_separately?: boolean
  bot_token?: string
  bot_id?: string
  broadcast_id?: string
  client_timestamp?: number
  admin_chat_id?: number
  progress_message_id?: number
}

export interface BroadcastResult {
  success: boolean
  message: string
  broadcast_id?: string
  status?: typeof BROADCAST_STATUS_PROCESSING | typeof BROADCAST_STATUS_COMPLETED | typeof BROADCAST_STATUS_ALREADY_PROCESSING
  sent_count: number
  failed_count: number
  total_customers: number
  failed_customers?: Array<{ id: number; name: string; error: string }>
}

export interface BroadcastJob {
  id: string
  status: typeof JOB_STATUS_QUEUED | typeof JOB_STATUS_PROCESSING | typeof JOB_STATUS_COMPLETED | 'failed'
  progress: { sent: number; failed: number; total: number }
  created_at: number
  completed_at?: number
  error?: string
}

interface Customer {
  id: string
  telegram_id: number
  first_name: string | null
  last_name: string | null
  username: string | null
}

function parseTelegramError(error: string): string {
  const errorLower = error.toLowerCase()

  if (errorLower.includes('bot was blocked')) {
    return 'Bot diblokir oleh customer'
  }
  if (errorLower.includes('user is deactivated')) {
    return 'Akun customer sudah tidak aktif'
  }
  if (errorLower.includes('chat not found')) {
    return 'Chat tidak ditemukan'
  }
  if (errorLower.includes('message is too long')) {
    return 'Pesan terlalu panjang'
  }
  if (errorLower.includes('wrong file identifier')) {
    return 'URL gambar tidak valid atau tidak dapat diakses'
  }
  if (errorLower.includes('failed to get http url content')) {
    return 'Gagal mengunduh gambar dari URL'
  }
  if (errorLower.includes('flood control')) {
    return 'Terlalu banyak request, coba lagi nanti'
  }

  return error
}

/**
 * Broadcast Service
 *
 * Sends bulk messages (text + optional images) to all bot customers via Telegram.
 * Features: fire-and-forget background processing, idempotency via broadcast_id,
 * per-bot rate limiting, real-time progress updates via Telegram message edits.
 *
 * @depends Supabase tables: stores, bots, customers
 * @depends Supabase Auth for user authentication
 * @depends Telegram API: sendMessage, sendPhoto, editMessageText
 */
export class BroadcastService {
  private supabase = createServiceRoleSupabase()

  private static lastBroadcastByBot = new Map<string, number>()
  private static BROADCAST_COOLDOWN = parseInt(process.env.BROADCAST_COOLDOWN_MS || '30000')

  private static broadcastJobs = new Map<string, BroadcastJob>()

  private static processedBroadcasts = new Map<string, { status: string; result?: BroadcastResult; expires_at: number }>()
  private static IDEMPOTENCY_TTL = 5 * 60 * 1000

  private static cleanupInitialized = false

  private getMaxMessageLength(imageUrl?: string, sendSeparately?: boolean): number {
    return imageUrl && !sendSeparately ? 1024 : 4096
  }

  private setProcessedBroadcastProcessing(broadcastId: string): void {
    BroadcastService.processedBroadcasts.set(broadcastId, {
      status: BROADCAST_STATUS_PROCESSING,
      expires_at: Date.now() + BroadcastService.IDEMPOTENCY_TTL,
    })
  }

  private setProcessedBroadcastCompleted(broadcastId: string, result: BroadcastResult): void {
    BroadcastService.processedBroadcasts.set(broadcastId, {
      status: BROADCAST_STATUS_COMPLETED,
      result,
      expires_at: Date.now() + BroadcastService.IDEMPOTENCY_TTL,
    })
  }

  private static initCleanup() {
    if (BroadcastService.cleanupInitialized) return
    BroadcastService.cleanupInitialized = true
    setInterval(() => {
      const now = Date.now()
      for (const [id, job] of BroadcastService.broadcastJobs) {
        if (now - job.created_at > 30 * 60 * 1000) {
          BroadcastService.broadcastJobs.delete(id)
        }
      }
      for (const [id, record] of BroadcastService.processedBroadcasts) {
        if (now > record.expires_at) {
          BroadcastService.processedBroadcasts.delete(id)
        }
      }
    }, 60000)
  }

  static getJobStatus(broadcastId: string): BroadcastJob | undefined {
    return BroadcastService.broadcastJobs.get(broadcastId)
  }

  async sendBroadcast(
    input: BroadcastInput,
    request: NextRequest
  ): Promise<BroadcastResult> {
    BroadcastService.initCleanup()

    const { message, image_url, send_separately = false, bot_token, bot_id, broadcast_id, admin_chat_id, progress_message_id } = input

    if (!message) {
      throw new ValidationError('Pesan tidak boleh kosong')
    }

    const maxLength = this.getMaxMessageLength(image_url, send_separately)
    if (message.length > maxLength) {
      throw new ValidationError(
        `Pesan terlalu panjang. Maksimal ${maxLength} karakter. Panjang saat ini: ${message.length}`
      )
    }

    if (broadcast_id) {
      const existing = BroadcastService.processedBroadcasts.get(broadcast_id)
      if (existing) {
        logger.dev(`[Broadcast] Duplicate broadcast_id detected: ${broadcast_id}, status: ${existing.status}`)
        if (existing.status === BROADCAST_STATUS_PROCESSING) {
          return {
            success: true,
            message: 'Broadcast already in progress',
            broadcast_id,
            status: BROADCAST_STATUS_ALREADY_PROCESSING,
            sent_count: 0,
            failed_count: 0,
            total_customers: 0,
          }
        }
        if (existing.result) {
          return { ...existing.result, broadcast_id, status: BROADCAST_STATUS_ALREADY_PROCESSING }
        }
      }

      this.setProcessedBroadcastProcessing(broadcast_id)
    }

    const { userId, authenticatedBotId } = await this.authenticate(request, bot_token)

    const targetBotId = bot_id || authenticatedBotId

    if (targetBotId) {
      const rateKey = `${userId}_${targetBotId}`
      const lastBroadcastTime = BroadcastService.lastBroadcastByBot.get(rateKey) || 0
      const now = Date.now()
      const timeSinceLastBroadcast = now - lastBroadcastTime

      if (timeSinceLastBroadcast < BroadcastService.BROADCAST_COOLDOWN) {
        const remainingSeconds = Math.ceil((BroadcastService.BROADCAST_COOLDOWN - timeSinceLastBroadcast) / 1000)
        logger.dev(`[Broadcast] Rate limited: user ${userId} bot ${targetBotId}, ${remainingSeconds}s remaining`)
        if (broadcast_id) BroadcastService.processedBroadcasts.delete(broadcast_id)
        throw new ValidationError(`Mohon tunggu ${remainingSeconds} detik sebelum broadcast lagi`)
      }

      BroadcastService.lastBroadcastByBot.set(rateKey, now)
      logger.dev(`[Broadcast] Starting broadcast for user ${userId} bot ${targetBotId} (broadcast_id: ${broadcast_id || 'none'})`)
    }

    const { botToken: telegramToken, customers } = await this.getBotAndCustomers(
      userId,
      targetBotId
    )

    if (customers.length === 0) {
      const emptyResult: BroadcastResult = {
        success: true,
        message: 'No customers found to broadcast to',
        broadcast_id,
        status: 'completed',
        sent_count: 0,
        failed_count: 0,
        total_customers: 0,
      }
      if (broadcast_id) {
        this.setProcessedBroadcastCompleted(broadcast_id, emptyResult)
      }
      return emptyResult
    }

    const jobId = broadcast_id || crypto.randomUUID()
    const job: BroadcastJob = {
      id: jobId,
      status: JOB_STATUS_QUEUED,
      progress: { sent: 0, failed: 0, total: customers.length },
      created_at: Date.now(),
    }
    BroadcastService.broadcastJobs.set(jobId, job)

    this.processInBackground(job, customers, telegramToken, message, image_url, send_separately, broadcast_id, admin_chat_id, progress_message_id)
      .catch(err => console.error(`[Broadcast] Background processing error for ${jobId}:`, err))

    return {
      success: true,
      message: 'Broadcast started',
      broadcast_id: jobId,
      status: BROADCAST_STATUS_PROCESSING,
      sent_count: 0,
      failed_count: 0,
      total_customers: customers.length,
    }
  }

  private async processInBackground(
    job: BroadcastJob,
    customers: Customer[],
    botToken: string,
    message: string,
    imageUrl?: string,
    sendSeparately?: boolean,
    broadcastId?: string,
    adminChatId?: number,
    progressMessageId?: number
  ): Promise<void> {
    job.status = JOB_STATUS_PROCESSING

    const updateInterval = Math.max(5, Math.floor(customers.length / 10))
    let lastUpdateAt = 0

    for (const customer of customers) {
      try {
        await this.sendToCustomer(customer, botToken, message, imageUrl, sendSeparately)
        job.progress.sent++

        await new Promise((resolve) => setTimeout(resolve, 100))
      } catch (error) {
        job.progress.failed++
        const rawError = error instanceof Error ? error.message : 'Unknown error'
        console.error(`[Broadcast] Failed to send to ${customer.telegram_id}: ${parseTelegramError(rawError)}`)
      }

      const processed = job.progress.sent + job.progress.failed
      if (adminChatId && progressMessageId && (processed - lastUpdateAt >= updateInterval || processed === customers.length)) {
        lastUpdateAt = processed
        const percent = Math.round((processed / customers.length) * 100)
        const progressBar = this.generateProgressBar(percent)

        const progressText = ` *BROADCAST SEDANG BERJALAN*\n\n` +
          `${progressBar} ${percent}%\n\n` +
          ` Terkirim: ${job.progress.sent}\n` +
          ` Gagal: ${job.progress.failed}\n` +
          ` Total: ${customers.length}\n\n` +
          ` Mohon tunggu...`

        await this.editTelegramMessage(botToken, adminChatId, progressMessageId, progressText).catch(() => { })
      }
    }

    job.status = JOB_STATUS_COMPLETED
    job.completed_at = Date.now()
    logger.dev(`[Broadcast] Completed job ${job.id}: sent=${job.progress.sent}, failed=${job.progress.failed}, total=${job.progress.total}`)

    if (adminChatId && progressMessageId) {
      const finalText = ` *BROADCAST SELESAI*\n\n` +
        ` Terkirim: ${job.progress.sent} customer\n` +
        ` Gagal: ${job.progress.failed} customer\n` +
        ` Total: ${job.progress.total} customer`

      await this.editTelegramMessage(botToken, adminChatId, progressMessageId, finalText).catch(() => { })
    }

    if (broadcastId) {
      this.setProcessedBroadcastCompleted(broadcastId, {
        success: true,
        message: 'Broadcast completed',
        broadcast_id: broadcastId,
        status: BROADCAST_STATUS_COMPLETED,
        sent_count: job.progress.sent,
        failed_count: job.progress.failed,
        total_customers: job.progress.total,
      })
    }
  }

  private async authenticate(
    request: NextRequest,
    botToken?: string
  ): Promise<{ userId: string; authenticatedBotId: string | null }> {
    const authHeader = request.headers.get('authorization')

    logger.dev('[Broadcast] Authenticate called:', {
      hasAuthHeader: !!authHeader,
      hasBotToken: !!botToken,
      botTokenPreview: botToken ? `${botToken.substring(0, 10)}...` : 'none'
    })

    if (authHeader) {
      const {
        data: { user },
        error: authError,
      } = await this.supabase.auth.getUser(authHeader.replace('Bearer ', ''))

      if (authError || !user) {
        throw new AuthenticationError('Unauthorized')
      }

      return { userId: user.id, authenticatedBotId: null }
    }

    if (botToken) {
      const { data: bot, error: botError } = await this.supabase
        .from('bots')
        .select('id, user_id, name')
        .eq('telegram_token', botToken)
        .single()

      logger.dev('[Broadcast] Bot lookup result:', {
        found: !!bot,
        error: botError?.message || null,
        botId: bot?.id || null
      })

      if (botError || !bot) {
        throw new NotFoundError('Bot tidak ditemukan atau tidak valid')
      }

      return { userId: bot.user_id, authenticatedBotId: bot.id }
    }

    console.error('[Broadcast] No auth method provided - throwing AuthenticationError')
    throw new AuthenticationError('Missing authorization header atau bot_token')
  }

  private async getBotAndCustomers(
    userId: string,
    targetBotId: string | null
  ): Promise<{ botToken: string; customers: Customer[] }> {
    let queryBuilder = this.supabase
      .from('stores')
      .select(
        `
        id,
        bot_id,
        bots!inner (
          id,
          telegram_token,
          name
        )
      `
      )
      .eq('user_id', userId)

    if (targetBotId) {
      queryBuilder = queryBuilder.eq('bot_id', targetBotId)
    }

    const { data: userStores, error: storesError } = await queryBuilder

    if (storesError || !userStores || userStores.length === 0) {
      throw new NotFoundError('No stores found for user')
    }

    const bots = userStores[0].bots as { id: string; telegram_token: string; name: string } | { id: string; telegram_token: string; name: string }[]
    const bot = Array.isArray(bots) ? bots[0] : bots

    if (!bot || !bot.telegram_token) {
      throw new NotFoundError('No active bot found')
    }

    const { data: customers, error: customersError } = await this.supabase
      .from('customers')
      .select('id, telegram_id, first_name, last_name, username')
      .eq('bot_id', bot.id)
      .eq('status', 'active')
      .not('telegram_id', 'is', null)

    if (customersError) {
      throw new Error('Failed to get customers')
    }

    return {
      botToken: bot.telegram_token,
      customers: customers || [],
    }
  }

  private async sendToCustomer(
    customer: Customer,
    botToken: string,
    message: string,
    imageUrl?: string,
    sendSeparately?: boolean
  ): Promise<void> {
    if (imageUrl) {
      if (sendSeparately) {
        await this.sendTelegramMessage(botToken, customer.telegram_id, message)
        await this.sendTelegramPhoto(botToken, customer.telegram_id, imageUrl)
      } else {
        await this.sendTelegramPhoto(botToken, customer.telegram_id, imageUrl, message)
      }
    } else {
      await this.sendTelegramMessage(botToken, customer.telegram_id, message)
    }
  }

  private async sendTelegramMessage(
    botToken: string,
    chatId: number,
    text: string
  ): Promise<void> {
    const response = await fetch(`${TELEGRAM_API_BASE}/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: text,
        parse_mode: TELEGRAM_PARSE_MODE_HTML,
      }),
    })

    if (!response.ok) {
      const result = await response.json()
      throw new Error(result.description || 'Failed to send message')
    }
  }

  private async sendTelegramPhoto(
    botToken: string,
    chatId: number,
    photoUrl: string,
    caption?: string
  ): Promise<void> {
    const body: { chat_id: number; photo: string; caption?: string; parse_mode?: string } = {
      chat_id: chatId,
      photo: photoUrl,
    }

    if (caption) {
      body.caption = caption
      body.parse_mode = TELEGRAM_PARSE_MODE_HTML
    }

    const response = await fetch(`${TELEGRAM_API_BASE}/bot${botToken}/sendPhoto`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })

    if (!response.ok) {
      const result = await response.json()
      throw new Error(result.description || 'Failed to send photo')
    }
  }

  private generateProgressBar(percent: number): string {
    const filled = Math.round(percent / 10)
    const empty = 10 - filled
    return '▓'.repeat(filled) + '░'.repeat(empty)
  }

  private async editTelegramMessage(
    botToken: string,
    chatId: number,
    messageId: number,
    text: string
  ): Promise<void> {
    const response = await fetch(`${TELEGRAM_API_BASE}/bot${botToken}/editMessageText`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        message_id: messageId,
        text: text,
        parse_mode: TELEGRAM_PARSE_MODE_MARKDOWN,
      }),
    })

    if (!response.ok) {
      const result = await response.json()
      if (!result.description?.includes('message is not modified')) {
        console.error('[Broadcast] Failed to edit message:', result.description)
      }
    }
  }
}

export const broadcastServerService = new BroadcastService()
export const broadcastService = new BroadcastService()
