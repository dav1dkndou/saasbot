import { logger } from '@/lib/logger';
import { createServiceRoleSupabase } from '@/lib/supabase';
import { NotFoundError, ValidationError } from '@/features/common';
import { ActivityLogger, ActivityTypes, ResourceTypes } from '@/lib/activity-logger';
import { sendWithdrawalTelegramNotification, sendWithdrawalRequestEmail } from '@/lib/withdrawal-notifications';
import { canWithdraw } from '@/lib/plan-enforcement';
import { NextRequest } from 'next/server';

const ORDERS_PAGE_LIMIT = 1000;
const MIN_WITHDRAWAL_AMOUNT = 50000;
const MAX_WITHDRAWAL_AMOUNT = 10000000;
const WITHDRAWAL_ADMIN_FEE = 7500;

type WithdrawalStatus = 'pending' | 'approved' | 'completed' | 'rejected';

interface RevenueSummary {
    sellerRevenue: number;
    grossRevenue: number;
}

interface WithdrawalTotals {
    totalWithdrawn: number;
    pendingWithdraw: number;
}

interface PlatformFeeRow {
    seller_revenue?: number | string;
    order_amount?: number | string;
    order_id: string;
}

interface LegacyOrderRow {
    id: string;
    total_amount?: number | string;
}

interface UserProfile {
    id: string;
    full_name: string | null;
    email: string | null;
}

interface UserBankAccount {
    id: string;
    user_id: string;
    is_active: boolean;
    bank_name: string;
    account_number: string;
    account_name: string;
}

interface WithdrawalInsertResult {
    id: string;
}

export interface WithdrawalStats {
    totalRevenue: number;
    availableRevenue: number;
    totalWithdrawn: number;
    pendingWithdraw: number;
}

export interface WithdrawalRequest {
    id: string;
    user_id: string;
    amount: number;
    admin_fee: number;
    net_amount: number;
    bank_name: string;
    account_number: string;
    account_name: string;
    reference_number: string;
    status: string;
    created_at: string;
}

export interface CreateWithdrawalInput {
    amount: number;
    bankAccountId: string;
}

export interface WithdrawalResult {
    success: boolean;
    withdrawalId: string;
    referenceNumber: string;
    netAmount: number;
    message: string;
}

export class WithdrawalsService {
    private readonly supabase = createServiceRoleSupabase();

    async calculateAvailableRevenue(userId: string): Promise<number> {
        const storeIds = await this.getStoreIds(userId);
        if (storeIds.length === 0) {
            return 0;
        }

        const { sellerRevenue } = await this.calculateRevenueSummary(storeIds);
        const { totalWithdrawn, pendingWithdraw } = await this.getWithdrawalTotals(userId);

        return Math.max(sellerRevenue - totalWithdrawn - pendingWithdraw, 0);
    }

    async getWithdrawalStats(userId: string): Promise<WithdrawalStats> {
        const [storeIds, { totalWithdrawn, pendingWithdraw }] = await Promise.all([
            this.getStoreIds(userId),
            this.getWithdrawalTotals(userId)
        ]);

        if (storeIds.length === 0) {
            return {
                totalRevenue: 0,
                availableRevenue: 0,
                totalWithdrawn: 0,
                pendingWithdraw: 0
            };
        }

        const { sellerRevenue, grossRevenue } = await this.calculateRevenueSummary(storeIds);
        const availableRevenue = Math.max(sellerRevenue - totalWithdrawn - pendingWithdraw, 0);

        logger.dev(`[WithdrawalStats] Gross: ${grossRevenue}, SellerRevenue: ${sellerRevenue}, Available: ${availableRevenue}`);

        return {
            totalRevenue: grossRevenue,
            availableRevenue,
            totalWithdrawn,
            pendingWithdraw
        };
    }

    async getWithdrawalHistory(userId: string): Promise<WithdrawalRequest[]> {
        const { data, error } = await this.supabase
            .from('withdrawal_requests')
            .select('*')
            .eq('user_id', userId)
            .order('created_at', { ascending: false });

        if (error) {
            logger.error('[WithdrawalService] Error getting history', { error });
            throw new Error('Failed to get withdrawal history');
        }

        return (data || []) as WithdrawalRequest[];
    }

