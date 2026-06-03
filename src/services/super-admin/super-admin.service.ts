import { createServiceRoleSupabase } from '@/lib/supabase';
import { ensureMultipleProfiles } from '@/lib/profile-utils';
import type {
    SuperAdminStats,
    SuperAdminUser,
    UserListOptions,
    UserListResponse,
    SuperAdminBot,
    BotListResponse,
    ActivityLog,
    ActivityLogListResponse,
    ActivityLogCreateInput,
    PaginationInfo,
    SystemSettingRecord,
    TransactionSummary,
} from './types';

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 10;
const DEFAULT_ACTIVITY_LIMIT = 20;
const MAX_LIMIT = 100;

export class SuperAdminService {
    private readonly supabase = createServiceRoleSupabase();

    async getStats(): Promise<SuperAdminStats> {
        const [totalUsers, activeUsers, totalBots, totalTransactions, newUsersToday, totalRevenue] = await Promise.all([
            this.countAllRows('profiles'),
            this.countRowsByEq('profiles', 'subscription_status', 'active'),
            this.countAllRows('bots'),
            this.countAllRows('orders'),
            this.countRowsByGte('profiles', 'created_at', this.todayStartIso()),
            this.sumOrderAmountByPaymentStatus('paid')
        ]);

        return {
            totalUsers,
            activeUsers,
            newUsersToday,
            totalRevenue,
            totalBots,
            totalTransactions
        };
    }

    async getUsers(options: UserListOptions = {}): Promise<UserListResponse> {
        const page = this.normalizePage(options.page);
        const limit = this.normalizeLimit(options.limit, DEFAULT_LIMIT);
        const offset = (page - 1) * limit;

        let query = this.supabase.from('profiles').select('*', { count: 'exact' });

        if (options.search) {
            query = query.or(this.buildSearchFilter(options.search, ['email', 'full_name']));
        }

        if (options.status && options.status !== 'all') {
            query = query.eq('subscription_status', options.status);
        }

        const { data: users, error, count } = await query
            .order('created_at', { ascending: false })
            .range(offset, offset + limit - 1);

        if (error) {
            throw new Error('Failed to fetch users');
        }

        return {
            success: true,
            data: {
                users: (users || []) as SuperAdminUser[],
                pagination: this.buildPagination(page, limit, count || 0)
            }
        };
    }

    async getUserById(userId: string): Promise<SuperAdminUser | null> {
        const { data, error } = await this.supabase
            .from('profiles')
            .select('*')
            .eq('id', userId)
            .single();

        if (error || !data) {
            return null;
        }

        return data as SuperAdminUser;
    }

    async updateUser(userId: string, updates: Partial<SuperAdminUser>): Promise<SuperAdminUser> {
        const { data, error } = await this.supabase
            .from('profiles')
            .update({
                ...updates,
                updated_at: new Date().toISOString()
            })
            .eq('id', userId)
            .select()
            .single();

        if (error) {
            throw new Error('Failed to update user');
        }

        return data as SuperAdminUser;
    }

    async suspendUser(userId: string, reason: string): Promise<void> {
        const { error } = await this.supabase
            .from('profiles')
            .update({
                subscription_status: 'suspended',
                updated_at: new Date().toISOString()
            })
            .eq('id', userId);

        if (error) {
            throw new Error('Failed to suspend user');
        }

        await this.logActivity({
            user_id: userId,
            action: 'user_suspended',
            resource_type: 'user',
            resource_id: userId,
            description: `User suspended: ${reason}`,
            metadata: { reason }
        });
    }

    async getBots(options: UserListOptions = {}): Promise<BotListResponse> {
        const page = this.normalizePage(options.page);
        const limit = this.normalizeLimit(options.limit, DEFAULT_LIMIT);
        const offset = (page - 1) * limit;

        let query = this.supabase.from('bots').select('*', { count: 'exact' });

        if (options.search) {
            query = query.or(this.buildSearchFilter(options.search, ['name', 'username']));
        }

        if (options.status && options.status !== 'all') {
            query = query.eq('status', options.status);
        }

        const { data: bots, error, count } = await query
            .order('created_at', { ascending: false })
            .range(offset, offset + limit - 1);

        if (error) {
            throw new Error('Failed to fetch bots');
        }

        return {
            success: true,
            data: {
                bots: (bots || []) as SuperAdminBot[],
                pagination: this.buildPagination(page, limit, count || 0)
            }
        };
    }

