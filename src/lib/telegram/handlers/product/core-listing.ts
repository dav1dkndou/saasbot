import { logger } from '@/lib/logger'
import { Context } from 'telegraf'
import { TelegramBotManager, supabaseServiceRole } from '../..'
import { UserHandler } from '../user.handler'
import type { InlineKeyboard, InlineKeyboardRow, DbProduct, VariantsByProductMap, ProductMap } from '../../types'

export class ProductDomainListing {
  static async handleProductCategories(ctx: Context, manager: TelegramBotManager) {
    try {
      logger.dev(' [Bot] Showing product categories');

      // Get bot info untuk mendapatkan stores yang terkait
      const botToken = manager.config.token;
      const { data: allBots, error: botError } = await supabaseServiceRole.from('bots').select('id, name, status').eq('telegram_token', botToken);

      if (botError || !allBots || allBots.length === 0) {
        logger.error(' [Bot] Bot not found in database:', botError);
        const keyboardMarkup = await manager.getStandardKeyboard(ctx);
        ctx.reply(' Bot tidak ditemukan dalam sistem.', {
          reply_markup: keyboardMarkup
        });
        return;
      }

      const bot = allBots[0];

      // Get stores yang terkait dengan bot ini
      const { data: stores, error: storeError } = await supabaseServiceRole.from('stores').select('id, name').eq('bot_id', bot.id).eq('status', 'active');

      if (storeError || !stores || stores.length === 0) {
        logger.error(' [Bot] No stores found:', storeError);
        const keyboardMarkup = await manager.getStandardKeyboard(ctx);
        ctx.reply(' Tidak ada toko yang tersedia.', {
          reply_markup: keyboardMarkup
        });
        return;
      }

      const storeIds = stores.map(store => store.id);

      // Get unique categories dari products
      const { data: products, error: productError } = await supabaseServiceRole.from('products').select('category').in('store_id', storeIds).eq('status', 'active');

      logger.dev(' [Bot] Raw products data:', products);
      logger.dev('[Bot] Store IDs searched:', storeIds);

      if (productError) {
        logger.error(' [Bot] Error fetching products:', productError);
        const keyboardMarkup = await manager.getStandardKeyboard(ctx);
        ctx.reply(' Gagal memuat kategori produk.', {
          reply_markup: keyboardMarkup
        });
        return;
      }

      // Extract unique categories
      const categories = [...new Set(products.map(p => p.category).filter(Boolean))];

      logger.dev('[Bot] Categories found:', categories);

      if (categories.length === 0) {
        const keyboardMarkup = await manager.getStandardKeyboard(ctx);
        ctx.reply(' Belum ada kategori produk yang tersedia.', {
          reply_markup: keyboardMarkup
        });
        return;
      }

      const message = `*PILIH KATEGORI PRODUK*\n\n` + `Pilih salah satu kategori di bawah untuk melihat daftar produk lengkap sesuai kebutuhan Anda:`;

      // Create inline keyboard untuk categories (2 kolom) - clean tanpa icon
      const inlineKeyboard: InlineKeyboard = [];
      for (let i = 0; i < categories.length; i += 2) {
        const row: InlineKeyboardRow = [];

        // Kategori pertama di baris
        const category1 = categories[i];
        row.push({
          text: category1,
          callback_data: `category_${category1}`
        });

        // Kategori kedua di baris (jika ada)
        if (i + 1 < categories.length) {
          const category2 = categories[i + 1];
          row.push({
            text: category2,
            callback_data: `category_${category2}`
          });
        }

        inlineKeyboard.push(row);
      }

      // Tambahkan tombol "Lihat Semua Produk"
      inlineKeyboard.push([
        {
          text: 'Lihat Semua Produk',
          callback_data: 'category_all'
        }
      ]);

      logger.dev(' [Bot] Inline keyboard created:', JSON.stringify(inlineKeyboard, null, 2));

      // Send message with inline keyboard only
      try {
        logger.dev('[Bot] Sending message with inline keyboard...');
        await ctx.reply(message, {
          parse_mode: 'Markdown',
          reply_markup: {
            inline_keyboard: inlineKeyboard
          }
        });
        logger.dev('[Bot] Message with inline keyboard sent successfully!');
      } catch (error) {
        logger.error(' [Bot] Error sending inline keyboard message:', error);
        // Fallback: send message without inline keyboard
        await ctx.reply(message, { parse_mode: 'Markdown' });
      }
    } catch (error) {
      logger.error('Error in handleProductCategories:', error);
      const keyboardMarkup = await manager.getStandardKeyboard(ctx);
      ctx.reply(' Gagal memuat kategori produk.', {
        reply_markup: keyboardMarkup
      });
    }
  }