    async createWithdrawal(userId: string, input: CreateWithdrawalInput, request: NextRequest): Promise<WithdrawalResult> {
        const { amount, bankAccountId } = input;

        await this.ensureWithdrawalAllowed(userId);

        const profile = await this.getUserProfile(userId);
        const bankAccount = await this.getBankAccount(profile.id, bankAccountId);

        this.validateWithdrawalAmount(amount);

        const availableRevenue = await this.calculateAvailableRevenue(userId);
        if (availableRevenue < amount) {
            throw new ValidationError(`Insufficient balance. Available: Rp ${availableRevenue.toLocaleString('id-ID')}`);
        }

        const adminFee = WITHDRAWAL_ADMIN_FEE;
        const netAmount = amount - adminFee;
        const referenceNumber = this.generateReferenceNumber();

        const withdrawal = await this.insertWithdrawalRequest({
            userId,
            amount,
            adminFee,
            netAmount,
            bankName: bankAccount.bank_name,
            accountNumber: bankAccount.account_number,
            accountName: bankAccount.account_name,
            referenceNumber
        });

        await this.logWithdrawalActivity({
            request,
            userId,
            withdrawalId: withdrawal.id,
            amount,
            netAmount,
            bankAccountId,
            bankName: bankAccount.bank_name,
            accountNumber: bankAccount.account_number,
            referenceNumber
        });

        this.sendNotifications({
            userName: profile.full_name || 'User',
            userEmail: profile.email || '',
            amount,
            netAmount,
            adminFee,
            bankName: bankAccount.bank_name,
            accountNumber: bankAccount.account_number,
            accountName: bankAccount.account_name,
            referenceNumber,
            requestedAt: new Date().toLocaleString('id-ID')
        });

        return {
            success: true,
            withdrawalId: withdrawal.id,
            referenceNumber,
            netAmount,
            message: 'Withdrawal request submitted successfully'
        };
    }

    private async ensureWithdrawalAllowed(userId: string): Promise<void> {
        const withdrawalCheck = await canWithdraw(this.supabase, userId);
        if (!withdrawalCheck.allowed) {
            throw new ValidationError(withdrawalCheck.error || 'Withdrawal not allowed for your plan');
        }
    }

    private async getStoreIds(userId: string): Promise<string[]> {
        const { data } = await this.supabase
            .from('stores')
            .select('id')
            .eq('user_id', userId);

        return (data || []).map((store) => store.id);
    }

    private async getWithdrawalTotals(userId: string): Promise<WithdrawalTotals> {
        const { data: withdrawals } = await this.supabase
            .from('withdrawal_requests')
            .select('amount, status')
            .eq('user_id', userId);

        const list = (withdrawals || []) as Array<{ amount?: number | string; status?: WithdrawalStatus | string }>;
        const totalWithdrawn = list
            .filter((item) => item.status === 'completed')
            .reduce((sum, item) => sum + Number(item.amount || 0), 0);

        const pendingWithdraw = list
            .filter((item) => item.status === 'pending' || item.status === 'approved')
            .reduce((sum, item) => sum + Number(item.amount || 0), 0);

        return { totalWithdrawn, pendingWithdraw };
    }

    private async calculateRevenueSummary(storeIds: string[]): Promise<RevenueSummary> {
        const platformFeesData = await this.getPlatformFees(storeIds);
        const feeOrderIds = new Set(platformFeesData.map((row) => row.order_id));

        let sellerRevenue = platformFeesData.reduce((sum, row) => sum + Number(row.seller_revenue || 0), 0);
        let grossRevenue = platformFeesData.reduce((sum, row) => sum + Number(row.order_amount || row.seller_revenue || 0), 0);

        const legacyRevenue = await this.getLegacyOrdersRevenue(storeIds, feeOrderIds);
        sellerRevenue += legacyRevenue;
        grossRevenue += legacyRevenue;

        logger.dev(`[WithdrawalService] Revenue summary gross=${grossRevenue}, seller=${sellerRevenue}, legacy=${legacyRevenue}`);

        return { sellerRevenue, grossRevenue };
    }

    private async getPlatformFees(storeIds: string[]): Promise<PlatformFeeRow[]> {
        const { data, error } = await this.supabase
            .from('platform_fees')
            .select('seller_revenue, order_amount, order_id')
            .in('store_id', storeIds);

        if (error || !data) {
            return [];
        }

        return data as PlatformFeeRow[];
    }