    async getActivityLogs(options: UserListOptions = {}): Promise<ActivityLogListResponse> {
        const page = this.normalizePage(options.page);
        const limit = this.normalizeLimit(options.limit, DEFAULT_ACTIVITY_LIMIT);
        const offset = (page - 1) * limit;

        let query = this.supabase.from('activity_logs').select('*', { count: 'exact' });

        if (options.search) {
            query = query.or(this.buildSearchFilter(options.search, ['action', 'description']));
        }

        const { data: logs, error, count } = await query
            .order('created_at', { ascending: false })
            .range(offset, offset + limit - 1);

        if (error) {
            throw new Error('Failed to fetch activity logs');
        }

        return {
            success: true,
            data: {
                logs: (logs || []) as ActivityLog[],
                pagination: this.buildPagination(page, limit, count || 0)
            }
        };
    }

    async logActivity(activity: ActivityLogCreateInput): Promise<void> {
        await this.supabase.from('activity_logs').insert(activity);
    }

    async getSettings(category?: string): Promise<Record<string, unknown>> {
        let query = this.supabase.from('system_settings').select('key, value');

        if (category) {
            query = query.eq('category', category);
        }

        const { data, error } = await query;

        if (error) {
            throw new Error('Failed to fetch settings');
        }

        const settings = (data || []) as SystemSettingRecord[];
        return settings.reduce<Record<string, unknown>>((accumulator, setting) => {
            accumulator[setting.key] = setting.value;
            return accumulator;
        }, {});
    }

    async updateSetting(key: string, value: unknown, category = 'general'): Promise<void> {
        const { error } = await this.supabase
            .from('system_settings')
            .upsert({
                key,
                value,
                category,
                updated_at: new Date().toISOString()
            }, {
                onConflict: 'key'
            });

        if (error) {
            throw new Error('Failed to update setting');
        }
    }

    async getTransactionSummary(): Promise<TransactionSummary> {
        const [total, completed, pending, failed, totalAmount] = await Promise.all([
            this.countAllRows('orders'),
            this.countRowsByEq('orders', 'payment_status', 'paid'),
            this.countRowsByEq('orders', 'payment_status', 'pending'),
            this.countRowsByEq('orders', 'payment_status', 'failed'),
            this.sumOrderAmountByPaymentStatus('paid')
        ]);

        return {
            total,
            completed,
            pending,
            failed,
            totalAmount
        };
    }

    async ensureUserProfiles(userIds: string[]): Promise<{ synced: number; failed: number }> {
        const profileMap = await ensureMultipleProfiles(userIds);
        return {
            synced: profileMap.size,
            failed: userIds.length - profileMap.size
        };
    }

    private async countAllRows(table: 'profiles' | 'bots' | 'orders'): Promise<number> {
        const { count } = await this.supabase
            .from(table)
            .select('*', { count: 'exact', head: true });

        return count || 0;
    }

    private async countRowsByEq(
        table: 'profiles' | 'bots' | 'orders',
        column: string,
        value: string
    ): Promise<number> {
        const { count } = await this.supabase
            .from(table)
            .select('*', { count: 'exact', head: true })
            .eq(column, value);

        return count || 0;
    }

    private async countRowsByGte(
        table: 'profiles' | 'bots' | 'orders',
        column: string,
        value: string
    ): Promise<number> {
        const { count } = await this.supabase
            .from(table)
            .select('*', { count: 'exact', head: true })
            .gte(column, value);

        return count || 0;
    }

    private async sumOrderAmountByPaymentStatus(paymentStatus: string): Promise<number> {
        const { data } = await this.supabase
            .from('orders')
            .select('total_amount')
            .eq('payment_status', paymentStatus);

        return (data || []).reduce((sum, order: { total_amount?: number }) => sum + (order.total_amount || 0), 0);
    }

    private buildPagination(page: number, limit: number, total: number): PaginationInfo {
        return {
            page,
            limit,
            total,
            totalPages: Math.ceil(total / limit)
        };
    }

    private normalizePage(page?: number): number {
        if (!page || !Number.isFinite(page) || page < 1) {
            return DEFAULT_PAGE;
        }

        return Math.floor(page);
    }

    private normalizeLimit(limit: number | undefined, fallback: number): number {
        if (!limit || !Number.isFinite(limit) || limit < 1) {
            return fallback;
        }

        return Math.min(Math.floor(limit), MAX_LIMIT);
    }

    private buildSearchFilter(search: string, columns: string[]): string {
        const escaped = this.escapeSearchTerm(search.trim());
        return columns.map((column) => `${column}.ilike.%${escaped}%`).join(',');
    }

    private escapeSearchTerm(search: string): string {
        return search.replaceAll(',', '\\,');
    }

    private todayStartIso(): string {
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        return today.toISOString();
    }
}

export const superAdminService = new SuperAdminService();