  // Handler untuk menampilkan kategori produk (EDIT MODE)
  static async handleProductCategoriesEdit(ctx: Context, manager: TelegramBotManager) {
    try {
      logger.dev(' [Bot] Showing product categories (EDIT MODE)');

      // Get bot info untuk mendapatkan stores yang terkait
      const botToken = manager.config.token;
      const { data: allBots, error: botError } = await supabaseServiceRole.from('bots').select('id, name, status').eq('telegram_token', botToken);

      if (botError || !allBots || allBots.length === 0) {
        logger.error(' [Bot] Bot not found in database:', botError);
        await ctx.reply(' Bot tidak ditemukan dalam sistem.');
        return;
      }

      const bot = allBots[0];

      // Get stores yang terkait dengan bot ini
      const { data: stores, error: storeError } = await supabaseServiceRole.from('stores').select('id, name').eq('bot_id', bot.id).eq('status', 'active');

      if (storeError || !stores || stores.length === 0) {
        logger.error(' [Bot] No stores found:', storeError);
        await ctx.reply(' Tidak ada toko yang tersedia.');
        return;
      }

      const storeIds = stores.map(store => store.id);

      // Get unique categories dari products
      const { data: products, error: productError } = await supabaseServiceRole.from('products').select('category').in('store_id', storeIds).eq('status', 'active');

      if (productError) {
        logger.error(' [Bot] Error fetching products:', productError);
        await ctx.reply(' Gagal memuat kategori produk.');
        return;
      }

      // Extract unique categories
      const categories = [...new Set(products.map(p => p.category).filter(Boolean))];

      if (categories.length === 0) {
        await ctx.reply(' Belum ada kategori produk yang tersedia.');
        return;
      }

      const message = `*PILIH KATEGORI PRODUK*\n\n` + `Pilih salah satu kategori di bawah untuk melihat daftar produk lengkap sesuai kebutuhan Anda:`;

      // Create inline keyboard untuk categories (2 kolom)
      const inlineKeyboard: InlineKeyboard = [];
      for (let i = 0; i < categories.length; i += 2) {
        const row: InlineKeyboardRow = [];

        const category1 = categories[i];
        row.push({
          text: category1,
          callback_data: `category_${category1}`
        });

        if (i + 1 < categories.length) {
          const category2 = categories[i + 1];
          row.push({
            text: category2,
            callback_data: `category_${category2}`
          });
        }

        inlineKeyboard.push(row);
      }

      // Tambahkan tombol "Lihat Semua Produk"
      inlineKeyboard.push([
        {
          text: 'Lihat Semua Produk',
          callback_data: 'category_all'
        }
      ]);

      // EDIT existing message
      try {
        await ctx.editMessageText(message, {
          parse_mode: 'Markdown',
          reply_markup: {
            inline_keyboard: inlineKeyboard
          }
        });
      } catch (editError) {
        logger.error(' [Bot] Failed to edit message, sending new one:', editError);
        await ctx.reply(message, {
          parse_mode: 'Markdown',
          reply_markup: {
            inline_keyboard: inlineKeyboard
          }
        });
      }
    } catch (error) {
      logger.error('Error in handleProductCategoriesEdit:', error);
      ctx.reply(' Gagal memuat kategori produk.');
    }
  }

