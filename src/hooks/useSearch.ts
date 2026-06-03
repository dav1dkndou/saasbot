'use client';

import { useState, useCallback, useEffect, useMemo } from 'react';
import { createClientComponentClient } from '@supabase/auth-helpers-nextjs';
import type { Database } from '@/lib/supabase';
import { useAuth } from '@/contexts/auth/providers/AuthProvider';
import { logger } from '@/lib/logger';

interface SearchResult {
    id: string;
    type: 'transaction' | 'bot' | 'customer' | 'product';
    title: string;
    subtitle?: string;
    url?: string;
    data?: Record<string, unknown>;
}

interface UseSearchResult {
    query: string;
    setQuery: (query: string) => void;
    results: SearchResult[];
    loading: boolean;
    isOpen: boolean;
    setIsOpen: (open: boolean) => void;
    clearSearch: () => void;
    hasResults: boolean;
}

type ProfileRow = { id: string };

type CustomerRow = {
    telegram_id: number;
    first_name: string | null;
    last_name: string | null;
    username: string | null;
};

type BotRow = {
    id: string;
    name: string;
    username: string | null;
    status: string;
    description: string | null;
};

type ProductRow = {
    id: string;
    name: string;
    description: string | null;
    price: number;
    category: string | null;
};

type StoreRow = { id: string };

type OrderRow = {
    id: string;
    total_amount: number;
    status: string;
    created_at: string;
    customers?: CustomerRow | CustomerRow[] | null;
};

const SEARCH_MIN_LENGTH = 2;
const SEARCH_DEBOUNCE_MS = 300;
const ENTITY_LIMIT = 5;
const RESULT_LIMIT = 10;

function formatCurrency(amount: number): string {
    return new Intl.NumberFormat('id-ID', {
        style: 'currency',
        currency: 'IDR'
    }).format(amount);
}

function toFirstItem<T>(value: T | T[] | null | undefined): T | null {
    if (!value) {
        return null;
    }
    return Array.isArray(value) ? value[0] || null : value;
}

function getCustomerName(customer: CustomerRow | null | undefined): string {
    if (!customer) {
        return 'Unknown Customer';
    }
    const fullName = `${customer.first_name || ''} ${customer.last_name || ''}`.trim();
    return fullName || customer.username || 'Unknown';
}

function compareByRelevance(searchTerm: string) {
    const normalizedTerm = searchTerm.toLowerCase();
    return (a: SearchResult, b: SearchResult) => {
        const aExact = a.title.toLowerCase().includes(normalizedTerm);
        const bExact = b.title.toLowerCase().includes(normalizedTerm);
        if (aExact && !bExact) return -1;
        if (!aExact && bExact) return 1;
        return 0;
    };
}

function mapOrdersToResults(orders: OrderRow[]): SearchResult[] {
    return orders.map((order) => {
        const customer = toFirstItem(order.customers);
        const customerName = getCustomerName(customer);

        return {
            id: order.id,
            type: 'transaction',
            title: `Order #${order.id.slice(-8)}`,
            subtitle: `${customerName} - ${formatCurrency(order.total_amount)}`,
            url: '/dashboard/transactions',
            data: order as unknown as Record<string, unknown>
        };
    });
}

function mapBotsToResults(bots: BotRow[]): SearchResult[] {
    return bots.map((bot) => ({
        id: bot.id,
        type: 'bot',
        title: bot.name,
        subtitle: `@${bot.username || 'unknown'} - ${bot.status}`,
        url: '/dashboard/bots',
        data: bot as unknown as Record<string, unknown>
    }));
}

function mapProductsToResults(products: ProductRow[]): SearchResult[] {
    return products.map((product) => ({
        id: product.id,
        type: 'product',
        title: product.name,
        subtitle: `${product.category || 'Uncategorized'} - ${formatCurrency(product.price)}`,
        url: '/dashboard/products',
        data: product as unknown as Record<string, unknown>
    }));
}

function mapCustomersToResults(customers: CustomerRow[]): SearchResult[] {
    return customers.map((customer) => {
        const name = getCustomerName(customer);

        return {
            id: customer.telegram_id.toString(),
            type: 'customer',
            title: name,
            subtitle: `@${customer.username || 'no_username'}`,
            url: '/dashboard/customers',
            data: customer as unknown as Record<string, unknown>
        };
    });
}

