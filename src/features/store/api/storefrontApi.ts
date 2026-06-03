import { apiInstance } from '@/lib/axios';

const ENDPOINTS = {
    storefront: '/api/storefront',
    generateOtp: '/api/storefront/generate-otp',
    verifyOtp: '/api/storefront/verify-otp',
    orders: '/api/storefront/orders',
    createPayment: '/api/storefront/orders/create-payment',
    checkPayment: '/api/storefront/orders/check-payment',
    cancelOrder: '/api/storefront/orders/cancel',
    paymentMethods: '/api/storefront/payment-methods',
    checkout: '/api/storefront/checkout',
    logout: '/api/storefront/logout'
} as const;

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 10;

function normalizeRequiredString(value: string, fieldName: string): string {
    const normalizedValue = value.trim();
    if (!normalizedValue) {
        throw new Error(`${fieldName} is required`);
    }

    return normalizedValue;
}

function normalizePositiveInt(value: number, fallback: number): number {
    if (!Number.isFinite(value) || value < 1) {
        return fallback;
    }

    return Math.floor(value);
}

export interface BotInfo {
    name: string;
    username: string;
    telegram_link: string;
}

export interface ProductVariant {
    id: string;
    name: string;
    description: string;
    price: number;
    stock: number;
}

export interface Product {
    id: string;
    name: string;
    description: string;
    price: number;
    stock: number;
    category: string;
    image_url: string;
    product_type: string;
    has_variants: boolean;
    sales_count: number;
    variants: ProductVariant[];
    terms_conditions?: string;
}

export interface StorefrontData {
    success: boolean;
    bot: {
        id: string;
        name: string;
        username: string;
        description: string;
        slug: string;
        telegram_link: string;
    };
    store: {
        id: string;
        name: string;
        description: string;
        logo_url: string;
        banner_url?: string;
    };
    products: Product[];
    total_products: number;
}

export interface GenerateOtpResponse {
    success: boolean;
    customer_name?: string;
    expires_in?: number;
    message?: string;
    error?: string;
    bot_username?: string;
    bot_link?: string;
}

export interface VerifyOtpResponse {
    success: boolean;
    redirect_url?: string;
    error?: string;
}

export interface PaymentData {
    trx_id: string;
    ref_id: string;
    qr_url: string;
    checkout_url: string;
    amount: number;
    customer_fee: number;
    total_amount: number;
    expired_at: string;
    payment_method: string;
}

export interface OrderItem {
    id: string;
    product_id: string;
    product_name: string;
    variant_id: string | null;
    variant_name: string | null;
    quantity: number;
    price: number;
    total: number;
    image_url?: string;
}

export interface ProductAccount {
    id: string;
    product_id: string;
    email: string;
    password: string;
    status: string;
    used_at: string;
    expired_date: string | null;
    error?: string;
}

export interface DigitalAccount {
    product_name: string;
    variant_name: string | null;
    accounts: {
        email: string;
        password: string;
        notes: string | null;
    }[];
}

export interface OrderData {
    id: string;
    order_number?: string;
    user_name: string;
    email: string;
    total_amount: number;
    currency: string;
    status: string;
    payment_status: string;
    payment_method: string;
    notes: string | null;
    created_at: string;
    updated_at: string;
    metadata: Record<string, unknown> | null;
    items: OrderItem[];
    accounts: ProductAccount[];
    digital_accounts?: DigitalAccount[];
    store?: {
        id: string;
        name: string;
        logo_url: string;
    };
}

export interface CustomerData {
    telegram_id: number;
    first_name: string;
    balance: number;
    total_orders: number;
    total_spent: number;
    is_admin: boolean;
}

export interface PaginationData {
    page: number;
    limit: number;
    total: number;
    total_pages: number;
}

export interface CheckPaymentResponse {
    success: boolean;
    status: 'pending' | 'paid' | 'expired' | 'failed';
}

export interface OrderResponse {
    success: boolean;
    order: OrderData;
}

export interface OrderPaymentResponse {
    success: boolean;
    payment: PaymentData;
}

export interface BasicSuccessResponse {
    success: boolean;
    error?: string;
}

export interface OrdersResponse {
    success: boolean;
    orders?: OrderData[];
    customer?: CustomerData;
    pagination?: PaginationData;
    error?: string;
    [key: string]: unknown;
}

export interface PaymentMethod {
    id: string;
    code: string;
    name: string;
    description?: string;
    gateway: 'sekalipay' | 'sakurupiah';
    fixedFee: number;
    percentFee: number;
    settlement: string;
}

export interface PaymentMethodsResponse {
    success: boolean;
    methods: PaymentMethod[];
    activeGateway: string;
}

export interface CheckoutItem {
    productId: string;
    variantId?: string;
    quantity: number;
    price: number;
}