  // Handler untuk menampilkan produk berdasarkan kategori (EDIT MODE)
  static async handleProductsByCategoryEdit(ctx: Context, category: string, page: number = 1, manager: TelegramBotManager) {
    try {
      logger.dev('[Bot] Showing products for category (EDIT MODE):', category, 'page:', page);

      // Get bot info untuk mendapatkan stores yang terkait
      const botToken = manager.config.token;
      const { data: allBots, error: botError } = await supabaseServiceRole.from('bots').select('id, name, status').eq('telegram_token', botToken);

      if (botError || !allBots || allBots.length === 0) {
        logger.error(' [Bot] Bot not found in database:', botError);
        await ctx.reply(' Bot tidak ditemukan dalam sistem.');
        return;
      }

      const bot = allBots[0];

      // Get stores yang terkait dengan bot ini
      const { data: stores, error: storeError } = await supabaseServiceRole.from('stores').select('id, name').eq('bot_id', bot.id).eq('status', 'active');

      if (storeError || !stores || stores.length === 0) {
        logger.error(' [Bot] No stores found:', storeError);
        await ctx.reply(' Tidak ada toko yang tersedia.');
        return;
      }

      const storeIds = stores.map(store => store.id);

      // Check cache first
      const cacheKey = `${bot.id}_category_${category}`;
      let products = manager.getCachedProducts(cacheKey);

      if (!products) {
        // Get products untuk kategori ini
        const { data: productsData, error: productError } = await supabaseServiceRole.from('products').select('*').in('store_id', storeIds).eq('category', category).eq('status', 'active').order('name');

        if (productError) {
          logger.error(' [Bot] Error fetching products:', productError);
          await ctx.reply(' Gagal memuat produk.');
          return;
        }

        products = productsData || [];
        manager.setCachedProducts(cacheKey, products);
      }

      if (!products || products.length === 0) {
        await ctx.reply(` Tidak ada produk dalam kategori "${category}".`);
        return;
      }

      // Pagination logic - 10 products per page
      const productsPerPage = 10;
      const totalPages = Math.ceil(products.length / productsPerPage);
      const actualCurrentPage = Math.max(1, Math.min(page, totalPages));
      const startIndex = (actualCurrentPage - 1) * productsPerPage;
      const endIndex = startIndex + productsPerPage;
      const paginatedProducts = products.slice(startIndex, endIndex);

      // Store pagination state
      const telegramUserId = ctx.from?.id;
      if (telegramUserId) {
        manager.productPaginationState.set(telegramUserId, { category, page: actualCurrentPage });
      }

      // BATCH QUERY: Get all variants for paginated products
      const productIds = paginatedProducts.map(p => p.id);

      // Check for incomplete cache (missing required fields) and force reload
      const incompleteCache = productIds.filter(id => {
        const cached = manager.getCachedVariants(id);
        if (!cached || cached.length === 0) return true;
        // Check if first variant has ALL required fields
        const firstVariant = cached[0];
        return !firstVariant.id || !firstVariant.price || !firstVariant.name;
      });

      const uncachedProductIds = incompleteCache.length > 0 ? incompleteCache : productIds.filter(id => !manager.getCachedVariants(id));

      if (uncachedProductIds.length > 0) {
        if (incompleteCache.length > 0) {
          logger.dev(`[Bot] Reloading incomplete cache for ${uncachedProductIds.length} products...`);
        } else {
          logger.dev(`[Bot] Batch loading variants for ${uncachedProductIds.length} products...`);
        }
        try {
          const { data: allVariants } = await supabaseServiceRole.from('product_variants').select('*').in('product_id', uncachedProductIds).eq('is_active', true);

          const variantsByProduct: VariantsByProductMap = {};
          allVariants?.forEach(v => {
            if (!variantsByProduct[v.product_id]) {
              variantsByProduct[v.product_id] = [];
            }
            variantsByProduct[v.product_id].push(v);
          });

          uncachedProductIds.forEach(productId => {
            const variants = variantsByProduct[productId] || [];
            manager.setCachedVariants(productId, variants);
          });

          logger.dev(`[Bot] Cached variants for ${uncachedProductIds.length} products`);
        } catch (e) {
          logger.error(' [Bot] Failed to batch load variants:', e);
        }
      }

      // BATCH QUERY: Get available accounts for digital products
      const digitalProducts = paginatedProducts.filter(p => p.product_type === 'digital');
      if (digitalProducts.length > 0) {
        logger.dev(`[Bot] Batch loading available accounts for ${digitalProducts.length} digital products...`);
        try {
          const variantIds: string[] = [];
          digitalProducts.forEach(product => {
            const variants = manager.getCachedVariants(product.id) || [];
            variants.forEach(v => variantIds.push(v.id));
          });

          if (variantIds.length > 0) {
            const { data: availableAccounts } = await supabaseServiceRole.from('product_accounts').select('variant_id').in('variant_id', variantIds).eq('status', 'available').or(`expired_date.is.null,expired_date.gt.${new Date().toISOString()}`);

            const accountCountByVariant: { [variantId: string]: number } = {};
            availableAccounts?.forEach(acc => {
              accountCountByVariant[acc.variant_id] = (accountCountByVariant[acc.variant_id] || 0) + 1;
            });

            digitalProducts.forEach(product => {
              const variants = manager.getCachedVariants(product.id) || [];
              variants.forEach(v => {
                v.available_account_count = accountCountByVariant[v.id] || 0;
              });
              manager.setCachedVariants(product.id, variants);
            });

            logger.dev(`[Bot] Loaded available accounts for ${digitalProducts.length} digital products`);
          }
        } catch (e) {
          logger.error(' [Bot] Failed to batch load available accounts:', e);
        }
      }

      // Format message
      let message = `<blockquote>LIST PRODUK</blockquote>\n\n`;
      message += `<blockquote>${category.toUpperCase()}</blockquote>\n`;
      message += `(page ${actualCurrentPage}/${totalPages}):\n\n`;

      // Display produk dengan info stok (paginated)
      for (let idx = 0; idx < paginatedProducts.length; idx++) {
        const product = paginatedProducts[idx];
        const actualIndex = startIndex + idx + 1;

        // Get total stock dari cache (already loaded in batch)
        let totalStock = 0;
        const cachedVariants = manager.getCachedVariants(product.id) || [];

        if (cachedVariants.length > 0) {
          if (product.product_type === 'digital') {
            // For digital: count available accounts
            totalStock = cachedVariants.reduce((sum, v) => sum + (v.available_account_count || 0), 0);
          } else {
            // For physical: use stock_quantity
            totalStock = cachedVariants.reduce((sum, v) => sum + (v.stock_quantity || 0), 0);
          }
        }
        const stockDisplay = totalStock === 0 ? `<code>${totalStock} Stok</code>` : `<code>${totalStock} Stok</code>`;
        message += `[${actualIndex}] <b>${product.name}</b> - ${stockDisplay}\n`;
      }

      // Store product mapping (for ALL products, not just current page)
      if (telegramUserId) {
        const productMap: ProductMap = {};
        products.forEach((product, index) => {
          productMap[String(index + 1)] = product;
        });

        if (!manager.productMappings) {
          manager.productMappings = new Map();
        }
        manager.productMappings.set(telegramUserId, productMap);
      }

      // Create inline keyboard for current page products
      const inlineKeyboard: InlineKeyboard = [];
      const productNumbers = paginatedProducts.map((_, idx) => String(startIndex + idx + 1));

      // Add product number buttons (5 per row)
      for (let i = 0; i < productNumbers.length; i += 5) {
        const row = productNumbers.slice(i, i + 5).map(num => ({
          text: num,
          callback_data: `product_${num}`
        }));
        inlineKeyboard.push(row);
      }

      // Add pagination buttons if needed
      if (totalPages > 1) {
        const paginationRow: InlineKeyboardRow = [];

        if (actualCurrentPage > 1) {
          paginationRow.push({
            text: 'Sebelumnya',
            callback_data: `catpage_${category}_${actualCurrentPage - 1}`
          });
        }

        paginationRow.push({
          text: `${actualCurrentPage}/${totalPages}`,
          callback_data: 'page_info'
        });

        if (actualCurrentPage < totalPages) {
          paginationRow.push({
            text: 'Selanjutnya',
            callback_data: `catpage_${category}_${actualCurrentPage + 1}`
          });
        }

        inlineKeyboard.push(paginationRow);
      }

      // Add navigation buttons
      inlineKeyboard.push([
        {
          text: 'Pilih Kategori',
          callback_data: 'back_to_categories'
        },
        {
          text: 'Lihat Semua',
          callback_data: 'category_all'
        }
      ]);

      // EDIT existing message
      try {
        await ctx.editMessageText(message, {
          parse_mode: 'HTML',
          reply_markup: {
            inline_keyboard: inlineKeyboard
          }
        });
      } catch (editError) {
        logger.error(' [Bot] Failed to edit message, sending new one:', editError);
        await ctx.reply(message, {
          parse_mode: 'HTML',
          reply_markup: {
            inline_keyboard: inlineKeyboard
          }
        });
      }
    } catch (error) {
      logger.error('Error in handleProductsByCategoryEdit:', error);
      ctx.reply(' Gagal memuat produk kategori.');
    }
  }

