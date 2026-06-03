import { logger } from '@/lib/logger';
import { Context } from 'telegraf';
import { TelegramBotManager, supabaseServiceRole } from '../..';
import { checkStockAvailable } from '@/lib/stock';

type VariantStockRow = {
    id: string;
    product_id: string;
    name: string;
    price: number;
    is_active: boolean;
};

export const STOK_PER_PAGE = 5;

export async function handleStokCommand(ctx: Context, manager: TelegramBotManager, page: number = 1) {
    try {
        const botId = await manager.getBotId();
        if (!botId) {
            await ctx.reply(' Terjadi kesalahan sistem.');
            return;
        }

        const { data: stores, error: storesError } = await supabaseServiceRole
            .from('stores')
            .select('id, name')
            .eq('bot_id', botId)
            .eq('status', 'active');

        if (storesError || !stores?.length) {
            await ctx.reply(' Belum ada toko yang terhubung dengan bot ini.');
            return;
        }

        const storeIds = stores.map(s => s.id);

        const { data: products, error: productsError } = await supabaseServiceRole
            .from('products')
            .select('id, name, price, product_type, category, stock, available_accounts, status')
            .in('store_id', storeIds)
            .eq('status', 'active')
            .order('category', { ascending: true })
            .order('name', { ascending: true });

        if (productsError || !products?.length) {
            await ctx.reply(' Belum ada produk yang tersedia saat ini.');
            return;
        }

        const totalProducts = products.length;
        const totalPages = Math.ceil(totalProducts / STOK_PER_PAGE);
        page = Math.max(1, Math.min(page, totalPages));
        const startIdx = (page - 1) * STOK_PER_PAGE;
        const pageProducts = products.slice(startIdx, startIdx + STOK_PER_PAGE);

        const pageProductIds = pageProducts.map(p => p.id);
        const { data: allVariants } = await supabaseServiceRole
            .from('product_variants')
            .select('id, product_id, name, price, is_active')
            .in('product_id', pageProductIds)
            .eq('is_active', true)
            .order('price', { ascending: true });

        const variantsByProduct: Record<string, VariantStockRow[]> = {};
        allVariants?.forEach(v => {
            if (!variantsByProduct[v.product_id]) variantsByProduct[v.product_id] = [];
            variantsByProduct[v.product_id].push(v);
        });

        const stockResults: Record<string, { total: number; variants: { name: string; stock: number }[] }> = {};

        await Promise.all(pageProducts.map(async product => {
            const variants = variantsByProduct[product.id];
            const entry: { total: number; variants: { name: string; stock: number }[] } = { total: 0, variants: [] };

            if (variants && variants.length > 0) {
                const variantStocks = await Promise.all(variants.map(async v => {
                    const result = await checkStockAvailable(supabaseServiceRole, {
                        productId: product.id,
                        variantId: v.id,
                        productType: product.product_type
                    });
                    return { name: v.name, stock: result.available };
                }));
                entry.variants = variantStocks;
                entry.total = variantStocks.reduce((sum, v) => sum + v.stock, 0);
            } else {
                const result = await checkStockAvailable(supabaseServiceRole, {
                    productId: product.id,
                    productType: product.product_type
                });
                entry.total = result.available;
            }

            stockResults[product.id] = entry;
        }));

        let pageStock = 0;
        let message = `<blockquote>INFORMASI STOK</blockquote>\n\n`;

        let currentCategory = '';
        pageProducts.forEach(product => {
            if (product.category && product.category !== currentCategory) {
                currentCategory = product.category;
                message += `<b>${currentCategory.toUpperCase()}</b>\n\n`;
            }

            const isDigital = product.product_type === 'digital';
            const noun = isDigital ? 'akun' : 'unit';
            const info = stockResults[product.id];

            message += `<b>${product.name}</b>\n`;

            if (info.variants.length > 0) {
                info.variants.forEach(v => {
                    const status = v.stock > 0 ? `${v.stock} ${noun}` : 'habis';
                    message += `・${v.name}: ${status}\n`;
                });
            } else {
                const status = info.total > 0 ? `${info.total} ${noun}` : 'habis';
                message += `・Stok: ${status}\n`;
            }

            pageStock += info.total;
            message += '\n';
        });

        const timestamp = new Date().toLocaleString('id-ID', {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit'
        });

        message += `<blockquote>${totalProducts} produk (hal ${page}/${totalPages}) | ${pageStock} item di halaman ini\n${timestamp}</blockquote>`;

        const inlineKeyboard: { text: string; callback_data: string }[][] = [];

        if (totalPages > 1) {
            const navRow: { text: string; callback_data: string }[] = [];
            if (page > 1) {
                navRow.push({ text: ' Prev', callback_data: `stok_page_${page - 1}` });
            }
            navRow.push({ text: `${page}/${totalPages}`, callback_data: 'stok_noop' });
            if (page < totalPages) {
                navRow.push({ text: 'Next ', callback_data: `stok_page_${page + 1}` });
            }
            inlineKeyboard.push(navRow);
        }

        inlineKeyboard.push([{ text: ' Refresh', callback_data: `stok_page_${page}` }]);

        const messageOptions: Record<string, unknown> = {
            parse_mode: 'HTML',
            reply_markup: { inline_keyboard: inlineKeyboard }
        };

        if (ctx.callbackQuery?.message) {
            try {
                await ctx.editMessageText(message, messageOptions);
            } catch (editErr) {
                const editErrDesc = editErr && typeof editErr === 'object' && 'description' in editErr
                    ? (editErr as { description?: string }).description
                    : undefined;
                if (editErrDesc?.includes('message is not modified')) {
                    logger.dev('[Bot] /stok refresh: no changes detected');
                } else {
                    await ctx.reply(message, messageOptions);
                }
            }
        } else {
            await ctx.reply(message, messageOptions);
        }
    } catch (error) {
        logger.error('Error in handleStokCommand:', error);
        await ctx.reply(' Gagal memuat informasi stok.');
    }
}
