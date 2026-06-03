import { logger } from '@/lib/logger';
import { Context } from 'telegraf';
import { TelegramBotManager } from '../..';
import { AdminHandler } from '../admin.handler';
import { getInternalApiUrl } from '@/lib/url-utils';
import type { BroadcastRequestBody } from '../../types';

const broadcastInProgress = new Map<number, { broadcast_id: string; started_at: number }>();
const BROADCAST_GUARD_TTL = 5 * 60 * 1000;

export async function handleBroadcastMessage(ctx: Context, message: string, manager: TelegramBotManager, photoFileId?: string) {
    try {
        const telegramId = ctx.from?.id;
        if (!telegramId || !manager.adminUsers.has(telegramId)) {
            ctx.reply(' Akses ditolak.');
            return;
        }

        const existing = broadcastInProgress.get(telegramId);
        if (existing && Date.now() - existing.started_at < BROADCAST_GUARD_TTL) {
            await ctx.reply(' Broadcast sedang berjalan. Mohon tunggu hingga selesai.');
            return;
        }

        const broadcast_id = crypto.randomUUID();
        broadcastInProgress.set(telegramId, { broadcast_id, started_at: Date.now() });

        manager.waitingForBroadcast.delete(telegramId);

        const broadcastType = photoFileId ? 'dengan gambar' : '';
        const initialMessage = ` *BROADCAST DIMULAI*\n\n` +
            `░░░░░░░░░░ 0%\n\n` +
            ` Terkirim: 0\n` +
            ` Gagal: 0\n` +
            ` Total: Menghitung...\n\n` +
            ` Memulai broadcast${broadcastType ? ' ' + broadcastType : ''}...`;

        const progressMsg = await ctx.reply(initialMessage, { parse_mode: 'Markdown' });
        const progressMessageId = progressMsg.message_id;

        try {
            const requestBody: BroadcastRequestBody = {
                message: message,
                bot_token: manager.config.token,
                broadcast_id,
                admin_chat_id: telegramId,
                progress_message_id: progressMessageId,
            };

            if (photoFileId) {
                requestBody.image_url = photoFileId;
                requestBody.send_separately = false;
            }

            logger.dev('[Broadcast] Sending request to API:', {
                url: getInternalApiUrl('/api/broadcast'),
                hasBotToken: !!requestBody.bot_token,
                botTokenPreview: requestBody.bot_token ? `${requestBody.bot_token.substring(0, 10)}...` : 'none',
                messageLength: requestBody.message?.length || 0,
                broadcast_id: requestBody.broadcast_id,
                admin_chat_id: requestBody.admin_chat_id,
                progress_message_id: requestBody.progress_message_id
            });

            const response = await fetch(getInternalApiUrl('/api/broadcast'), {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(requestBody)
            });

            const contentType = response.headers.get('content-type');
            if (!contentType || !contentType.includes('application/json')) {
                logger.error(' [Broadcast] API returned non-JSON response:', {
                    status: response.status,
                    contentType,
                    url: getInternalApiUrl('/api/broadcast')
                });
                await ctx.telegram.editMessageText(
                    telegramId,
                    progressMessageId,
                    undefined,
                    ` *BROADCAST GAGAL*\n\nError: Server error (${response.status})`,
                    { parse_mode: 'Markdown' }
                ).catch(() => { });
                setTimeout(() => AdminHandler.showAdminMenu(ctx, manager), 2000);
                return;
            }

            const result = await response.json();

            logger.dev('[Broadcast] API Response:', {
                status: response.status,
                success: result.success,
                error: result.error,
                broadcast_id: result.broadcast_id,
                sent_count: result.sent_count,
                total_customers: result.total_customers
            });

            if (result.success) {
                if (result.status === 'processing') {
                    const startMessage = ` *BROADCAST SEDANG BERJALAN*\n\n` +
                        `░░░░░░░░░░ 0%\n\n` +
                        ` Terkirim: 0\n` +
                        ` Gagal: 0\n` +
                        ` Total: ${result.total_customers || 0}\n\n` +
                        ` Mohon tunggu...`;

                    await ctx.telegram.editMessageText(
                        telegramId,
                        progressMessageId,
                        undefined,
                        startMessage,
                        { parse_mode: 'Markdown' }
                    ).catch(() => { });
                }
            } else {
                const errorMsg = result.error || 'Unknown error';
                logger.error(' [Broadcast] Failed:', errorMsg);
                await ctx.telegram.editMessageText(
                    telegramId,
                    progressMessageId,
                    undefined,
                    ` *BROADCAST GAGAL*\n\nError: ${errorMsg}`,
                    { parse_mode: 'Markdown' }
                ).catch(() => { });
            }

            setTimeout(() => AdminHandler.showAdminMenu(ctx, manager), 2000);
        } finally {
            broadcastInProgress.delete(telegramId);
        }
    } catch (error) {
        logger.error('Error in handleBroadcastMessage:', error);
        ctx.reply(' Gagal mengirim broadcast.');
        if (ctx.from?.id) broadcastInProgress.delete(ctx.from.id);
    }
}