  // Handler untuk menampilkan produk berdasarkan kategori
  static async handleProductsByCategory(ctx: Context, category: string, manager: TelegramBotManager) {
    try {
      logger.dev('[Bot] Showing products for category:', category);

      // Get bot info untuk mendapatkan stores yang terkait
      const botToken = manager.config.token;
      const { data: allBots, error: botError } = await supabaseServiceRole.from('bots').select('id, name, status').eq('telegram_token', botToken);

      if (botError || !allBots || allBots.length === 0) {
        logger.error(' [Bot] Bot not found in database:', botError);
        const keyboardMarkup = await manager.getStandardKeyboard(ctx);
        ctx.reply(' Bot tidak ditemukan dalam sistem.', {
          reply_markup: keyboardMarkup
        });
        return;
      }

      const bot = allBots[0];

      // Get stores yang terkait dengan bot ini
      const { data: stores, error: storeError } = await supabaseServiceRole.from('stores').select('id, name').eq('bot_id', bot.id).eq('status', 'active');

      if (storeError || !stores || stores.length === 0) {
        logger.error(' [Bot] No stores found:', storeError);
        const keyboardMarkup = await manager.getStandardKeyboard(ctx);
        ctx.reply(' Tidak ada toko yang tersedia.', {
          reply_markup: keyboardMarkup
        });
        return;
      }

      const storeIds = stores.map(store => store.id);

      // Check cache first
      const cacheKey = `${bot.id}_category_${category}`;
      let products = manager.getCachedProducts(cacheKey);

      if (!products) {
        // Get products untuk kategori ini
        const { data: productsData, error: productError } = await supabaseServiceRole.from('products').select('*').in('store_id', storeIds).eq('category', category).eq('status', 'active').order('name');

        if (productError) {
          logger.error(' [Bot] Error fetching products:', productError);
          const keyboardMarkup = await manager.getStandardKeyboard(ctx);
          ctx.reply(' Gagal memuat produk.', {
            reply_markup: keyboardMarkup
          });
          return;
        }

        products = productsData || [];
        manager.setCachedProducts(cacheKey, products);
      }

      if (!products || products.length === 0) {
        const keyboardMarkup = await manager.getStandardKeyboard(ctx);
        ctx.reply(` Tidak ada produk dalam kategori "${category}".`, {
          reply_markup: keyboardMarkup
        });
        return;
      }

      // Pagination logic
      const actualCurrentPage = 1;
      const totalPages = 1;

      // Format message dengan styling reference bot
      let message = `LIST PRODUK\n\n`;
      message += `<blockquote>${category.toUpperCase()}</blockquote>\n`;
      message += `(page ${actualCurrentPage}/${totalPages}):\n\n`;

      // BATCH QUERY: Get all variants for products in one query
      const productIds = products.map(p => p.id);
      const uncachedProductIds = productIds.filter(id => !manager.getCachedVariants(id));

      if (uncachedProductIds.length > 0) {
        logger.dev(`[Bot] Batch loading variants for ${uncachedProductIds.length} products...`);
        try {
          const { data: allVariants } = await supabaseServiceRole.from('product_variants').select('*').in('product_id', uncachedProductIds).eq('is_active', true);

          // Group variants by product_id and cache them
          const variantsByProduct: VariantsByProductMap = {};
          allVariants?.forEach(v => {
            if (!variantsByProduct[v.product_id]) {
              variantsByProduct[v.product_id] = [];
            }
            variantsByProduct[v.product_id].push(v);
          });

          // Cache each product's variants
          uncachedProductIds.forEach(productId => {
            const variants = variantsByProduct[productId] || [];
            manager.setCachedVariants(productId, variants);
          });

          logger.dev(`[Bot] Cached variants for ${uncachedProductIds.length} products`);
        } catch (e) {
          logger.error(' [Bot] Failed to batch load variants:', e);
        }
      }

      // BATCH QUERY: Get available accounts for digital products
      const digitalProducts = products.filter(p => p.product_type === 'digital');
      if (digitalProducts.length > 0) {
        logger.dev(`[Bot] Batch loading available accounts for ${digitalProducts.length} digital products...`);
        try {
          // Get all variant IDs for digital products
          const variantIds: string[] = [];
          digitalProducts.forEach(product => {
            const variants = manager.getCachedVariants(product.id) || [];
            variants.forEach(v => variantIds.push(v.id));
          });

          if (variantIds.length > 0) {
            const { data: availableAccounts } = await supabaseServiceRole.from('product_accounts').select('variant_id').in('variant_id', variantIds).eq('status', 'available').or(`expired_date.is.null,expired_date.gt.${new Date().toISOString()}`);

            const accountCountByVariant: { [variantId: string]: number } = {};
            availableAccounts?.forEach(acc => {
              accountCountByVariant[acc.variant_id] = (accountCountByVariant[acc.variant_id] || 0) + 1;
            });

            digitalProducts.forEach(product => {
              const variants = manager.getCachedVariants(product.id) || [];
              variants.forEach(v => {
                v.available_account_count = accountCountByVariant[v.id] || 0;
              });
              manager.setCachedVariants(product.id, variants);
            });

            logger.dev(`[Bot] Loaded available accounts for ${digitalProducts.length} digital products`);
          }
        } catch (e) {
          logger.error(' [Bot] Failed to batch load available accounts:', e);
        }
      }

      // Display produk dengan format reference bot dan info stok
      for (let index = 0; index < products.length; index++) {
        const product = products[index];

        // Get total stock dari cache (already loaded in batch)
        let totalStock = 0;
        const cachedVariants = manager.getCachedVariants(product.id) || [];

        if (cachedVariants.length > 0) {
          if (product.product_type === 'digital') {
            // For digital: count available accounts
            totalStock = cachedVariants.reduce((sum, v) => sum + (v.available_account_count || 0), 0);
          } else {
            // For physical: use stock_quantity
            totalStock = cachedVariants.reduce((sum, v) => sum + (v.stock_quantity || 0), 0);
          }
        }

        const stockDisplay = totalStock === 0 ? `<code>${totalStock} Stok</code>` : `<code>${totalStock} Stok</code>`;
        message += `[${index + 1}] ${product.name} - ${stockDisplay}\n`;
      }

      // Store product mapping untuk nomor selection
      const telegramUserId = ctx.from?.id;
      if (telegramUserId) {
        // Create product mapping untuk nomor selection (store the product object directly)
        const productMap: ProductMap = {};
        products.forEach((product, index) => {
          productMap[String(index + 1)] = product;
        });

        // Store in context (simulate context.user_data)
        if (!manager.productMappings) {
          manager.productMappings = new Map();
        }
        manager.productMappings.set(telegramUserId, productMap);
      }

      // Create inline keyboard untuk nomor produk
      const inlineKeyboard: InlineKeyboard = [];
      const productNumbers = products.map((_, index) => String(index + 1));

      // Add product number buttons (5 per row untuk inline keyboard)
      for (let i = 0; i < productNumbers.length; i += 5) {
        const row = productNumbers.slice(i, i + 5).map(num => ({
          text: num,
          callback_data: `product_${num}`
        }));
        inlineKeyboard.push(row);
      }

      // Add navigation buttons
      inlineKeyboard.push([
        {
          text: 'Kembali',
          callback_data: 'back_to_categories'
        },
        {
          text: 'Lihat Semua',
          callback_data: 'category_all'
        }
      ]);

      // Get standard keyboard (no longer shows product numbers)
      const _keyboardMarkup = await manager.getStandardKeyboard(ctx);

      // Edit loading message to "Done!" first
      try {
        if (ctx.callbackQuery?.message) {
          await ctx.editMessageText(' Done!', {
            parse_mode: 'HTML'
          });
        }
      } catch (_editError) {
        logger.dev('Could not edit message for Done!, proceeding...');
      }

      // Then send new message with product list and inline keyboard
      await ctx.reply(message, {
        parse_mode: 'HTML',
        reply_markup: {
          inline_keyboard: inlineKeyboard
        }
      });
    } catch (error) {
      logger.error('Error in handleProductsByCategory:', error);
      const keyboardMarkup = await manager.getStandardKeyboard(ctx);
      ctx.reply(' Gagal memuat produk kategori.', {
        reply_markup: keyboardMarkup
      });
    }
  }