export interface CheckoutPayload {
    storeSlug: string;
    customerEmail: string;
    customerName: string;
    customerPhone?: string;
    paymentMethodId?: string;
    voucher?: string;
    items: CheckoutItem[];
}

export interface CheckoutResponse {
    success: boolean;
    orderId: string;
    redirectUrl?: string;
    error?: string;
}

export interface VerifyOrderPinResponse {
    success: boolean;
    order?: OrderData;
    error?: string;
}

export async function getStorefrontData(slug: string): Promise<StorefrontData> {
    const normalizedSlug = normalizeRequiredString(slug, 'slug');
    const { data } = await apiInstance.get<StorefrontData>(
        `${ENDPOINTS.storefront}/${encodeURIComponent(normalizedSlug)}`
    );

    return data;
}

export async function generateOtp(telegram_id: string, bot_slug: string): Promise<GenerateOtpResponse> {
    const { data } = await apiInstance.post<GenerateOtpResponse>(ENDPOINTS.generateOtp, {
        telegram_id: normalizeRequiredString(telegram_id, 'telegram_id'),
        bot_slug: normalizeRequiredString(bot_slug, 'bot_slug')
    });

    return data;
}

export async function verifyOtp(telegram_id: string, bot_slug: string, otp_code: string): Promise<VerifyOtpResponse> {
    const { data } = await apiInstance.post<VerifyOtpResponse>(ENDPOINTS.verifyOtp, {
        telegram_id: normalizeRequiredString(telegram_id, 'telegram_id'),
        bot_slug: normalizeRequiredString(bot_slug, 'bot_slug'),
        otp_code: normalizeRequiredString(otp_code, 'otp_code')
    });

    return data;
}

export async function getOrder(orderId: string): Promise<OrderResponse> {
    const normalizedOrderId = normalizeRequiredString(orderId, 'orderId');
    const { data } = await apiInstance.get<OrderResponse>(`${ENDPOINTS.orders}/${encodeURIComponent(normalizedOrderId)}`);

    return data;
}

export async function createPayment(orderId: string): Promise<OrderPaymentResponse> {
    const { data } = await apiInstance.post<OrderPaymentResponse>(ENDPOINTS.createPayment, {
        order_id: normalizeRequiredString(orderId, 'orderId')
    });

    return data;
}

export async function checkPaymentStatus(orderId: string): Promise<CheckPaymentResponse> {
    const { data } = await apiInstance.post<CheckPaymentResponse>(ENDPOINTS.checkPayment, {
        order_id: normalizeRequiredString(orderId, 'orderId')
    });

    return data;
}

export async function cancelOrder(orderId: string): Promise<BasicSuccessResponse> {
    const { data } = await apiInstance.post<BasicSuccessResponse>(ENDPOINTS.cancelOrder, {
        order_id: normalizeRequiredString(orderId, 'orderId')
    });

    return data;
}

export async function getOrders(slug: string, page = DEFAULT_PAGE, limit = DEFAULT_LIMIT): Promise<OrdersResponse> {
    const { data } = await apiInstance.get<OrdersResponse>(ENDPOINTS.orders, {
        params: {
            bot_slug: normalizeRequiredString(slug, 'slug'),
            page: normalizePositiveInt(page, DEFAULT_PAGE),
            limit: normalizePositiveInt(limit, DEFAULT_LIMIT)
        }
    });

    return data;
}

export async function getPaymentMethods(): Promise<PaymentMethodsResponse> {
    const { data } = await apiInstance.get<PaymentMethodsResponse>(ENDPOINTS.paymentMethods);

    return data;
}

export async function checkout(payload: CheckoutPayload): Promise<CheckoutResponse> {
    const { data } = await apiInstance.post<CheckoutResponse>(ENDPOINTS.checkout, payload);

    return data;
}

export async function verifyOrderPin(orderId: string, pin: string): Promise<VerifyOrderPinResponse> {
    const normalizedOrderId = normalizeRequiredString(orderId, 'orderId');
    const normalizedPin = normalizeRequiredString(pin, 'pin');
    const { data } = await apiInstance.post<VerifyOrderPinResponse>(
        `${ENDPOINTS.orders}/${encodeURIComponent(normalizedOrderId)}`,
        {
            pin: normalizedPin
        }
    );

    return data;
}

export async function resendOrderPin(orderId: string): Promise<BasicSuccessResponse> {
    const normalizedOrderId = normalizeRequiredString(orderId, 'orderId');
    const { data } = await apiInstance.post<BasicSuccessResponse>(
        `${ENDPOINTS.orders}/${encodeURIComponent(normalizedOrderId)}/resend-email`,
        {}
    );

    return data;
}

export async function logout(): Promise<BasicSuccessResponse> {
    const { data } = await apiInstance.post<BasicSuccessResponse>(ENDPOINTS.logout);

    return data;
}
