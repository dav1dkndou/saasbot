import { logger } from '@/lib/logger'
import { Context } from 'telegraf'
import { TelegramBotManager, supabaseServiceRole } from '../..'
import { getStockDisplayInfo } from '@/lib/stock'
import type { DbProduct } from '../../types'

export class ProductDomainCatalog {
  static async handleProductCatalog(ctx: Context, manager: TelegramBotManager) {
    try {
      // Get bot info untuk mendapatkan stores yang terkait
      const botToken = manager.config.token;
      logger.dev('[Bot] Searching for bot with token:', botToken?.substring(0, 10) + '...');

      const { data: allBots, error: botError } = await supabaseServiceRole.from('bots').select('id, name, status').eq('telegram_token', botToken);

      logger.dev('[Bot] Bot query result:', { allBots, botError, count: allBots?.length });

      if (botError || !allBots || allBots.length === 0) {
        logger.error(' [Bot] Bot not found in database:', botError);
        ctx.reply(' Bot tidak ditemukan dalam sistem.');
        return;
      }

      // Use first bot if multiple found
      const botData = allBots[0];

      logger.dev('[Bot] Bot found:', botData);

      // Get stores untuk bot ini
      const { data: stores, error: storesError } = await supabaseServiceRole.from('stores').select('id, name, status').eq('bot_id', botData.id).eq('status', 'active');

      logger.dev('[Bot] Stores query result:', { stores, storesError });

      if (storesError || !stores?.length) {
        logger.error(' [Bot] No stores found for bot:', storesError);
        ctx.reply(' Maaf, belum ada toko yang terhubung dengan bot ini.');
        return;
      }

      const storeIds = stores.map(s => s.id);
      logger.dev('[Bot] Store IDs found:', storeIds);

      // Get products dari stores yang terkait dengan bot
      const { data: products, error: productsError } = await supabaseServiceRole.from('products').select('*').in('store_id', storeIds).eq('status', 'active').limit(10);

      logger.dev('[Bot] Products query result:', {
        products,
        productsError,
        storeIds,
        productCount: products?.length || 0
      });

      if (productsError || !products?.length) {
        logger.error(' [Bot] No products found:', productsError);
        ctx.reply(' Maaf, belum ada produk yang tersedia saat ini.');
        return;
      }

      logger.dev('[Bot] Products found:', products.length);

      let message = ' *KATALOG PRODUK*\n\n';
      message += ` Total: ${products.length} produk tersedia\n\n`;

      // Prefetch stok berbasis varian (agar tampilan akurat)
      const stockInfos: Record<string, { display: string; isAvailable: boolean }> = {};
      await Promise.all(
        products.map(async p => {
          const info = await this.getProductStockInfo(p);
          stockInfos[p.id] = { display: info.display, isAvailable: info.isAvailable };
        })
      );

      // Display all products in unified list (variant-aware)
      products.forEach((product, index) => {
        const categoryEmoji = manager.getCategoryEmoji(product.category || 'general');
        const info = stockInfos[product.id] || { display: manager.getStockDisplay(product), isAvailable: false };

        message += `${index + 1}. ${categoryEmoji} *${product.name}*\n`;
        message += ` Rp ${product.price.toLocaleString('id-ID')}\n`;
        message += ` ${product.description || 'Tidak ada deskripsi'}\n`;
        message += `${info.isAvailable ? '' : ''} ${info.display}\n`;
        if (product.category) {
          message += ` ${product.category}\n`;
        }
        message += '\n';
      });

      message += ' Pilih produk di bawah untuk memesan';

      // Create reply keyboard untuk semua produk dengan status indicator
      const keyboard: string[][] = [];

      products.forEach(product => {
        const categoryEmoji = manager.getCategoryEmoji(product.category || 'general');
        const info = stockInfos[product.id];
        const isAvailable = info ? info.isAvailable : false;
        const statusEmoji = isAvailable ? '' : '(i)';
        const statusText = isAvailable ? 'BELI' : 'INFO';

        const buttonText = `${statusEmoji} ${categoryEmoji} ${product.name} - Rp ${product.price.toLocaleString('id-ID')} (${statusText})`;
        keyboard.push([buttonText]);
      });

      // Add info message about out of stock products
      const availableCount = products.filter(product => stockInfos[product.id]?.isAvailable || false).length;
      const outOfStockCount = products.length - availableCount;

      if (outOfStockCount > 0) {
        message += `\n\n ${availableCount} produk tersedia, ${outOfStockCount} produk habis stok`;
        message += '\n Tombol BELI untuk produk tersedia, (i) INFO untuk produk habis stok';
      }

      // Tambahkan tombol kembali ke menu
      keyboard.push([' Kembali ke Menu']);

      ctx.reply(message, {
        parse_mode: 'Markdown',
        reply_markup: {
          keyboard: keyboard,
          resize_keyboard: true,
          one_time_keyboard: false
        }
      });
    } catch (error) {
      logger.error('Error in handleProductCatalog:', error);
      ctx.reply(' Gagal memuat katalog produk.');
    }
  }

  // Helper variant-aware: informasi stok untuk tampilan & ketersediaan (Updated to use centralized stock utility)
  static async getProductStockInfo(product: DbProduct): Promise<{ display: string; isAvailable: boolean; total: number }> {
    try {
      // Use centralized stock utility for Source of Truth
      logger.dev('[Bot] Getting stock info for product:', product.id, product.name);

      const stockInfo = await getStockDisplayInfo(supabaseServiceRole, {
        productId: product.id,
        productType: product.product_type
        // No variantId - this gets total product stock across all variants
      });

      logger.dev('[Bot] Stock utility result:', stockInfo);

      return {
        display: stockInfo.display,
        isAvailable: stockInfo.isAvailable,
        total: stockInfo.total
      };
    } catch (e) {
      logger.error(' [Bot] getProductStockInfo exception, using fallback:', e);

      // Fallback to old logic if stock utility fails
      const agg = await this.getVariantAggregateStock(product.id);
      if (agg.hasVariants) {
        const total = Math.max(agg.total, 0);
        const isAvailable = total > 0;
        const noun = product.product_type === 'digital' ? 'akun' : 'unit';
        const display = isAvailable ? `${total} ${noun} tersedia` : 'Stok habis';
        return { display, isAvailable, total };
      }

      // Final fallback to product fields
      const isDigital = product.product_type === 'digital';
      const total = isDigital ? product.available_accounts || 0 : product.stock || 0;
      const isAvailable = total > 0;
      const display = isAvailable ? `${total} ${isDigital ? 'akun' : 'unit'} tersedia` : 'Stok habis';
      return { display, isAvailable, total };
    }
  }

  // Helper variant-aware: agregasi stok varian untuk sebuah produk
  static async getVariantAggregateStock(productId: string): Promise<{ hasVariants: boolean; total: number }> {
    try {
      const { data: variants, error } = await supabaseServiceRole.from('product_variants').select('stock_quantity').eq('product_id', productId).eq('is_active', true);

      if (error) {
        logger.error(' [Bot] Error fetching variant stock:', error);
        return { hasVariants: false, total: 0 };
      }
      if (!variants || variants.length === 0) {
        return { hasVariants: false, total: 0 };
      }
      const total = variants.reduce((sum: number, v: { stock_quantity?: number }) => sum + (v.stock_quantity || 0), 0);
      return { hasVariants: true, total };
    } catch (e) {
      logger.error(' [Bot] getVariantAggregateStock exception:', e);
      return { hasVariants: false, total: 0 };
    }
  }
}
