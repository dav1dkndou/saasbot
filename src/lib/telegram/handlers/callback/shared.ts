import { Context } from 'telegraf';
import type { TelegramBotManager } from '../..';

// Type definitions
export type PaymentMetadata = {
    sakurupiah_status?: string;
    payment_completed_at?: string;
    gateway?: string;
    sekalipay_status?: string;
    sekalipay_invoice?: string;
    payment_status?: string;
    sakurupiah_trx_id?: string;
    sakurupiah_merchant_ref?: string;
    sekalipay_ref_id?: string;
};

export type OrderFallbackRow = {
    id: string;
    metadata?: PaymentMetadata | null;
};

export type TopupFallbackRow = {
    amount?: number;
    metadata?: PaymentMetadata | null;
};

export type CallbackCtx = Context & {
    answerCbQuery: (text?: string) => Promise<boolean>;
};

export function answerCbQuery(ctx: Context, text?: string) {
    return (ctx as CallbackCtx).answerCbQuery(text);
}

export function formatJakartaTime() {
    return new Date().toLocaleTimeString('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        timeZone: 'Asia/Jakarta'
    });
}

export function isTopupTransaction(
    invoice: string,
    manager: TelegramBotManager,
    telegramUserId: number
): boolean {
    return (
        invoice.startsWith('TOPUP-') ||
        manager.pendingPayments.get(telegramUserId)?.transaction_type === 'balance_topup'
    );
}

export function getMonitorUrl(
    baseUrl: string,
    invoice: string,
    isTopup: boolean
): string {
    const cleanUrl = baseUrl.replace(/\/$/, '');
    if (isTopup) {
        return `${cleanUrl}/api/cron/topup-payment-monitor?invoice=${invoice}`;
    }
    return `${cleanUrl}/api/cron/enhanced-payment-monitor?invoice=${invoice}`;
}

export function getPaymentFallbackUrl(baseUrl: string): string {
    return `${baseUrl.replace(/\/$/, '')}/api/cron/check-pending-payments`;
}

// Polling state management (moved from static fields)
export class PollingState {
    static pollingInFlight = new Set<string>();
    static pollingBackoff = new Map<string, { ms: number; until: number }>();

    static hasInFlight(invoice: string): boolean {
        return this.pollingInFlight.has(invoice);
    }

    static addInFlight(invoice: string) {
        this.pollingInFlight.add(invoice);
    }

    static removeInFlight(invoice: string) {
        this.pollingInFlight.delete(invoice);
    }

    static getBackoff(invoice: string) {
        return this.pollingBackoff.get(invoice);
    }

    static setBackoff(invoice: string, ms: number, until: number) {
        this.pollingBackoff.set(invoice, { ms, until });
    }

    static removeBackoff(invoice: string) {
        this.pollingBackoff.delete(invoice);
    }
}

export type PendingBulkUploadState = {
    type: 'variant_accounts';
    variant: {
        id: string;
        name: string;
        price: number;
        stock_quantity: number;
    };
    product: {
        id: string;
        name: string;
    };
    timestamp: number;
};

export function hasPendingBulkUpload(manager: TelegramBotManager, telegramUserId: number): boolean {
    return (manager.pendingBulkUploads?.has(telegramUserId) ?? false);
}

export function getPendingBulkUpload(manager: TelegramBotManager, telegramUserId: number): PendingBulkUploadState | undefined {
    return manager.pendingBulkUploads?.get(telegramUserId) as PendingBulkUploadState | undefined;
}

export function setPendingBulkUploadState(manager: TelegramBotManager, telegramUserId: number, payload: PendingBulkUploadState) {
    manager.pendingBulkUploads = manager.pendingBulkUploads || new Map();
    (manager.pendingBulkUploads as Map<number, PendingBulkUploadState>).set(telegramUserId, payload);
}

export function clearPendingBulkUpload(manager: TelegramBotManager, telegramUserId: number) {
    manager.pendingBulkUploads?.delete(telegramUserId);
}
