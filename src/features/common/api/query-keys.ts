type QueryKeyPart = string | number | boolean | undefined | null;
type QueryKeyParams = QueryKeyPart[];

type StorefrontOrdersParams = {
    page?: number;
    limit?: number;
    status?: string;
};

type ProductListFilterParams = {
    page?: number;
    limit?: number;
    search?: string;
    category?: string;
    status?: string;
};

const createQueryKey = <TParams extends QueryKeyParams>(base: string, ...params: TParams) => {
    return [base, ...params.filter((value) => value !== undefined && value !== null)] as const;
};

const createFeatureKeyFactory = <TFeature extends string>(feature: TFeature) => {
    return <TParams extends QueryKeyParams>(...params: TParams) => createQueryKey(feature, ...params);
};

const subscriptionKey = createFeatureKeyFactory('subscription');
const notificationKey = createFeatureKeyFactory('notifications');
const authKey = createFeatureKeyFactory('auth');
const withdrawalKey = createFeatureKeyFactory('withdrawals');
const bankAccountKey = createFeatureKeyFactory('bank-accounts');
const profileKey = createFeatureKeyFactory('profile');
const superAdminKey = createFeatureKeyFactory('super-admin');
const storefrontKey = createFeatureKeyFactory('storefront');
const dashboardKey = createFeatureKeyFactory('dashboard');
const botKey = createFeatureKeyFactory('bots');
const productKey = createFeatureKeyFactory('products');
const storeKey = createFeatureKeyFactory('stores');
const customerKey = createFeatureKeyFactory('customers');
const transactionKey = createFeatureKeyFactory('transactions');
const planKey = createFeatureKeyFactory('plans');

export const subscriptionKeys = {
    all: ['subscription'] as const,
    status: (userId: string | undefined) => subscriptionKey('status', userId),
    history: (userId: string | undefined) => subscriptionKey('history', userId),
    invoice: (invoiceId: string) => subscriptionKey('invoice', invoiceId),
    transactionLimits: (userId: string | undefined) => subscriptionKey('transaction-limits', userId),
    plans: () => subscriptionKey('plans'),
};

export const notificationKeys = {
    all: ['notifications'] as const,
    list: (userId: string | undefined) => notificationKey('list', userId),
    unreadCount: (userId: string | undefined) => notificationKey('unread-count', userId),
};

export const authKeys = {
    all: ['auth'] as const,
    session: () => authKey('session'),
    heartbeat: () => authKey('heartbeat'),
};

export const withdrawalKeys = {
    all: ['withdrawals'] as const,
    stats: (userId: string | undefined) => withdrawalKey('stats', userId),
    history: (userId: string | undefined, page?: number) => withdrawalKey('history', userId, page),
    bankAccounts: (userId: string | undefined) => withdrawalKey('bank-accounts', userId),
};

export const bankAccountKeys = {
    all: ['bank-accounts'] as const,
    status: (userId: string | undefined) => bankAccountKey('status', userId),
};

export const profileKeys = {
    all: ['profile'] as const,
    current: (userId: string | undefined) => profileKey('current', userId),
    stats: () => profileKey('stats'),
    revenue: () => profileKey('revenue'),
    notifications: () => profileKey('notifications'),
    autoRenewal: () => profileKey('auto-renewal'),
};

export const superAdminKeys = {
    all: ['super-admin'] as const,
    settings: () => superAdminKey('settings'),
    users: (page?: number, search?: string) => superAdminKey('users', page, search),
    userDetail: (userId: string) => superAdminKey('user', userId),
    transactions: (page?: number) => superAdminKey('transactions', page),
    withdrawals: (page?: number) => superAdminKey('withdrawals', page),
    activityLogs: (page?: number) => superAdminKey('activity-logs', page),
    plans: () => superAdminKey('plans'),
};

export const storefrontKeys = {
    all: ['storefront'] as const,
    detail: (slug: string) => storefrontKey('detail', slug),
    bySlug: (slug: string) => storefrontKey('detail', slug),
    products: (slug: string) => storefrontKey('products', slug),
    orders: (params?: StorefrontOrdersParams) => storefrontKey('orders', params?.page, params?.limit, params?.status),
    order: (orderId: string) => storefrontKey('order', orderId),
    cart: (slug: string, customerId?: string) => storefrontKey('cart', slug, customerId),
    paymentMethods: (storeId: string) => storefrontKey('payment-methods', storeId),
    payment: (orderId: string) => storefrontKey('payment', orderId),
};

export const dashboardKeys = {
    all: ['dashboard'] as const,
    stats: (userId: string | undefined) => dashboardKey('stats', userId),
    recentTransactions: (userId: string | undefined) => dashboardKey('recent-transactions', userId),
};

export const botKeys = {
    all: ['bots'] as const,
    list: (userId: string | undefined) => botKey('list', userId),
    detail: (botId: string) => botKey('detail', botId),
    stats: (userId: string | undefined) => botKey('stats', userId),
};

export const productKeys = {
    all: ['products'] as const,
    list: (storeId: string | undefined) => productKey('list', storeId),
    listFiltered: (params: ProductListFilterParams) => {
        return productKey('list-filtered', params.page, params.limit, params.search, params.category, params.status);
    },
    detail: (productId: string) => productKey('detail', productId),
    stats: (userId: string | undefined) => productKey('stats', userId),
    categories: (userId: string | undefined) => productKey('categories', userId),
};

export const storeKeys = {
    all: ['stores'] as const,
    list: (userId: string | undefined) => storeKey('list', userId),
    detail: (storeId: string) => storeKey('detail', storeId),
};

export const customerKeys = {
    all: ['customers'] as const,
    list: (storeId: string | undefined, page?: number) => customerKey('list', storeId, page),
};

export const transactionKeys = {
    all: ['transactions'] as const,
    list: (storeId: string | undefined, page?: number) => transactionKey('list', storeId, page),
    detail: (transactionId: string) => transactionKey('detail', transactionId),
};

export const planKeys = {
    all: ['plans'] as const,
    list: () => planKey('list'),
};