    private async getLegacyOrdersRevenue(storeIds: string[], feeOrderIds: Set<string>): Promise<number> {
        let total = 0;
        let offset = 0;
        let hasMore = true;

        while (hasMore) {
            const { data: orders } = await this.supabase
                .from('orders')
                .select('id, total_amount')
                .eq('payment_status', 'paid')
                .in('store_id', storeIds)
                .range(offset, offset + ORDERS_PAGE_LIMIT - 1);

            const page = (orders || []) as LegacyOrderRow[];

            if (page.length === 0) {
                hasMore = false;
                continue;
            }

            total += page
                .filter((order) => !feeOrderIds.has(order.id))
                .reduce((sum, order) => sum + Number(order.total_amount || 0), 0);

            offset += ORDERS_PAGE_LIMIT;
            hasMore = page.length === ORDERS_PAGE_LIMIT;
        }

        return total;
    }

    private async getUserProfile(userId: string): Promise<UserProfile> {
        const { data: profile, error } = await this.supabase
            .from('profiles')
            .select('id, full_name, email')
            .eq('user_id', userId)
            .single();

        if (error || !profile) {
            throw new NotFoundError('User profile not found');
        }

        return profile as UserProfile;
    }

    private async getBankAccount(profileId: string, bankAccountId: string): Promise<UserBankAccount> {
        const { data: bankAccount, error } = await this.supabase
            .from('bank_accounts')
            .select('*')
            .eq('id', bankAccountId)
            .eq('user_id', profileId)
            .eq('is_active', true)
            .single();

        if (error || !bankAccount) {
            throw new NotFoundError('Bank account not found or inactive');
        }

        return bankAccount as UserBankAccount;
    }

    private validateWithdrawalAmount(amount: number): void {
        if (amount < MIN_WITHDRAWAL_AMOUNT) {
            throw new ValidationError('Minimum withdrawal Rp 50.000');
        }

        if (amount > MAX_WITHDRAWAL_AMOUNT) {
            throw new ValidationError('Maximum withdrawal Rp 10.000.000');
        }
    }

    private generateReferenceNumber(): string {
        const timestamp = Date.now();
        const random = Math.floor(Math.random() * 1000).toString().padStart(3, '0');
        return `WD${timestamp}${random}`;
    }

    private async insertWithdrawalRequest(params: {
        userId: string;
        amount: number;
        adminFee: number;
        netAmount: number;
        bankName: string;
        accountNumber: string;
        accountName: string;
        referenceNumber: string;
    }): Promise<WithdrawalInsertResult> {
        const { userId, amount, adminFee, netAmount, bankName, accountNumber, accountName, referenceNumber } = params;

        const { data: withdrawal, error } = await this.supabase
            .from('withdrawal_requests')
            .insert({
                user_id: userId,
                amount,
                admin_fee: adminFee,
                net_amount: netAmount,
                bank_name: bankName,
                account_number: accountNumber,
                account_name: accountName,
                reference_number: referenceNumber,
                status: 'pending'
            })
            .select('id')
            .single();

        if (error || !withdrawal) {
            logger.error('[WithdrawalService] Insert error', { error });
            throw new Error('Failed to create withdrawal request');
        }

        return withdrawal as WithdrawalInsertResult;
    }

    private async logWithdrawalActivity(params: {
        request: NextRequest;
        userId: string;
        withdrawalId: string;
        amount: number;
        netAmount: number;
        bankAccountId: string;
        bankName: string;
        accountNumber: string;
        referenceNumber: string;
    }): Promise<void> {
        const { request, userId, withdrawalId, amount, netAmount, bankAccountId, bankName, accountNumber, referenceNumber } = params;

        const activityLogger = new ActivityLogger(request);
        await activityLogger.log({
            user_id: userId,
            action: ActivityTypes.WITHDRAWAL_REQUEST,
            resource_type: ResourceTypes.WITHDRAWAL,
            resource_id: withdrawalId,
            description: `Withdrawal request: ${amount.toLocaleString('id-ID')} to ${bankName} ${accountNumber}`,
            metadata: {
                withdrawal_id: withdrawalId,
                reference_number: referenceNumber,
                amount,
                net_amount: netAmount,
                bank_account_id: bankAccountId,
                bank_name: bankName
            }
        });
    }

    private sendNotifications(notificationData: {
        userName: string;
        userEmail: string;
        amount: number;
        netAmount: number;
        adminFee: number;
        bankName: string;
        accountNumber: string;
        accountName: string;
        referenceNumber: string;
        requestedAt: string;
    }): void {
        sendWithdrawalTelegramNotification(notificationData).catch((error) => {
            logger.error('[WithdrawalService] Telegram notification failed', { error });
        });

        sendWithdrawalRequestEmail(notificationData).catch((error) => {
            logger.error('[WithdrawalService] Email notification failed', { error });
        });
    }
}

export const withdrawalServerService = new WithdrawalsService();
export const withdrawalsService = new WithdrawalsService();
