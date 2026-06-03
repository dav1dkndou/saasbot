import { logger } from './logger';

type SupabaseClientLike = unknown;
type ProductType = 'physical' | 'digital';

type RecordValue = Record<string, unknown>;

type QueryBuilder = {
    select: (columns: string, options?: Record<string, unknown>) => QueryBuilder;
    eq: (column: string, value: unknown) => QueryBuilder;
    gte: (column: string, value: unknown) => QueryBuilder;
    or: (filters: string) => QueryBuilder;
    update: (values: RecordValue) => QueryBuilder;
    single: () => Promise<{ data: RecordValue | null; error: unknown }>;
};

type DatabaseClient = {
    from: (table: string) => QueryBuilder;
    rpc: (fn: string, params: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }>;
};

interface StockCheckParams {
    productId: string;
    variantId?: string | null;
    qty?: number;
    productType?: ProductType;
}

interface StockCheckResult {
    ok: boolean;
    available: number;
    reason?: string;
}

interface DecrementStockParams extends StockCheckParams {
    orderId: string;
    path: string;
}

interface DecrementStockResult {
    ok: boolean;
    newStock?: number;
    reason?: string;
}

interface RecomputeStockParams {
    productId: string;
}

interface ReserveStockParams {
    productId: string;
    variantId?: string | null;
    qty: number;
    productType: ProductType;
    orderId: string;
}

interface ReserveStockResult {
    ok: boolean;
    reserved?: number;
    newStock?: number;
    reason?: string;
}

interface ReleaseStockParams {
    productId: string;
    variantId?: string | null;
    qty: number;
    productType: ProductType;
    orderId: string;
}

interface ReleaseStockResult {
    ok: boolean;
    released?: number;
    newStock?: number;
    reason?: string;
}

interface PhysicalStockMutationResult {
    ok: boolean;
    newStock?: number;
    reason?: string;
}

type TableName = 'products' | 'product_variants';

type StockMutationConfig = {
    table: TableName;
    stockColumn: 'stock' | 'stock_quantity';
    idColumn: 'id';
    idValue: string;
    productId?: string;
};

type RpcStockResult = {
    success: boolean;
    newStock: number;
};

function dbClient(supabase: SupabaseClientLike): DatabaseClient {
    return supabase as DatabaseClient;
}

function nowIso(): string {
    return new Date().toISOString();
}

function numberFrom(value: unknown): number {
    return typeof value === 'number' && !Number.isNaN(value) ? value : 0;
}