export function useSearch(): UseSearchResult {
    const { user } = useAuth();
    const [query, setQuery] = useState('');
    const [results, setResults] = useState<SearchResult[]>([]);
    const [loading, setLoading] = useState(false);
    const [isOpen, setIsOpen] = useState(false);
    const supabase = createClientComponentClient<Database>();

    const searchData = useCallback(
        async (searchQuery: string) => {
            const trimmedQuery = searchQuery.trim();
            if (trimmedQuery.length < SEARCH_MIN_LENGTH) {
                setResults([]);
                return;
            }

            if (!user) {
                setResults([]);
                return;
            }

            setLoading(true);

            try {
                const { data: profileData } = await supabase
                    .from('profiles')
                    .select('id')
                    .eq('user_id', user.id)
                    .single();

                const profile = profileData as ProfileRow | null;
                if (!profile) {
                    setResults([]);
                    return;
                }

                const searchTerm = trimmedQuery.toLowerCase();

                const [{ data: ordersData }, { data: botsData }, { data: storesData }, { data: customersData }] = await Promise.all([
                    supabase
                        .from('orders')
                        .select(
                            `
                id,
                total_amount,
                status,
                created_at,
                stores!inner (user_id, name),
                customers (first_name, last_name, username, telegram_id)
              `
                        )
                        .eq('stores.user_id', profile.id)
                        .or(
                            `customers.first_name.ilike.%${searchTerm}%,customers.last_name.ilike.%${searchTerm}%,customers.username.ilike.%${searchTerm}%`
                        )
                        .order('created_at', { ascending: false })
                        .limit(ENTITY_LIMIT),
                    supabase
                        .from('bots')
                        .select('id, name, username, status, description')
                        .eq('user_id', profile.id)
                        .or(`name.ilike.%${searchTerm}%,username.ilike.%${searchTerm}%,description.ilike.%${searchTerm}%`)
                        .limit(ENTITY_LIMIT),
                    supabase.from('stores').select('id').eq('user_id', profile.id),
                    supabase
                        .from('customers')
                        .select('telegram_id, first_name, last_name, username')
                        .or(`first_name.ilike.%${searchTerm}%,last_name.ilike.%${searchTerm}%,username.ilike.%${searchTerm}%`)
                        .limit(ENTITY_LIMIT)
                ]);

                const orders = (ordersData || []) as unknown as OrderRow[];
                const bots = (botsData || []) as unknown as BotRow[];
                const stores = (storesData || []) as unknown as StoreRow[];
                const customers = (customersData || []) as unknown as CustomerRow[];

                let products: ProductRow[] = [];
                if (stores.length > 0) {
                    const storeIds = stores.map((store) => store.id);
                    const { data: productsData } = await supabase
                        .from('products')
                        .select('id, name, description, price, category')
                        .in('store_id', storeIds)
                        .or(`name.ilike.%${searchTerm}%,description.ilike.%${searchTerm}%,category.ilike.%${searchTerm}%`)
                        .limit(ENTITY_LIMIT);

                    products = (productsData || []) as unknown as ProductRow[];
                }

                const mergedResults = [
                    ...mapOrdersToResults(orders),
                    ...mapBotsToResults(bots),
                    ...mapProductsToResults(products),
                    ...mapCustomersToResults(customers)
                ];

                const sortedResults = mergedResults.sort(compareByRelevance(searchTerm)).slice(0, RESULT_LIMIT);
                setResults(sortedResults);
            } catch (error) {
                logger.error('[Search] Error searching:', error);
                setResults([]);
            } finally {
                setLoading(false);
            }
        },
        [supabase, user]
    );

    useEffect(() => {
        const timeoutId = setTimeout(() => {
            if (query.length >= SEARCH_MIN_LENGTH) {
                void searchData(query);
                setIsOpen(true);
            } else {
                setResults([]);
                setIsOpen(false);
            }
        }, SEARCH_DEBOUNCE_MS);

        return () => clearTimeout(timeoutId);
    }, [query, searchData]);

    const clearSearch = useCallback(() => {
        setQuery('');
        setResults([]);
        setIsOpen(false);
    }, []);

    const hasResults = useMemo(() => results.length > 0, [results.length]);

    return {
        query,
        setQuery,
        results,
        loading,
        isOpen,
        setIsOpen,
        clearSearch,
        hasResults
    };
}