  // Handler untuk menampilkan semua produk
  static async handleAllProducts(ctx: Context, isFromCallback: boolean = false, page: number = 1, manager: TelegramBotManager) {
    try {
      logger.dev('[Bot] Showing all products, page:', page);

      let loadingMessage: { message_id: number } | null = null;

      // Jika dipanggil dari callback, message sudah ada loading state
      // Jika dipanggil dari text, kirim loading message baru
      if (!isFromCallback) {
        // Send loading message first
        loadingMessage = await ctx.reply(' Loading produk...');
        logger.dev('[Bot] Loading message sent:', loadingMessage?.message_id);
      } else {
        // Untuk callback, gunakan message yang sudah ada
        loadingMessage = ctx.callbackQuery?.message ? { message_id: ctx.callbackQuery.message.message_id } : null;
        logger.dev('[Bot] Using existing callback message:', loadingMessage?.message_id);
      }

      // Get bot info untuk mendapatkan stores yang terkait
      const botToken = manager.config.token;
      const { data: allBots, error: botError } = await supabaseServiceRole.from('bots').select('id, name, status').eq('telegram_token', botToken);

      if (botError || !allBots || allBots.length === 0) {
        logger.error(' [Bot] Bot not found in database:', botError);
        // Edit loading message to error
        if (loadingMessage) {
          await ctx.telegram.editMessageText(ctx.chat?.id, loadingMessage.message_id, undefined, ' Bot tidak ditemukan dalam sistem.');
        }
        return;
      }

      const bot = allBots[0];
      const telegramUserId = ctx.from?.id;

      // OPTIMIZATION: Run independent operations in parallel
      // - Stores/Products query (sequential dependency)
      // - Balance check (independent)
      // - Keyboard generation (independent)

      // Start balance check early (doesn't depend on stores/products)
      const balancePromise = telegramUserId
        ? UserHandler.checkCustomerBalance(telegramUserId, manager).catch(err => {
          logger.error('Error getting balance for keyboard:', err);
          return { success: false, balance: 0 };
        })
        : Promise.resolve({ success: false, balance: 0 });

      // Start keyboard generation early (doesn't depend on stores/products)
      const keyboardPromise = manager.getStandardKeyboard(ctx);

      // Get stores yang terkait dengan bot ini
      const { data: stores, error: storeError } = await supabaseServiceRole.from('stores').select('id, name').eq('bot_id', bot.id).eq('status', 'active');

      if (storeError || !stores || stores.length === 0) {
        logger.error(' [Bot] No stores found:', storeError);
        // Edit loading message to error
        if (loadingMessage) {
          await ctx.telegram.editMessageText(ctx.chat?.id, loadingMessage.message_id, undefined, ' Tidak ada toko yang tersedia.');
        }
        return;
      }

      const storeIds = stores.map(store => store.id);

      // Check cache first
      const cacheKey = `${bot.id}_all_products`;
      let products = manager.getCachedProducts(cacheKey);

      if (!products) {
        // Get semua products (tanpa filter kategori)
        const { data: productsData, error: productError } = await supabaseServiceRole.from('products').select('*').in('store_id', storeIds).eq('status', 'active').order('category, name');

        if (productError) {
          logger.error(' [Bot] Error fetching products:', productError);
          // Edit loading message to error
          if (loadingMessage) {
            await ctx.telegram.editMessageText(ctx.chat?.id, loadingMessage.message_id, undefined, ' Gagal memuat produk.');
          }
          return;
        }

        products = productsData || [];
        manager.setCachedProducts(cacheKey, products);
      }

      if (!products || products.length === 0) {
        // Edit loading message to no products
        if (loadingMessage) {
          await ctx.telegram.editMessageText(ctx.chat?.id, loadingMessage.message_id, undefined, ' Tidak ada produk yang tersedia.');
        }
        return;
      }

      // OPTIMIZATION: Await parallel operations here (after products are loaded)
      const [balanceResult, _standardKeyboard] = await Promise.all([balancePromise, keyboardPromise]);
      const _saldo = balanceResult.success ? balanceResult.balance : 0;

      // Store product mapping untuk nomor selection
      if (telegramUserId) {
        // Create product mapping untuk nomor selection (store the product object directly)
        const productMap: ProductMap = {};
        products.forEach((product, index) => {
          productMap[String(index + 1)] = product;
        });

        // Store in context (simulate context.user_data)
        if (!manager.productMappings) {
          manager.productMappings = new Map();
        }
        manager.productMappings.set(telegramUserId, productMap);
      }

      logger.dev('[Bot] Building message for all products...');

      // Group products by category for better display
      const productsByCategory: Record<string, DbProduct[]> = {};
      products.forEach(product => {
        const category = product.category || 'Lainnya';
        if (!productsByCategory[category]) {
          productsByCategory[category] = [];
        }
        productsByCategory[category].push(product);
      });

      logger.dev(' [Bot] Products grouped by category:', Object.keys(productsByCategory));

      // Option B Pagination: 10 products per page, finish category first
      const productsPerPage = 10;
      const totalProducts = products.length;
      const totalPages = Math.ceil(totalProducts / productsPerPage);
      const actualCurrentPage = Math.max(1, Math.min(page, totalPages));
      const startIndex = (actualCurrentPage - 1) * productsPerPage;
      const endIndex = startIndex + productsPerPage;

      logger.dev(`[Bot] Pagination info: ${totalProducts} products, ${totalPages} pages, current page: ${actualCurrentPage}`);

      // Get paginated products (flat list)
      const paginatedProducts = products.slice(startIndex, endIndex);
      logger.dev(`[Bot] Showing products ${startIndex + 1}-${Math.min(endIndex, totalProducts)} (${paginatedProducts.length} items)`);

      // BATCH QUERY: Get all variants for paginated products in one query
      const productIds = paginatedProducts.map(p => p.id);

      // Check for incomplete cache or missing cache
      // FIX: Don't treat empty array as incomplete. Empty array means product has no variants.
      const uncachedProductIds = productIds.filter(id => {
        const cached = manager.getCachedVariants(id);

        // If not in cache at all, need fetch
        if (cached === null) return true;

        // If cached but has items, check if items are complete (have required fields)
        if (cached.length > 0) {
          const firstVariant = cached[0];
          // If missing crucial fields, force reload
          if (!firstVariant.id || !firstVariant.price || !firstVariant.name) return true;
        }

        // If cached is empty array [], it is valid (no variants), so don't reload
        return false;
      });

      if (uncachedProductIds.length > 0) {
        logger.dev(`[Bot] Batch loading/reloading variants for ${uncachedProductIds.length} products...`);
        try {
          const { data: allVariants } = await supabaseServiceRole.from('product_variants').select('*').in('product_id', uncachedProductIds).eq('is_active', true);

          // Group variants by product_id and cache them
          const variantsByProduct: VariantsByProductMap = {};
          allVariants?.forEach(v => {
            if (!variantsByProduct[v.product_id]) {
              variantsByProduct[v.product_id] = [];
            }
            variantsByProduct[v.product_id].push(v);
          });

          // Cache each product's variants (force overwrite)
          uncachedProductIds.forEach(productId => {
            const variants = variantsByProduct[productId] || [];
            manager.setCachedVariants(productId, variants);
          });

          logger.dev(`[Bot] Cached variants for ${uncachedProductIds.length} products`);
        } catch (e) {
          logger.error(' [Bot] Failed to batch load variants:', e);
        }
      } else {
        logger.dev(`[Bot] All variants already cached`);
      }

      // BATCH QUERY: Get available accounts count for DIGITAL products
      const digitalProducts = paginatedProducts.filter(p => p.product_type === 'digital');
      if (digitalProducts.length > 0) {
        logger.dev(`[Bot] Batch loading available accounts for ${digitalProducts.length} digital products...`);
        try {
          // Get all variant IDs for digital products
          const variantIds: string[] = [];
          digitalProducts.forEach(product => {
            const variants = manager.getCachedVariants(product.id) || [];
            variants.forEach(v => variantIds.push(v.id));
          });

          if (variantIds.length > 0) {
            // Batch query available accounts
            const { data: availableAccounts } = await supabaseServiceRole.from('product_accounts').select('variant_id').in('variant_id', variantIds).eq('status', 'available').or(`expired_date.is.null,expired_date.gt.${new Date().toISOString()}`);

            // Count by variant_id
            const accountCountByVariant: { [variantId: string]: number } = {};
            availableAccounts?.forEach(acc => {
              accountCountByVariant[acc.variant_id] = (accountCountByVariant[acc.variant_id] || 0) + 1;
            });

            // Update cached variants with account count
            digitalProducts.forEach(product => {
              const variants = manager.getCachedVariants(product.id) || [];
              variants.forEach(v => {
                v.available_account_count = accountCountByVariant[v.id] || 0;
              });
              manager.setCachedVariants(product.id, variants);
            });

            logger.dev(`[Bot] Loaded available accounts for ${digitalProducts.length} digital products`);
          }
        } catch (e) {
          logger.error(' [Bot] Failed to batch load available accounts:', e);
        }
      }

      const now = new Date();
      const timeString = now.toLocaleTimeString('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        timeZone: 'Asia/Jakarta'
      });

      // Group paginated products by category
      const paginatedByCategory: Record<string, DbProduct[]> = {};
      paginatedProducts.forEach(product => {
        const category = product.category || 'Lainnya';
        if (!paginatedByCategory[category]) {
          paginatedByCategory[category] = [];
        }
        paginatedByCategory[category].push(product);
      });

      let message = `<blockquote>SEMUA PRODUK</blockquote>\n`;
      message += `(page ${actualCurrentPage}/${totalPages}):\n\n`;

      // Display produk dengan format reference bot, grouped by category dan info stok
      let productIndex = startIndex + 1;

      for (const category of Object.keys(paginatedByCategory)) {
        const _categoryAllProducts = productsByCategory[category];
        const categoryPaginatedProducts = paginatedByCategory[category];

        // Show category header
        message += `<blockquote>${category}:</blockquote>\n`;

        for (const product of categoryPaginatedProducts) {
          // Get total stock dari cache (already loaded in batch)
          let totalStock = 0;
          const cachedVariants = manager.getCachedVariants(product.id) || [];

          if (cachedVariants.length > 0) {
            if (product.product_type === 'digital') {
              // For digital: count available accounts
              totalStock = cachedVariants.reduce((sum, v) => sum + (v.available_account_count || 0), 0);
            } else {
              // For physical: use stock_quantity
              totalStock = cachedVariants.reduce((sum, v) => sum + (v.stock_quantity || 0), 0);
            }
          }

          const stockDisplay = totalStock === 0 ? `<code>${totalStock} Stok</code>` : `<code>${totalStock} Stok</code>`;
          message += `[${productIndex}] <b>${product.name}</b> - ${stockDisplay}\n`;
          productIndex++;
        }

        message += `\n`;
      }

      // Add refresh timestamp at the end (outside category loop)
      message += `╰ Refresh at ${timeString} WIB\n`;

      // Create inline keyboard untuk nomor produk (only current page)
      const inlineKeyboard: InlineKeyboard = [];
      const productNumbers = paginatedProducts.map((_, idx) => String(startIndex + idx + 1));

      // Add product number buttons (5 per row untuk inline keyboard)
      for (let i = 0; i < productNumbers.length; i += 5) {
        const row = productNumbers.slice(i, i + 5).map(num => ({
          text: num,
          callback_data: `product_${num}`
        }));
        inlineKeyboard.push(row);
      }

      // Add pagination buttons if needed
      if (totalPages > 1) {
        const paginationRow: InlineKeyboardRow = [];

        if (actualCurrentPage > 1) {
          paginationRow.push({
            text: 'Sebelumnya',
            callback_data: `allpage_${actualCurrentPage - 1}`
          });
        }

        if (actualCurrentPage < totalPages) {
          paginationRow.push({
            text: 'Selanjutnya',
            callback_data: `allpage_${actualCurrentPage + 1}`
          });
        }

        inlineKeyboard.push(paginationRow);
      }

      // Add navigation button - Kembali ke kategori
      inlineKeyboard.push([
        {
          text: 'Kembali',
          callback_data: 'back_to_categories'
        }
      ]);

      logger.dev(' [Bot] Inline keyboard for all products:', JSON.stringify(inlineKeyboard, null, 2));
      logger.dev('[Bot] Sending all products message with inline keyboard...');

      // Edit message if from callback (pagination), otherwise send new message
      if (isFromCallback && ctx.callbackQuery && 'message' in ctx.callbackQuery && ctx.callbackQuery.message) {
        try {
          await ctx.telegram.editMessageText(ctx.chat?.id, ctx.callbackQuery.message.message_id, undefined, message, {
            parse_mode: 'HTML',
            reply_markup: {
              inline_keyboard: inlineKeyboard
            }
          });
          logger.dev('[Bot] All products message edited (pagination)!');
        } catch (editError) {
          logger.error(' [Bot] Failed to edit message:', editError);
          // Fallback: send new message
          await ctx.reply(message, {
            parse_mode: 'HTML',
            reply_markup: {
              inline_keyboard: inlineKeyboard
            }
          });
        }
      } else {
        // Delete loading message if exists
        if (loadingMessage && loadingMessage.message_id && ctx.chat?.id) {
          try {
            await ctx.telegram.deleteMessage(ctx.chat.id, loadingMessage.message_id);
          } catch (_e) {
            logger.dev('Could not delete loading message');
          }
        }

        // Send new message
        await ctx.reply(message, {
          parse_mode: 'HTML',
          reply_markup: {
            inline_keyboard: inlineKeyboard
          }
        });
        logger.dev('[Bot] All products message sent!');
      }
    } catch (error) {
      logger.error('Error in handleAllProducts:', error);
      ctx.reply(' Gagal memuat semua produk.');
    }
  }
}