function stringFrom(value: unknown): string | undefined {
    return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function parseRpcStockResult(raw: unknown): RpcStockResult | null {
    if (!Array.isArray(raw) || raw.length === 0) {
        return null;
    }

    const first = raw[0];
    if (!first || typeof first !== 'object') {
        return null;
    }

    const record = first as RecordValue;
    const success = Boolean(record.success);
    const newStock = numberFrom(record.new_stock);

    return { success, newStock };
}

function buildMutationConfig(productId: string, variantId?: string | null): StockMutationConfig {
    if (variantId) {
        return {
            table: 'product_variants',
            stockColumn: 'stock_quantity',
            idColumn: 'id',
            idValue: variantId,
            productId
        };
    }

    return {
        table: 'products',
        stockColumn: 'stock',
        idColumn: 'id',
        idValue: productId
    };
}

function buildInsufficientReason(config: StockMutationConfig): string {
    return config.table === 'product_variants'
        ? 'Insufficient variant stock'
        : 'Insufficient product stock';
}

function buildFallbackDecrementReason(config: StockMutationConfig): string {
    return config.table === 'product_variants'
        ? 'Failed to decrement variant stock'
        : 'Failed to decrement product stock';
}

function buildFallbackReserveReason(config: StockMutationConfig): string {
    return config.table === 'product_variants'
        ? 'Failed to reserve variant stock - insufficient quantity'
        : 'Failed to reserve product stock - insufficient quantity';
}

function buildFallbackReleaseReason(config: StockMutationConfig): string {
    return config.table === 'product_variants'
        ? 'Failed to release variant stock'
        : 'Failed to release product stock';
}

function buildReadFailedReleaseReason(config: StockMutationConfig): string {
    return config.table === 'product_variants'
        ? 'Failed to read variant stock for release'
        : 'Failed to read product stock for release';
}

function applyMutationFilters(query: QueryBuilder, config: StockMutationConfig): QueryBuilder {
    let builder = query.eq(config.idColumn, config.idValue);

    if (config.productId) {
        builder = builder.eq('product_id', config.productId);
    }

    return builder;
}

async function fetchAvailableDigitalCount(
    supabase: SupabaseClientLike,
    productId: string,
    variantId?: string | null
): Promise<{ available: number; error: unknown }> {
    const db = dbClient(supabase);
    let query = db
        .from('product_accounts')
        .select('id', { count: 'exact', head: true })
        .eq('product_id', productId)
        .eq('status', 'available')
        .or(`expired_date.is.null,expired_date.gt.${nowIso()}`);

    if (variantId) {
        query = query.eq('variant_id', variantId);
    }

    const result = await (query as unknown as Promise<{ count: number | null; error: unknown }>);

    return {
        available: numberFrom(result.count),
        error: result.error
    };
}

async function fallbackDecrementStock(
    supabase: SupabaseClientLike,
    config: StockMutationConfig,
    qty: number,
    context: string,
    payload: RecordValue
): Promise<PhysicalStockMutationResult> {
    const db = dbClient(supabase);
    const readQuery = applyMutationFilters(
        db.from(config.table).select(config.stockColumn).gte(config.stockColumn, qty),
        config
    );

    const { data: current } = await readQuery.single();

    if (!current) {
        logStockEvent(`${context} fallback no stock`, payload);
        return { ok: false, reason: buildInsufficientReason(config) };
    }

    const currentStock = numberFrom(current[config.stockColumn]);
    const newStock = currentStock - qty;

    const updateQuery = applyMutationFilters(
        db
            .from(config.table)
            .update({
                [config.stockColumn]: newStock,
                updated_at: nowIso()
            })
            .eq(config.stockColumn, currentStock)
            .select(config.stockColumn),
        config
    );

    const { data: updated, error: updateError } = await updateQuery.single();

    if (updateError || !updated) {
        logStockEvent(`${context} fallback failed`, { ...payload, updateError });
        return { ok: false, reason: buildFallbackDecrementReason(config) };
    }

    const updatedStock = numberFrom(updated[config.stockColumn]);
    logStockEvent(`${context} fallback success`, { ...payload, newStock: updatedStock });

    return { ok: true, newStock: updatedStock };
}

async function fallbackIncrementStock(
    supabase: SupabaseClientLike,
    config: StockMutationConfig,
    qty: number,
    context: string,
    payload: RecordValue
): Promise<PhysicalStockMutationResult> {
    const db = dbClient(supabase);
    const readQuery = applyMutationFilters(db.from(config.table).select(config.stockColumn), config);
    const { data: current, error: readError } = await readQuery.single();

    if (readError || !current) {
        logStockEvent(`${context} read failed`, { ...payload, readError });
        return { ok: false, reason: buildReadFailedReleaseReason(config) };
    }

    const currentStock = numberFrom(current[config.stockColumn]);
    const newStock = currentStock + qty;

    const updateQuery = applyMutationFilters(
        db
            .from(config.table)
            .update({
                [config.stockColumn]: newStock,
                updated_at: nowIso()
            })
            .eq(config.stockColumn, currentStock)
            .select(config.stockColumn),
        config
    );

    const { data: updated, error: updateError } = await updateQuery.single();

    if (updateError || !updated) {
        logStockEvent(`${context} failed`, { ...payload, updateError });
        return { ok: false, reason: buildFallbackReleaseReason(config) };
    }

    const updatedStock = numberFrom(updated[config.stockColumn]);
    logStockEvent(`${context} success`, { ...payload, newStock: updatedStock });

    return { ok: true, newStock: updatedStock };
}

async function tryRpcDecrement(
    supabase: SupabaseClientLike,
    config: StockMutationConfig,
    productId: string,
    qty: number,
    context: string,
    payload: RecordValue
): Promise<PhysicalStockMutationResult | null> {
    const db = dbClient(supabase);
    const isVariant = config.table === 'product_variants';
    const rpcName = isVariant ? 'decrement_variant_stock' : 'decrement_product_stock';

    const rpcParams = isVariant
        ? {
            p_variant_id: config.idValue,
            p_product_id: productId,
            p_qty: qty
        }
        : {
            p_product_id: productId,
            p_qty: qty
        };

    try {
        const { data: rpcData, error: rpcError } = await db.rpc(rpcName, rpcParams);

        if (rpcError) {
            logger.warn(`[Stock] ${rpcName} failed, using fallback`, rpcError);
            return null;
        }

        const parsed = parseRpcStockResult(rpcData);
        if (!parsed) {
            logger.warn(`[Stock] ${rpcName} returned empty result, using fallback`);
            return null;
        }

        logStockEvent(`${context} RPC success`, {
            ...payload,
            success: parsed.success,
            newStock: parsed.newStock
        });

        return {
            ok: parsed.success,
            newStock: parsed.newStock,
            reason: parsed.success ? undefined : buildInsufficientReason(config)
        };
    } catch (rpcException) {
        logger.warn(`[Stock] ${rpcName} exception, using fallback`, rpcException);
        return null;
    }
}

async function decrementPhysicalStock(
    supabase: SupabaseClientLike,
    params: { productId: string; variantId?: string | null; qty: number; context: string; payload: RecordValue }
): Promise<PhysicalStockMutationResult> {
    const config = buildMutationConfig(params.productId, params.variantId);
    const rpcResult = await tryRpcDecrement(
        supabase,
        config,
        params.productId,
        params.qty,
        params.context,
        params.payload
    );

    if (rpcResult) {
        return rpcResult;
    }

    return fallbackDecrementStock(supabase, config, params.qty, params.context, params.payload);
}

export function logStockEvent(context: string, payload: Record<string, unknown>): void {
    logger.dev(`[Stock] ${context}:`, {
        timestamp: nowIso(),
        ...payload
    });
}

export async function checkStockAvailable(
    supabase: SupabaseClientLike,
    params: StockCheckParams
): Promise<StockCheckResult> {
    const { productId, variantId, qty = 1, productType } = params;

    logStockEvent('checkStockAvailable', {
        productId,
        variantId,
        qty,
        productType,
        input: params
    });

    try {
        if (productType === 'physical') {
            const config = buildMutationConfig(productId, variantId);
            const db = dbClient(supabase);

            const columns = config.stockColumn;
            const query = applyMutationFilters(db.from(config.table).select(columns), config);
            const { data, error } = await query.single();

            if (error || !data) {
                logStockEvent('checkStockAvailable failed', { error, productId, variantId });
                return {
                    ok: false,
                    available: 0,
                    reason: variantId ? 'Variant not found' : 'Product not found'
                };
            }

            const available = numberFrom(data[columns]);
            const sufficient = available >= qty;

            logStockEvent('checkStockAvailable result (physical)', {
                available,
                requested: qty,
                sufficient,
                variantId
            });

            return {
                ok: sufficient,
                available,
                reason: sufficient ? undefined : `Insufficient stock: need ${qty}, have ${available}`
            };
        }

        if (productType === 'digital') {
            const { available, error } = await fetchAvailableDigitalCount(supabase, productId, variantId);

            if (error) {
                logStockEvent('checkStockAvailable failed', { error, productId, variantId });
                return { ok: false, available: 0, reason: 'Database error counting accounts' };
            }

            const sufficient = available >= qty;

            logStockEvent('checkStockAvailable result (digital)', {
                available,
                requested: qty,
                sufficient,
                variantId
            });

            return {
                ok: sufficient,
                available,
                reason: sufficient ? undefined : `Insufficient digital accounts: need ${qty}, have ${available}`
            };
        }

        return { ok: false, available: 0, reason: 'Unknown product type' };
    } catch (exception) {
        logStockEvent('checkStockAvailable exception', { exception, params });
        return { ok: false, available: 0, reason: 'System error' };
    }
}

export async function decrementStockForOrder(
    supabase: SupabaseClientLike,
    params: DecrementStockParams
): Promise<DecrementStockResult> {
    const { productId, variantId, qty = 1, productType, orderId, path } = params;

    logStockEvent('decrementStockForOrder', {
        productId,
        variantId,
        qty,
        productType,
        orderId,
        path
    });

    try {
        if (productType === 'digital') {
            logStockEvent('decrementStockForOrder digital defer', {
                message: 'Digital product stock handled via account assignment',
                path
            });

            return { ok: true, reason: 'Digital stock managed via account assignment' };
        }

        if (productType !== 'physical') {
            return { ok: false, reason: 'Unknown product type' };
        }

        return decrementPhysicalStock(supabase, {
            productId,
            variantId,
            qty,
            context: 'decrementStockForOrder',
            payload: { productId, variantId, qty, orderId, path }
        });
    } catch (exception) {
        logStockEvent('decrementStockForOrder exception', { exception, params });
        return { ok: false, reason: 'System error during stock decrement' };
    }
}

export async function recomputeProductTotals(
    supabase: SupabaseClientLike,
    params: RecomputeStockParams
): Promise<void> {
    const { productId } = params;
    const db = dbClient(supabase);

    logStockEvent('recomputeProductTotals start', { productId });

    try {
        const { data: product, error: productError } = await db
            .from('products')
            .select('product_type')
            .eq('id', productId)
            .single();

        if (productError || !product) {
            logStockEvent('recomputeProductTotals failed', { productError, productId });
            return;
        }

        const productType = stringFrom(product.product_type);

        if (productType === 'digital') {
            const totalCountQuery = db
                .from('product_accounts')
                .select('id', { count: 'exact', head: true })
                .eq('product_id', productId)
                .eq('status', 'available');

            const totalResult = await (totalCountQuery as unknown as Promise<{ count: number | null; error: unknown }>);
            if (!totalResult.error) {
                await db
                    .from('products')
                    .update({
                        available_accounts: numberFrom(totalResult.count),
                        updated_at: nowIso()
                    })
                    .eq('id', productId);

                logStockEvent('recomputeProductTotals digital total', {
                    productId,
                    totalAvailable: numberFrom(totalResult.count)
                });
            }

            const variantsResult = await (db
                .from('product_variants')
                .select('id')
                .eq('product_id', productId) as unknown as Promise<{ data: Array<RecordValue> | null; error: unknown }>);

            if (!variantsResult.error && variantsResult.data) {
                for (const variant of variantsResult.data) {
                    const variantId = stringFrom(variant.id);
                    if (!variantId) {
                        continue;
                    }

                    const variantCountQuery = db
                        .from('product_accounts')
                        .select('id', { count: 'exact', head: true })
                        .eq('product_id', productId)
                        .eq('variant_id', variantId)
                        .eq('status', 'available');

                    const variantCountResult = await (variantCountQuery as unknown as Promise<{ count: number | null; error: unknown }>);
                    if (!variantCountResult.error) {
                        await db
                            .from('product_variants')
                            .update({
                                stock_quantity: numberFrom(variantCountResult.count),
                                updated_at: nowIso()
                            })
                            .eq('id', variantId);

                        logStockEvent('recomputeProductTotals digital variant', {
                            productId,
                            variantId,
                            available: numberFrom(variantCountResult.count)
                        });
                    }
                }
            }
        } else {
            const variantsStocksResult = await (db
                .from('product_variants')
                .select('stock_quantity')
                .eq('product_id', productId) as unknown as Promise<{ data: Array<RecordValue> | null; error: unknown }>);

            if (variantsStocksResult.data && variantsStocksResult.data.length > 0) {
                const totalVariantStock = variantsStocksResult.data.reduce(
                    (sum, variant) => sum + numberFrom(variant.stock_quantity),
                    0
                );

                await db
                    .from('products')
                    .update({
                        stock: totalVariantStock,
                        updated_at: nowIso()
                    })
                    .eq('id', productId);

                logStockEvent('recomputeProductTotals physical', {
                    productId,
                    totalVariantStock,
                    variantCount: variantsStocksResult.data.length
                });
            }
        }

        logStockEvent('recomputeProductTotals completed', { productId });
    } catch (exception) {
        logStockEvent('recomputeProductTotals exception', { exception, productId });
    }
}

export async function reserveStockForPayment(
    supabase: SupabaseClientLike,
    params: ReserveStockParams
): Promise<ReserveStockResult> {
    const { productId, variantId, qty, productType, orderId } = params;

    logStockEvent('reserveStockForPayment', {
        productId,
        variantId,
        qty,
        productType,
        orderId
    });

    try {
        if (productType === 'digital') {
            logStockEvent('reserveStockForPayment digital defer', {
                message: 'Digital product stock not reserved, will allocate on payment success',
                orderId
            });

            return { ok: true, reason: 'Digital stock managed on payment success' };
        }

        const mutation = await decrementPhysicalStock(supabase, {
            productId,
            variantId,
            qty,
            context: 'reserveStockForPayment',
            payload: { productId, variantId, qty, orderId }
        });

        if (!mutation.ok) {
            return {
                ok: false,
                reason: mutation.reason || buildFallbackReserveReason(buildMutationConfig(productId, variantId))
            };
        }

        return {
            ok: true,
            reserved: qty,
            newStock: mutation.newStock
        };
    } catch (exception) {
        logStockEvent('reserveStockForPayment exception', { exception, params });
        return { ok: false, reason: 'System error during stock reservation' };
    }
}

export async function releaseReservedStock(
    supabase: SupabaseClientLike,
    params: ReleaseStockParams
): Promise<ReleaseStockResult> {
    const { productId, variantId, qty, productType, orderId } = params;

    logStockEvent('releaseReservedStock', {
        productId,
        variantId,
        qty,
        productType,
        orderId
    });

    try {
        if (productType === 'digital') {
            logStockEvent('releaseReservedStock digital skip', {
                message: 'Digital product stock not reserved, nothing to release',
                orderId
            });

            return { ok: true, reason: 'Digital stock not reserved' };
        }

        const config = buildMutationConfig(productId, variantId);
        const mutation = await fallbackIncrementStock(supabase, config, qty, 'releaseReservedStock', {
            productId,
            variantId,
            qty,
            orderId
        });

        if (!mutation.ok) {
            return { ok: false, reason: mutation.reason };
        }

        return {
            ok: true,
            released: qty,
            newStock: mutation.newStock
        };
    } catch (exception) {
        logStockEvent('releaseReservedStock exception', { exception, params });
        return { ok: false, reason: 'System error during stock release' };
    }
}

export async function getStockDisplayInfo(
    supabase: SupabaseClientLike,
    params: StockCheckParams
): Promise<{
    display: string;
    isAvailable: boolean;
    total: number;
}> {
    const stockCheck = await checkStockAvailable(supabase, params);

    const noun = params.productType === 'digital' ? 'akun' : 'unit';
    const isAvailable = stockCheck.ok && stockCheck.available > 0;

    return {
        display: isAvailable ? `${stockCheck.available} ${noun} tersedia` : 'Stok habis',
        isAvailable,
        total: stockCheck.available
    };
}
