import { logger } from '@/lib/logger';
import { TelegramBotManager, supabaseServiceRole } from '../..';
import { getInternalApiUrl } from '@/lib/url-utils';
import type { PlanFeatures } from '../../types';

export async function validateActivationCode(
    code: string,
    telegramId: number,
    telegramUsername: string | null = null,
    manager: TelegramBotManager
): Promise<{
    success: boolean;
    admin_name?: string;
    features?: PlanFeatures;
    error?: string;
}> {
    try {
        const requestBody: Record<string, unknown> = {
            message: '',
            activation_code: code,
            telegram_id: telegramId,
            bot_token: manager.config.token
        };

        if (telegramUsername) {
            requestBody.telegram_username = telegramUsername;
        }

        const apiUrl = getInternalApiUrl('/api/admin-activation/validate');
        logger.dev('[ValidateActivation] Calling API:', apiUrl);
        logger.dev('[ValidateActivation] Request body:', {
            activation_code: code,
            telegram_id: telegramId,
            telegram_username: telegramUsername || 'none',
            bot_token: manager.config.token?.substring(0, 10) + '...'
        });

        const response = await fetch(apiUrl, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(requestBody)
        });

        logger.dev('[ValidateActivation] Response status:', response.status, response.statusText);

        const result = await response.json();
        logger.dev('[ValidateActivation] Response body:', result);

        return result;
    } catch (error) {
        logger.error('[ValidateActivation] Error:', error);
        return {
            success: false,
            error: 'Gagal memvalidasi kode aktivasi'
        };
    }
}

export async function validateAdminCode(code: string, telegramId: number, manager: TelegramBotManager): Promise<boolean> {
    try {
        const botId = await manager.getBotId();
        if (!botId) {
            logger.error(' [Bot] Cannot validate admin code: bot_id not found');
            return false;
        }

        const legacyCodes = ['ADMIN123', 'SUPERADMIN', 'ADMIN2024'];

        if (legacyCodes.includes(code)) {
            await supabaseServiceRole.from('customers').upsert(
                {
                    bot_id: botId,
                    telegram_id: telegramId,
                    first_name: 'Admin User',
                    is_admin: true,
                    admin_since: new Date().toISOString(),
                    status: 'active'
                },
                {
                    onConflict: 'telegram_id,bot_id'
                }
            );

            return true;
        }

        const { data: activationCode, error } = await supabaseServiceRole
            .from('admin_activation_codes')
            .select('*')
            .eq('code', code)
            .eq('bot_id', botId)
            .eq('status', 'pending')
            .single();

        if (error || !activationCode) {
            return false;
        }

        if (new Date(activationCode.expires_at) < new Date()) {
            await supabaseServiceRole.from('admin_activation_codes').update({ status: 'expired' }).eq('id', activationCode.id);

            return false;
        }

        if (activationCode.admin_telegram_id !== telegramId) {
            return false;
        }

        await supabaseServiceRole
            .from('admin_activation_codes')
            .update({
                status: 'used',
                used_at: new Date().toISOString()
            })
            .eq('id', activationCode.id);

        await supabaseServiceRole.from('customers').upsert(
            {
                bot_id: botId,
                telegram_id: telegramId,
                first_name: activationCode.admin_name || 'Admin User',
                is_admin: true,
                admin_since: new Date().toISOString(),
                status: 'active'
            },
            {
                onConflict: 'telegram_id,bot_id'
            }
        );

        return true;
    } catch (error) {
        logger.error('Error validating admin code:', error);
        return false;
    }
}
