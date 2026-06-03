import { logger } from '@/lib/logger'
import { Context } from 'telegraf'
import { TelegramBotManager, supabaseServiceRole } from '../..'
import { checkStockAvailable } from '@/lib/stock'
import { CallbackHandler } from '../callback.handler'
import { supabase } from '@/lib/supabase'
import { getInternalApiUrl } from '@/lib/url-utils'
import type { InlineKeyboard, InlineKeyboardRow, DbProduct, DbVariant, VariantMap } from '../../types'
import { ProductDomainCatalog } from './core-catalog'

export class ProductDomainActions {
  static async getProductStockInfo(product: DbProduct): Promise<{ display: string; isAvailable: boolean; total: number }> {
    return ProductDomainCatalog.getProductStockInfo(product)
  }
  static async handleNumberSelection(ctx: Context, nomor: string, manager: TelegramBotManager) {
    try {
      const telegramUserId = ctx.from?.id;
      if (!telegramUserId) {
        ctx.reply(' Tidak dapat mengidentifikasi pengguna.');
        return;
      }

      // Check if this is admin variant action
      const variantAction = manager.pendingVariantActions?.get(telegramUserId);
      if (variantAction?.action === 'select_product_for_variant') {
        await this.handleProductSelectionForVariant(ctx, nomor, manager);
        return;
      }

      // Check if this is variant selection for account upload
      if (variantAction?.action === 'select_variant_for_accounts') {
        await this.handleVariantSelectionForAccounts(ctx, nomor, manager);
        return;
      }

      // Check if this is variant selection from list for account upload
      if (variantAction?.action === 'select_variant_for_accounts_from_list') {
        await CallbackHandler.handleVariantSelectionFromList(ctx, nomor, manager);
        return;
      }

      // PRIORITAS 1: Product selection dari inline keyboard (angka 1-10 dll)
      const productMap = manager.productMappings.get(telegramUserId);
      if (productMap && productMap[nomor]) {
        const product = productMap[nomor];
        logger.dev('[Bot] Selected product by number:', { nomor, productName: product.name });

        // Check if this is from callback query (inline keyboard)
        const isFromCallback = !!ctx.callbackQuery;
        logger.dev('[Bot] Product selection source:', { isFromCallback });

        // Proceed to product detail with editMode if from callback
        await this.handleProductDetail(ctx, product.name, isFromCallback, manager);
        return;
      }

      // PRIORITAS 2: Variant selection (hanya dari inline keyboard, bukan reply keyboard)
      const variantMap = manager.variantMappings.get(`${telegramUserId}_variants`);
      if (variantMap && variantMap.variants) {
        logger.dev('[Bot] Variant number selected:', nomor);
        await CallbackHandler.handleVariantNumberSelection(ctx, nomor, variantMap, manager);
        return;
      }

      // PRIORITAS 3: Jika tidak ada mapping yang cocok
      ctx.reply(' Nomor tidak valid. Silakan pilih nomor yang tersedia.');
    } catch (error) {
      logger.error('Error in handleNumberSelection:', error);
      ctx.reply(' Gagal memproses pilihan.');
    }
  }

  // Handler untuk product selection untuk variant
  static async handleProductSelectionForVariant(ctx: Context, nomor: string, manager: TelegramBotManager) {
    try {
      const telegramUserId = ctx.from?.id;
      if (!telegramUserId) {
        ctx.reply(' Tidak dapat mengidentifikasi pengguna.');
        return;
      }

      const productMap = manager.productMappings.get(telegramUserId);
      if (!productMap || !productMap[nomor]) {
        ctx.reply(' Nomor produk tidak valid.');
        return;
      }

      const selectedProduct = productMap[nomor];
      logger.dev('[Bot] Product selected for variant:', selectedProduct.name);

      // Clear product mapping dan variant action
      manager.productMappings.delete(telegramUserId);
      manager.pendingVariantActions?.delete(telegramUserId);

      // Start variant creation flow
      await CallbackHandler.startVariantCreationFlow(ctx, selectedProduct, manager);
    } catch (error) {
      logger.error('Error in handleProductSelectionForVariant:', error);
      ctx.reply(' Gagal memproses pilihan produk.');
    }
  }

  // Tampilkan product variants untuk selection
  static async showProductVariants(ctx: Context, product: DbProduct, manager: TelegramBotManager, editMode: boolean = false, currentPage: number = 1) {
    try {
      logger.dev('[Bot] Fetching variants for product:', product.id);

      // Always fetch fresh data from database (don't rely on potentially stale cache)
      const result = await supabaseServiceRole.from('product_variants').select('*').eq('product_id', product.id).eq('is_active', true).order('price', { ascending: true }).order('created_at', { ascending: true }).order('id', { ascending: true });

      const variantsData = result.data;
      const variantsError = result.error;

      // Update cache with fresh data
      if (variantsData) {
        manager.setCachedVariants(product.id, variantsData);
      }

      logger.dev('[Bot] Variants query result:', {
        error: variantsError,
        variantCount: variantsData?.length || 0,
        fromCache: !!manager.getCachedVariants(product.id)
      });

      // If no variants, create a virtual variant from main product for consistent display
      let variants = variantsData;
      if (variantsError || !variants?.length) {
        logger.dev(' [Bot] No variants found, creating virtual variant from main product');

        // Create virtual variant array with main product data
        variants = [
          {
            id: product.id,
            product_id: product.id,
            name: 'Standard',
            price: product.price,
            stock_quantity: 0,
            is_active: true
          }
        ];

        logger.dev('[Bot] Created virtual variant for product:', product.name);
      }

      // Show variant selection dengan styling reference bot
      const produk_nama = product.name;
      const produk_desk = product.description || 'Tidak ada deskripsi';

      // Sort variants by price ascending (already sorted from query)
      const sorted_variants = variants;

      // Pagination logic - 10 variants per page
      const variantsPerPage = 10;
      const totalPages = Math.ceil(sorted_variants.length / variantsPerPage);
      const actualCurrentPage = Math.max(1, Math.min(currentPage, totalPages));
      const startIndex = (actualCurrentPage - 1) * variantsPerPage;
      const endIndex = startIndex + variantsPerPage;
      const paginatedVariants = sorted_variants.slice(startIndex, endIndex);

      logger.dev('[Pagination] Debug info:', {
        totalVariants: sorted_variants.length,
        variantsPerPage,
        totalPages,
        requestedPage: currentPage,
        actualCurrentPage,
        showPagination: totalPages > 1
      });

      // Format message dengan styling reference bot + timestamp
      const now = new Date();
      const timeString = now.toLocaleTimeString('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        timeZone: 'Asia/Jakarta'
      });

      let message = '<blockquote>PRODUK TERPILIH</blockquote>\n\n';
      message += `<b>Produk:</b> ${produk_nama}\n`;
      message += `<b>Desk:</b> ${produk_desk === 'Tidak ada deskripsi' ? '-' : produk_desk}\n\n`;
      message += `<b>Variasi, Harga & Stok</b>\n`;
      message += `(${actualCurrentPage}/${totalPages}):\n\n`;

      // BATCH QUERY: Get stock for all paginated variants at once
      const stockByVariant: { [variantId: string]: number } = {};

      if (product.product_type === 'digital') {
        // For digital products: batch query product_accounts
        try {
          const variantIds = paginatedVariants.map(v => v.id);
          logger.dev(`[Bot] Batch loading stock for ${variantIds.length} variants...`);

          const { data: availableAccounts, error: accountError } = await supabaseServiceRole.from('product_accounts').select('variant_id').in('variant_id', variantIds).eq('status', 'available').or(`expired_date.is.null,expired_date.gt.${new Date().toISOString()}`);

          if (!accountError && availableAccounts) {
            // Count accounts per variant
            availableAccounts.forEach(acc => {
              stockByVariant[acc.variant_id] = (stockByVariant[acc.variant_id] || 0) + 1;
            });
            logger.dev(`[Bot] Loaded stock for ${variantIds.length} variants in batch`);
          }
        } catch (e) {
          logger.error(' [Bot] Failed to batch load stock:', e);
        }
      } else {
        // For physical products: use stock_quantity from variants
        paginatedVariants.forEach(v => {
          stockByVariant[v.id] = v.stock_quantity || 0;
        });
      }

      // Display variants dengan format reference bot (only current page)
      for (let idx = 0; idx < paginatedVariants.length; idx++) {
        const variant = paginatedVariants[idx];
        const actualIndex = startIndex + idx + 1;

        // Get stock from batch query result
        const actualStock = stockByVariant[variant.id] || 0;

        message += `[${actualIndex}]. <b>${variant.name}</b> : <code>Rp ${variant.price.toLocaleString('id-ID')}</code> (${actualStock} Stok)\n`;
      }
      message += `\n╰ Refresh at ${timeString} WIB`;

      // Store variant mapping untuk nomor selection (all variants, not just current page)
      const telegramUserId = ctx.from?.id;
      if (telegramUserId) {
        // Store variant mapping for all variants
        if (!manager.variantMappings) {
          manager.variantMappings = new Map();
        }
        manager.variantMappings.set(`${telegramUserId}_variants`, {
          nomor: product.id,
          variants: sorted_variants,
          total_pages: totalPages,
          current_page: actualCurrentPage,
          product_category: product.category || 'all' // Store category for back button
        });
      }

      // Create inline keyboard untuk variant selection dengan pagination
      const inlineKeyboard: InlineKeyboard = [];

      // Add variant number buttons untuk current page (5 per row)
      const variantNumbers = paginatedVariants.map((_: DbVariant, index: number) => String(startIndex + index + 1));
      for (let i = 0; i < variantNumbers.length; i += 5) {
        const row = variantNumbers.slice(i, i + 5).map((num: string) => ({
          text: num,
          callback_data: `variant_${num}`
        }));
        inlineKeyboard.push(row);
      }

      // Add pagination buttons if needed (only if more than 10 variants)
      if (totalPages > 1) {
        const paginationRow: InlineKeyboardRow = [];

        // Previous page button
        if (actualCurrentPage > 1) {
          paginationRow.push({
            text: 'Sebelumnya',
            callback_data: `variant_page_${actualCurrentPage - 1}_${product.id}`
          });
        }

        // Next page button
        if (actualCurrentPage < totalPages) {
          paginationRow.push({
            text: 'Selanjutnya',
            callback_data: `variant_page_${actualCurrentPage + 1}_${product.id}`
          });
        }

        // Only add pagination row if there are buttons (no empty rows)
        if (paginationRow.length > 0) {
          inlineKeyboard.push(paginationRow);
        }
      }

      // Add refresh and back buttons
      inlineKeyboard.push([
        {
          text: 'Refresh Stok',
          callback_data: `refresh_variants_${product.id}`
        }
      ]);

      // Add back button to return to product list
      inlineKeyboard.push([
        {
          text: 'Kembali',
          callback_data: 'back_to_product_list'
        }
      ]);

      // Send message with inline keyboard for variant selection - CLEAN VERSION
      if (editMode && ctx.callbackQuery?.message) {
        // Edit existing message (replace order confirmation with variant selection)
        await ctx.editMessageText(message, {
          parse_mode: 'HTML',
          reply_markup: {
            inline_keyboard: inlineKeyboard
          }
        });
      } else {
        // Send new message
        try {
          await ctx.reply(message, {
            parse_mode: 'HTML',
            reply_markup: {
              inline_keyboard: inlineKeyboard
            }
          });
          logger.dev('[Bot] Product variants message sent successfully');
        } catch (sendError) {
          logger.error(' [Bot] Failed to send variants message:', sendError);

          // Handle specific Telegram API errors
          if ((sendError instanceof Error ? sendError.message : String(sendError))?.includes('message is too long')) {
            throw new Error('MESSAGE_TOO_LONG');
          } else if ((sendError instanceof Error ? sendError.message : String(sendError))?.includes("Bad Request: can't parse entities")) {
            throw new Error('INVALID_HTML');
          } else if ((sendError instanceof Error ? sendError.message : String(sendError))?.includes('bot was blocked')) {
            throw new Error('BOT_BLOCKED');
          } else {
            throw sendError;
          }
        }
      }
    } catch (error) {
      logger.error(' [Bot] Error in showProductVariants:', error);

      // Provide specific error messages based on error type
      let errorMessage = ' Gagal memuat varian produk.';
      const errMsg = error instanceof Error ? error.message : String(error);
      const errCode = error && typeof error === 'object' && 'code' in error ? (error as { code?: string }).code : undefined;

      if (errMsg === 'MESSAGE_TOO_LONG') {
        errorMessage = ' Deskripsi produk terlalu panjang. Silakan hubungi admin.';
      } else if (errMsg === 'INVALID_HTML') {
        errorMessage = ' Format deskripsi produk tidak valid. Silakan hubungi admin.';
      } else if (errMsg === 'BOT_BLOCKED') {
        errorMessage = ' Anda telah memblokir bot. Silakan unblock untuk melanjutkan.';
      } else if (errCode === 'PGRST116' || errMsg?.includes('not found')) {
        errorMessage = ' Produk tidak ditemukan. Mungkin sudah dihapus.';
      } else if (errCode?.startsWith('PG') || errMsg?.includes('database')) {
        errorMessage = ' Koneksi database bermasalah. Silakan coba lagi dalam beberapa saat.';
      } else if (errMsg?.includes('timeout') || errMsg?.includes('ETIMEDOUT')) {
        errorMessage = ' Koneksi timeout. Silakan coba lagi.';
      } else if (errMsg?.includes('network') || errMsg?.includes('ECONNREFUSED')) {
        errorMessage = ' Masalah jaringan. Periksa koneksi internet Anda.';
      }

      // Send error message to user
      try {
        await ctx.reply(errorMessage + '\n\n Tip: Coba pilih produk lagi atau refresh halaman.');
      } catch (replyError) {
        logger.error(' [Bot] Failed to send error message:', replyError);
        // If we can't even send error message, just log it
      }
    }
  }

  // Handle Stock Update for specific product
  static async handleStockUpdate(ctx: Context, productId: string, manager: TelegramBotManager) {
    try {
      const telegramId = ctx.from?.id;
      if (!telegramId || !manager.adminUsers.has(telegramId)) {
        ctx.reply(' Akses ditolak. Hanya admin yang dapat menggunakan fitur ini.');
        return;
      }

      // Get specific product details
      const response = await fetch(getInternalApiUrl('/api/products'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bot_token: manager.config.token,
          limit: 100 // Get more products to find the specific one
        })
      });

      const productsData = await response.json();

      if (!productsData.success || !productsData.data?.length) {
        ctx.reply(' Produk tidak ditemukan.');
        return;
      }

      // Find the specific product
      const product = productsData.data.find((p: DbProduct) => p.id === productId);

      if (!product) {
        ctx.reply(' Produk tidak ditemukan.');
        return;
      }

      const _stockText = product.product_type === 'digital' ? `${product.available_accounts || 0} akun` : product.stock ? `${product.stock} unit` : 'Unlimited';

      // Check if product has variants
      await this.showProductStockWithVariants(ctx, product, manager);
    } catch (error) {
      logger.error('Error in handleStockUpdate:', error);
      ctx.reply(' Gagal memuat detail produk.');
    }
  }

  // Show product stock with variants integration - Edit Version
  static async showProductStockWithVariants(ctx: Context, product: DbProduct, manager: TelegramBotManager) {
    try {
      const telegramId = ctx.from?.id;
      if (!telegramId) return;

      // Fetch product variants
      const variantsResponse = await fetch(getInternalApiUrl(`/api/products/${product.id}/variants?bot_access=true`), {
        method: 'GET',
        headers: { 'Content-Type': 'application/json' }
      });

      const variantsData = await variantsResponse.json();
      const hasVariants = variantsData.success && variantsData.variants?.length > 0;

      const stockText = product.product_type === 'digital' ? `${product.available_accounts || 0} akun` : product.stock ? `${product.stock} unit` : 'Unlimited';

      let message = ` *ATUR STOK PRODUK*\n\n`;
      message += `╭ - - - - - - - - - - - - - - - - - - - - - ╮\n`;
      message += `┊ PRODUK TERPILIH \n`;
      message += `┊ - - - - - - - - - - - - - - - - - - - - - ┊\n`;
      message += `┊ Nama: ${product.name}\n`;
      message += `┊ Harga: Rp ${Number(product.price).toLocaleString('id-ID')}\n`;
      message += `┊ Stok: ${stockText}\n`;
      message += `┊ Tipe: ${product.product_type === 'digital' ? 'Digital' : 'Fisik'}\n`;
      message += `┊ Status: ${product.status}\n`;

      if (hasVariants) {
        message += `┊ Varian: ${variantsData.variants.length} tersedia\n`;
      }

      message += `╰ - - - - - - - - - - - - - - - - - - - - - ╯\n\n`;

      if (hasVariants) {
        message += ` *PILIH AKSI UNTUK PRODUK INI:*\n\n`;
        message += ` Produk ini memiliki ${variantsData.variants.length} varian.\n`;
        message += `Pilih aksi yang ingin dilakukan:`;

        const inlineKeyboard = [
          [
            { text: ' Lihat Semua Varian', callback_data: `view_variants_${product.id}` },
            { text: ' Tambah Varian Baru', callback_data: `add_variant_${product.id}` }
          ],
          [
            { text: ' Upload Akun Varian', callback_data: `upload_variant_${product.id}` },
            { text: ' Upload File Akun', callback_data: `upload_file_${product.id}` }
          ],
          [
            { text: 'Refresh Data', callback_data: `stock_manage_${product.id}` },
            { text: ' Kembali ke Daftar', callback_data: 'admin_stock' }
          ]
        ];

        // Store product untuk variant management
        manager.pendingVariantActions = manager.pendingVariantActions || new Map();
        manager.pendingVariantActions.set(telegramId, {
          action: 'product_selected',
          product: product
        });

        try {
          await ctx.editMessageText(message, {
            parse_mode: 'Markdown',
            reply_markup: {
              inline_keyboard: inlineKeyboard
            }
          });
        } catch (_editError) {
          // If can't edit, send new message
          await ctx.reply(message, {
            parse_mode: 'Markdown',
            reply_markup: {
              inline_keyboard: inlineKeyboard
            }
          });
        }
      } else {
        // No variants - show regular stock management
        if (product.product_type === 'digital') {
          message += ` *MANAJEMEN STOK DIGITAL:*\n\n`;
          message += ` Upload file akun untuk menambah stok\n`;
          message += ` Tambah varian produk untuk variasi harga\n`;
          message += ` Kelola akun melalui dashboard web\n\n`;
          message += ` Pilih aksi yang ingin dilakukan:`;

          const inlineKeyboard = [
            [
              { text: ' Upload File Akun', callback_data: `upload_file_${product.id}` },
              { text: ' Tambah Varian Baru', callback_data: `add_variant_${product.id}` }
            ],
            [
              { text: ' Upload Akun Varian', callback_data: `upload_variant_${product.id}` },
              { text: 'Refresh Data', callback_data: `stock_manage_${product.id}` }
            ],
            [{ text: ' Kembali ke Daftar', callback_data: 'admin_stock' }]
          ];

          // Store product untuk variant management
          manager.pendingVariantActions = manager.pendingVariantActions || new Map();
          manager.pendingVariantActions.set(telegramId, {
            action: 'product_selected',
            product: product
          });

          try {
            await ctx.editMessageText(message, {
              parse_mode: 'Markdown',
              reply_markup: {
                inline_keyboard: inlineKeyboard
              }
            });
          } catch (_editError) {
            // If can't edit, send new message
            await ctx.reply(message, {
              parse_mode: 'Markdown',
              reply_markup: {
                inline_keyboard: inlineKeyboard
              }
            });
          }
        } else {
          // Physical product - regular stock input
          message += ` *MANAJEMEN STOK FISIK:*\n\n`;
          message += ` Ketik jumlah stok baru:\n`;
          message += `• Contoh: 50 (set stok = 50)\n`;
          message += `• Atau +10 (tambah 10)\n`;
          message += `• Atau -5 (kurangi 5)\n\n`;
          message += ` Ketik angka untuk mengatur stok:`;

          const inlineKeyboard = [
            [
              { text: 'Refresh Data', callback_data: `stock_manage_${product.id}` },
              { text: ' Kembali ke Daftar', callback_data: 'admin_stock' }
            ]
          ];

          try {
            await ctx.editMessageText(message, {
              parse_mode: 'Markdown',
              reply_markup: {
                inline_keyboard: inlineKeyboard
              }
            });
          } catch (_editError) {
            // If can't edit, send new message
            await ctx.reply(message, {
              parse_mode: 'Markdown',
              reply_markup: {
                inline_keyboard: inlineKeyboard
              }
            });
          }

          // Store product ID for stock update
          manager.pendingStockUpdates.set(telegramId, product.id);
        }
      }
    } catch (error) {
      logger.error('Error in showProductStockWithVariants:', error);
      try {
        await ctx.editMessageText(' Gagal memuat detail produk.');
      } catch (_e) {
        ctx.reply(' Gagal memuat detail produk.');
      }
    }
  }

  // Handler untuk variant selection untuk account upload
  static async handleVariantSelectionForAccounts(ctx: Context, nomor: string, manager: TelegramBotManager) {
    try {
      const telegramUserId = ctx.from?.id;
      if (!telegramUserId) return;

      const variantAction = manager.pendingVariantActions?.get(telegramUserId);
      if (!variantAction?.variants) {
        ctx.reply(' Data varian tidak ditemukan.');
        return;
      }

      const selectedVariant = (variantAction.variants as VariantMap)[nomor];
      if (!selectedVariant) {
        ctx.reply(' Nomor varian tidak valid.');
        return;
      }

      logger.dev('[Bot] Variant selected for account upload:', selectedVariant.name);

      // Get real-time stock for digital products
      let actualStock = selectedVariant.stock_quantity || 0;
      if (variantAction.product?.product_type === 'digital') {
        try {
          const stockCheck = await checkStockAvailable(supabaseServiceRole, {
            productId: variantAction.product.id,
            variantId: selectedVariant.id,
            productType: variantAction.product.product_type,
            qty: 1
          });
          actualStock = stockCheck.available;
        } catch (e) {
          logger.error('[Bot] Stock check failed (variant selection for accounts):', e);
        }
      }

      const message =
        ` UPLOAD AKUN VARIAN\n\n` +
        `╭ - - - - - - - - - - - - - - - - - - - - - ╮\n` +
        `┊ VARIAN TERPILIH \n` +
        `┊ - - - - - - - - - - - - - - - - - - - - - ┊\n` +
        `┊ Produk: ${variantAction.product.name}\n` +
        `┊ Varian: ${selectedVariant.name}\n` +
        `┊ Harga: Rp ${selectedVariant.price.toLocaleString('id-ID')}\n` +
        `┊ Stok saat ini: ${actualStock}\n` +
        `╰ - - - - - - - - - - - - - - - - - - - - - ╯\n\n` +
        ` Kirim file TXT/CSV berisi akun untuk varian ini\n\n` +
        ` Format yang didukung:\n` +
        `• email|password\n` +
        `• email:password\n` +
        `• email,password\n` +
        `• email;password\n` +
        `• email password (spasi)\n` +
        `• email[tab]password\n\n` +
        ` Contoh file:\n` +
        `email221@example.com|passwordBB28C\n` +
        `email222@example.com|passwordCC29D\n` +
        `email223@example.com|passwordDD30E\n\n` +
        ` Tips:\n` +
        `• Satu akun per baris\n` +
        `• Maksimal 1000 akun per upload\n` +
        `• File akan divalidasi sebelum disimpan`;

      // FIXED: Set state with persistent data structure
      manager.pendingBulkUploads = manager.pendingBulkUploads || new Map();
      manager.pendingBulkUploads.set(telegramUserId, {
        type: 'variant_accounts',
        variant: {
          id: selectedVariant.id,
          product_id: variantAction.product.id,
          name: selectedVariant.name,
          price: selectedVariant.price,
          stock_quantity: actualStock,
          description: null,
          is_active: true,
          sort_order: 0,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        },
        product: {
          id: variantAction.product.id,
          name: variantAction.product.name
        },
        timestamp: Date.now()
      });

      // FIXED: Keep variant action as backup until upload is complete
      logger.dev('[Bot] Stored variant upload state for user:', telegramUserId);

      const keyboard = [[' Batal Upload', ' Pilih Varian Lain']];

      ctx.reply(message, {
        reply_markup: {
          keyboard: keyboard,
          resize_keyboard: true
        }
      });
    } catch (error) {
      logger.error('Error in handleVariantSelectionForAccounts:', error);
      ctx.reply(' Gagal memproses pilihan varian.');
    }
  }

  // Handler untuk menampilkan detail produk dengan quantity selector
  static async handleProductDetail(ctx: Context, productName: string, isFromCallback: boolean = false, manager: TelegramBotManager) {
    try {
      logger.dev('[Bot] Showing product detail for:', productName, { isFromCallback });

      // Use enhanced product lookup
      const lookupResult = await this.findProductInBotStores(productName, manager.config.token);

      if (!lookupResult.success) {
        logger.error(' [Bot] Product lookup failed:', lookupResult.error);

        // Provide specific error messages
        if (lookupResult.error === 'Product not found') {
          ctx.reply(' Produk tidak ditemukan dalam toko ini.');
        } else if (lookupResult.error === 'Product found but out of stock') {
          ctx.reply(' Produk ditemukan tetapi sedang tidak tersedia.');
        } else if (lookupResult.error === 'No active stores found for this bot') {
          ctx.reply(' Tidak ada toko aktif yang terkait dengan bot ini.');
        } else {
          ctx.reply(' Terjadi kesalahan saat mencari produk. Silakan coba lagi.');
        }
        return;
      }

      const product = lookupResult.product!;

      // Log duplicate info if any
      if (lookupResult.duplicateCount && lookupResult.duplicateCount > 1) {
        logger.dev(` [Bot] Found ${lookupResult.duplicateCount} products with name "${productName}", selected best available`);
      }

      // Check if product has variants first
      const { data: variants, error: variantsError } = await supabaseServiceRole.from('product_variants').select('id').eq('product_id', product.id).eq('is_active', true);

      const hasVariants = !variantsError && variants && variants.length > 0;

      // Only check availability if product has no variants
      // If has variants, show them even if all are out of stock
      if (!hasVariants) {
        const isAvailable = await this.isProductAvailable(product);
        if (!isAvailable) {
          ctx.reply(' Produk tidak memiliki varian yang tersedia.');
          return;
        }
      }

      // Show product variants (will show even if all variants are out of stock)
      await this.showProductVariants(ctx, product, manager, isFromCallback);
    } catch (error) {
      logger.error('Error in handleProductDetail:', error);
      ctx.reply(' Gagal memuat detail produk.');
    }
  }

  // Helper method untuk cek ketersediaan produk (Updated to use centralized stock utility)
  static async isProductAvailable(product: DbProduct): Promise<boolean> {
    try {
      // Use centralized stock utility for accurate availability check
      const stockCheck = await checkStockAvailable(supabaseServiceRole, {
        productId: product.id,
        productType: product.product_type,
        qty: 1
      });

      return stockCheck.ok && stockCheck.available > 0;
    } catch (e) {
      logger.error(' [Bot] isProductAvailable exception, using fallback:', e);

      // Fallback to old logic
      if (product.product_type === 'digital') {
        return (product.available_accounts || 0) > 0;
      } else {
        return (product.stock || 0) > 0;
      }
    }
  }

  // Enhanced product lookup dengan better duplicate handling
  static async findProductInBotStores(
    productName: string,
    botToken: string
  ): Promise<{
    success: boolean;
    product?: DbProduct;
    error?: string;
    duplicateCount?: number;
  }> {
    try {
      logger.dev('[Bot] Enhanced product lookup for:', productName);

      // Get bot info
      const { data: allBots, error: botError } = await supabaseServiceRole.from('bots').select('id, name, status').eq('telegram_token', botToken);

      if (botError || !allBots || allBots.length === 0) {
        return { success: false, error: 'Bot not found in database' };
      }

      const bot = allBots[0];

      // Get stores untuk bot ini
      const { data: stores, error: storeError } = await supabaseServiceRole.from('stores').select('id, name').eq('bot_id', bot.id).eq('status', 'active');

      if (storeError || !stores || stores.length === 0) {
        return { success: false, error: 'No active stores found for this bot' };
      }

      const storeIds = stores.map(store => store.id);

      // Search for products dengan exact name match
      const { data: products, error: productError } = await supabaseServiceRole.from('products').select('*, stores!inner(name)').in('store_id', storeIds).eq('name', productName).eq('status', 'active');

      if (productError) {
        logger.error(' [Bot] Database error in enhanced lookup:', productError);
        return { success: false, error: 'Database error occurred' };
      }

      if (!products || products.length === 0) {
        logger.dev('[Bot] No products found with name:', productName);
        return { success: false, error: 'Product not found' };
      }

      // Log if multiple products found
      if (products.length > 1) {
        logger.dev(` [Bot] Found ${products.length} products with name "${productName}" across stores:`);
        products.forEach((p, index) => {
          logger.dev(` ${index + 1}. Store: ${p.stores.name}, ID: ${p.id}, Stock: ${p.stock || p.available_accounts}`);
        });
      }

      // Check if products have variants
      const availableProducts: DbProduct[] = [];
      for (const product of products) {
        // Check if product has variants
        const { data: variants } = await supabaseServiceRole.from('product_variants').select('id').eq('product_id', product.id).eq('is_active', true);

        const hasVariants = variants && variants.length > 0;

        // If has variants, skip stock check (will be checked per-variant later)
        // If no variants, check product-level stock
        if (hasVariants) {
          logger.dev(` [Bot] Product ${product.name} has ${variants.length} variants, skipping product-level stock check`);
          availableProducts.push(product);
        } else if (await this.isProductAvailable(product)) {
          availableProducts.push(product);
        }
      }

      if (availableProducts.length === 0) {
        return { success: false, error: 'Product found but out of stock' };
      }

      // Sort by stock descending untuk prioritize yang stock lebih banyak
      availableProducts.sort((a, b) => {
        const stockA = a.product_type === 'digital' ? a.available_accounts || 0 : a.stock || 0;
        const stockB = b.product_type === 'digital' ? b.available_accounts || 0 : b.stock || 0;
        return stockB - stockA;
      });

      const selectedProduct = availableProducts[0];
      const storeName = (selectedProduct.stores as unknown as { name?: string } | undefined)?.name ?? 'Unknown';
      logger.dev(`[Bot] Selected product: ${selectedProduct.name} (Store: ${storeName}, Stock: ${selectedProduct.stock || selectedProduct.available_accounts})`);

      return {
        success: true,
        product: selectedProduct,
        duplicateCount: products.length
      };
    } catch (error) {
      logger.error(' [Bot] Error in enhanced product lookup:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  // Handle Stock Quantity Management
  static async handleStockQuantityManagement(ctx: Context, manager: TelegramBotManager) {
    try {
      const telegramId = ctx.from?.id;
      if (!telegramId || !manager.adminUsers.has(telegramId)) {
        ctx.reply(' Akses ditolak. Hanya admin yang dapat menggunakan fitur ini.');
        return;
      }

      // Get products
      const response = await fetch(getInternalApiUrl('/api/products'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bot_token: manager.config.token,
          limit: 10
        })
      });

      const productsData = await response.json();

      if (!productsData.success || !productsData.data?.length) {
        ctx.reply(' Tidak ada produk ditemukan.');
        return;
      }

      let message = ' *ATUR STOK PRODUK*\n\n';
      message += `Pilih produk yang ingin diatur stoknya:\n\n`;

      const keyboard: InlineKeyboard = [];

      productsData.data.slice(0, 8).forEach((product: DbProduct, index: number) => {
        const stockText = product.product_type === 'digital' ? `${product.available_accounts || 0} akun` : product.stock ? `${product.stock} unit` : 'Unlimited';

        message += `${index + 1}. ${product.name}\n`;
        message += ` Stok: ${stockText}\n`;
        message += ` Rp ${Number(product.price).toLocaleString()}\n\n`;

        // Add button for each product
        keyboard.push([
          {
            text: ` ${product.name.substring(0, 20)}${product.name.length > 20 ? '...' : ''}`,
            callback_data: `stock_manage_${product.id}`
          }
        ]);
      });

      // Add navigation buttons
      keyboard.push([
        { text: 'Refresh', callback_data: 'stock_refresh' },
        { text: ' Menu Utama', callback_data: 'back_to_main' }
      ]);

      ctx.reply(message, {
        parse_mode: 'Markdown',
        reply_markup: { inline_keyboard: keyboard }
      });
    } catch (error) {
      logger.error('Error in handleStockQuantityManagement:', error);
      ctx.reply(' Gagal memuat data produk.');
    }
  }
  // Tampilkan detail produk dengan quantity selector (updated untuk variant support)
  static async showProductDetailWithQuantity(ctx: Context, product: DbProduct, variant: DbVariant | null, quantity: number) {
    try {
      // Use variant data if available, otherwise use product data
      const displayName = variant ? `${product.name} - ${variant.name}` : product.name;
      const displayPrice = variant ? variant.price : product.price;

      let displayStock = 0;
      let stockDisplay = '';
      if (variant) {
        // Use accurate stock checking for variant
        try {
          const stockCheck = await checkStockAvailable(supabaseServiceRole, {
            productId: product.id,
            variantId: variant.id,
            productType: product.product_type,
            qty: 1
          });
          displayStock = stockCheck.available;
          stockDisplay = stockCheck.available > 0 ? ` ${stockCheck.available} tersedia` : ' Habis';
        } catch (e) {
          logger.error(' [Bot] Stock check failed in product detail:', variant.id, e);
          displayStock = variant.stock_quantity || 0;
          stockDisplay = displayStock > 0 ? ` ${displayStock} tersedia` : ' Habis';
        }
      } else {
        const info = await this.getProductStockInfo(product);
        displayStock = info.total;
        stockDisplay = info.display;
      }

      const total = displayPrice * quantity;
      const maxStock = displayStock;

      const message = `*${displayName}*\n\n` + ` *Deskripsi:*\n${product.description || 'Tidak ada deskripsi'}\n\n` + ` *Harga Satuan:* Rp ${displayPrice.toLocaleString('id-ID')}\n` + ` *Stok:* ${stockDisplay}\n` + ` *Kategori:* ${product.category || 'Umum'}\n\n` + ` *PILIHAN PEMBELIAN:*\n` + ` Qty: ${quantity} | Total: Rp ${total.toLocaleString('id-ID')}\n\n` + `Sesuaikan jumlah pembelian Anda:`;

      // Create keyboard dengan quantity controls
      const keyboard: string[][] = [];

      // Quantity controls
      const qtyRow = [];
      if (quantity > 1) {
        qtyRow.push(' Kurangi');
      }
      qtyRow.push(` Qty: ${quantity}`);
      if (quantity < maxStock) {
        qtyRow.push(' Tambah');
      }
      keyboard.push(qtyRow);

      // Payment options
      keyboard.push([' Bayar dengan Saldo', ' Bayar dengan QRIS']);

      // Navigation
      keyboard.push([' Kembali ke Kategori', ' Kembali ke Menu']);

      ctx.reply(message, {
        parse_mode: 'Markdown',
        reply_markup: {
          keyboard: keyboard,
          resize_keyboard: true,
          one_time_keyboard: false
        }
      });
    } catch (error) {
      logger.error('Error in showProductDetailWithQuantity:', error);
      ctx.reply(' Gagal menampilkan detail produk.');
    }
  }
  // Handler untuk produk populer
  static async handlePopularProducts(ctx: Context, manager: TelegramBotManager) {
    try {
      // Get bot info untuk mendapatkan stores yang terkait
      const botToken = manager.config.token;
      const { data: allBots } = await supabase.from('bots').select('id').eq('telegram_token', botToken);

      if (!allBots || allBots.length === 0) {
        ctx.reply(' Bot tidak ditemukan dalam sistem.');
        return;
      }

      const botId = allBots[0].id;

      // Get stores yang terkait dengan bot
      const { data: stores } = await supabase.from('stores').select('id').eq('bot_id', botId);

      if (!stores || stores.length === 0) {
        ctx.reply(' Tidak ada toko yang terkait dengan bot ini.');
        return;
      }

      const storeIds = stores.map(store => store.id);

      // Get popular products (berdasarkan jumlah order)
      const { data: products } = await supabase
        .from('products')
        .select(
          `
              id, name, price, description, image_url, category,
              order_items(count)
            `
        )
        .in('store_id', storeIds)
        .eq('status', 'active')
        .limit(5);

      if (!products || products.length === 0) {
        ctx.reply(' Belum ada produk populer.');
        return;
      }

      let message = ' *PRODUK POPULER*\n\n';
      const keyboard: string[][] = [];

      products.forEach((product, index) => {
        const categoryEmoji = manager.getCategoryEmoji(product.category || 'general');
        message += `${index + 1}. ${categoryEmoji} *${product.name}*\n`;
        message += ` Rp ${product.price.toLocaleString('id-ID')}\n`;
        if (product.description) {
          message += ` ${product.description.substring(0, 50)}...\n`;
        }
        message += '\n';

        const buttonText = ` ${categoryEmoji} ${product.name} - Rp ${product.price.toLocaleString('id-ID')} (BELI)`;
        keyboard.push([buttonText]);
      });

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
      logger.error('Error in handlePopularProducts:', error);
      ctx.reply(' Gagal memuat produk populer.');
    }
  }

  // Handler untuk product selection dari reply keyboard
  static async handleProductSelection(ctx: Context, buttonText: string, manager: TelegramBotManager) {
    try {
      logger.dev('[Bot] Product selection:', buttonText);

      // Extract product name dari button text
      // Format baru: " aa - Rp 11 (PILIH)"
      // Format lama: " Netflix Premium Account - Rp 45.000 (BELI)"
      let productName = '';

      // Try new format first
      let match = buttonText.match(/ (.+) - Rp .+ \(PILIH\)/);
      if (match) {
        productName = match[1];
      } else {
        // Try old format
        match = buttonText.match(/ .+ (.+) - Rp .+ \(BELI\)/);
        if (match) {
          productName = match[1];
        }
      }

      if (!productName) {
        logger.dev('[Bot] Could not parse product name from:', buttonText);
        ctx.reply(' Format produk tidak valid.');
        return;
      }

      logger.dev('[Bot] Extracted product name:', productName);

      // Get bot info untuk mendapatkan stores yang terkait
      const botToken = manager.config.token;
      const { data: allBots, error: botError } = await supabaseServiceRole.from('bots').select('id, name, status').eq('telegram_token', botToken);

      if (botError || !allBots || allBots.length === 0) {
        logger.error(' [Bot] Bot not found in database:', botError);
        ctx.reply(' Bot tidak ditemukan dalam sistem.');
        return;
      }

      const bot = allBots[0];

      // Get stores yang terkait dengan bot ini
      const { data: stores, error: storeError } = await supabaseServiceRole.from('stores').select('id, name').eq('bot_id', bot.id).eq('status', 'active');

      if (storeError || !stores || stores.length === 0) {
        logger.error(' [Bot] No stores found:', storeError);
        ctx.reply(' Tidak ada toko yang tersedia.');
        return;
      }

      const storeIds = stores.map(store => store.id);

      // use limit(1) instead of single() to handle multiple matches
      const { data: products, error } = await supabaseServiceRole.from('products').select('*').in('store_id', storeIds).eq('name', productName).eq('status', 'active').limit(1);

      if (error) {
        logger.error(' [Bot] Database error:', error);
        ctx.reply(' Terjadi kesalahan database. Silakan coba lagi.');
        return;
      }

      if (!products || products.length === 0) {
        logger.error(' [Bot] Product not found:', productName);
        ctx.reply(' Produk tidak ditemukan.');
        return;
      }

      const _product = products[0];

      // Use new handleProductDetail method instead of processProductOrder
      await this.handleProductDetail(ctx, productName, undefined, manager);
    } catch (error) {
      logger.error('Error in handleProductSelection:', error);
      ctx.reply(' Gagal memproses pemilihan produk.');
    }
  }

  // Handler untuk product info dari reply keyboard
  static async handleProductInfo(ctx: Context, buttonText: string, manager: TelegramBotManager) {
    try {
      logger.dev(' [Bot] Product info request:', buttonText);

      // Extract product name dari button text
      // Format baru: "(i) aa - Rp 11 (INFO)"
      // Format lama: "(i) Disney+ Hotstar Premium - Rp 35.000 (INFO)"
      let productName = '';

      // Try new format first
      let match = buttonText.match(/\(i\) (.+) - Rp .+ \(INFO\)/);
      if (match) {
        productName = match[1];
      } else {
        // Try old format
        match = buttonText.match(/\(i\) .+ (.+) - Rp .+ \(INFO\)/);
        if (match) {
          productName = match[1];
        }
      }

      if (!productName) {
        logger.dev('[Bot] Could not parse product name from:', buttonText);
        ctx.reply(' Format produk tidak valid.');
        return;
      }

      logger.dev('[Bot] Extracted product name for info:', productName);

      // Get bot info untuk mendapatkan stores yang terkait
      const botToken = manager.config.token;
      const { data: allBots, error: botError } = await supabaseServiceRole.from('bots').select('id, name, status').eq('telegram_token', botToken);

      if (botError || !allBots || allBots.length === 0) {
        logger.error(' [Bot] Bot not found in database:', botError);
        ctx.reply(' Bot tidak ditemukan dalam sistem.');
        return;
      }

      const bot = allBots[0];

      // Get stores yang terkait dengan bot ini
      const { data: stores, error: storeError } = await supabaseServiceRole.from('stores').select('id, name').eq('bot_id', bot.id).eq('status', 'active');

      if (storeError || !stores || stores.length === 0) {
        logger.error(' [Bot] No stores found:', storeError);
        ctx.reply(' Tidak ada toko yang tersedia.');
        return;
      }

      const storeIds = stores.map(store => store.id);

      // use limit(1) instead of single() to handle multiple matches
      const { data: products, error } = await supabaseServiceRole.from('products').select('*').in('store_id', storeIds).eq('name', productName).eq('status', 'active').limit(1);

      if (error) {
        logger.error(' [Bot] Database error:', error);
        ctx.reply(' Terjadi kesalahan database. Silakan coba lagi.');
        return;
      }

      if (!products || products.length === 0) {
        logger.error(' [Bot] Product not found for info:', productName);
        ctx.reply(' Produk tidak ditemukan.');
        return;
      }

      const product = products[0];

      await this.showProductInfo(ctx, product.id, manager);
    } catch (error) {
      logger.error('Error in handleProductInfo:', error);
      ctx.reply(' Gagal memuat informasi produk.');
    }
  }
  // Show product info untuk produk yang habis stok
  static async showProductInfo(ctx: Context, productId: string, manager: TelegramBotManager) {
    try {
      logger.dev(' [Bot] Showing product info for:', productId);

      // Get product details
      const { data: product, error: productError } = await supabaseServiceRole.from('products').select('*').eq('id', productId).single();

      if (productError || !product) {
        logger.error(' [Bot] Product not found:', productError);
        ctx.editMessageText(' Produk tidak ditemukan.');
        return;
      }

      const categoryEmoji = manager.getCategoryEmoji(product.category);
      const stockInfo = await this.getProductStockInfo(product);
      const stockDisplay = stockInfo.display;
      const isAvailable = stockInfo.isAvailable;

      let message = `(i) *INFORMASI PRODUK*\n\n`;
      message += `${categoryEmoji} *${product.name}*\n`;
      message += ` Harga: Rp ${product.price.toLocaleString('id-ID')}\n`;
      message += ` Deskripsi: ${product.description || 'Tidak ada deskripsi'}\n`;
      message += ` Kategori: ${product.category || 'Umum'}\n`;
      message += ` Status: ${isAvailable ? ' Tersedia' : ' Habis Stok'}\n`;
      message += ` ${stockDisplay}\n\n`;

      if (!isAvailable) {
        if (product.product_type === 'digital') {
          message += ` *Produk ini sedang habis akun.*\n`;
          message += ` Akun digital akan diisi ulang secara berkala.\n`;
          message += ` Silakan cek kembali nanti atau pilih produk lain.\n\n`;
        } else {
          message += ` *Produk ini sedang habis stok.*\n`;
          message += ` Stok akan diisi ulang secara berkala.\n`;
          message += ` Silakan cek kembali nanti atau pilih produk lain.\n\n`;
        }
      }

      message += ` Butuh bantuan? Hubungi admin untuk informasi lebih lanjut.`;

      const keyboard = [['List Produk', 'Hubungi Admin'], ['Kembali ke Menu']];

      ctx.reply(message, {
        parse_mode: 'Markdown',
        reply_markup: {
          keyboard: keyboard,
          resize_keyboard: true,
          one_time_keyboard: false
        }
      });
    } catch (error) {
      logger.error(' [Bot] Error showing product info:', error);
      ctx.editMessageText(' Terjadi kesalahan saat menampilkan informasi produk.');
    }
  }

  // Handle Stock Update Input
  static async handleStockUpdateInput(ctx: Context, input: string, manager: TelegramBotManager) {
    try {
      const telegramId = ctx.from?.id;
      if (!telegramId || !manager.adminUsers.has(telegramId)) {
        ctx.reply(' Akses ditolak. Hanya admin yang dapat menggunakan fitur ini.');
        return;
      }

      const productId = manager.pendingStockUpdates.get(telegramId);
      if (!productId) {
        ctx.reply(' Tidak ada produk yang sedang diatur stoknya.');
        return;
      }

      // Parse stock input
      let newStock: number;
      let operation = 'set';

      if (input.startsWith('+')) {
        operation = 'add';
        newStock = parseInt(input.substring(1));
      } else if (input.startsWith('-')) {
        operation = 'subtract';
        newStock = parseInt(input.substring(1));
      } else {
        operation = 'set';
        newStock = parseInt(input);
      }

      if (isNaN(newStock) || newStock < 0) {
        ctx.reply(' Input tidak valid. Gunakan angka positif.\n\nContoh:\n• 50 (set stok = 50)\n• +10 (tambah 10)\n• -5 (kurangi 5)');
        return;
      }

      // Show processing message
      const processingMsg = await ctx.reply('Mengupdate stok produk...');

      // Get current product data
      const { data: product, error: productError } = await supabaseServiceRole.from('products').select('id, name, stock, product_type, available_accounts').eq('id', productId).single();

      if (productError || !product) {
        await ctx.telegram.editMessageText(ctx.chat?.id, processingMsg.message_id, undefined, ' Produk tidak ditemukan.');
        manager.pendingStockUpdates.delete(telegramId);
        return;
      }

      // Calculate new stock value based on operation
      let finalStock: number;
      const currentStock = product.product_type === 'digital' ? product.available_accounts || 0 : product.stock || 0;

      if (operation === 'add') {
        finalStock = currentStock + newStock;
      } else if (operation === 'subtract') {
        finalStock = Math.max(0, currentStock - newStock);
      } else {
        finalStock = newStock;
      }

      // Update stock in database
      const updateField = product.product_type === 'digital' ? { available_accounts: finalStock } : { stock: finalStock };

      const { error: updateError } = await supabaseServiceRole
        .from('products')
        .update({
          ...updateField,
          updated_at: new Date().toISOString()
        })
        .eq('id', productId);

      if (updateError) {
        logger.error(' [Bot] Stock update error:', updateError);
        await ctx.telegram.editMessageText(ctx.chat?.id, processingMsg.message_id, undefined, ' Gagal mengupdate stok produk. Silakan coba lagi.');
        manager.pendingStockUpdates.delete(telegramId);
        return;
      }

      const operationText = operation === 'set' ? 'diatur menjadi' : operation === 'add' ? 'ditambah' : 'dikurangi';
      const stockDiff = operation === 'set' ? '' : ` (${currentStock} -> ${finalStock})`;

      const successMessage = ` *STOK BERHASIL DIUPDATE*\n\n` + ` Produk: ${product.name}\n` + ` Stok ${operationText} ${operation === 'set' ? finalStock : newStock}${stockDiff}\n` + ` Stok saat ini: *${finalStock}*`;

      await ctx.telegram.editMessageText(ctx.chat?.id, processingMsg.message_id, undefined, successMessage, { parse_mode: 'Markdown' });

      // Clear pending stock update
      manager.pendingStockUpdates.delete(telegramId);

      // Show stock management menu again
      setTimeout(() => this.handleStockQuantityManagement(ctx, manager), 2000);
    } catch (error) {
      logger.error('Error in handleStockUpdateInput:', error);
      ctx.reply(' Gagal mengupdate stok produk.');

      // Clear pending stock update on error
      const telegramId = ctx.from?.id;
      if (telegramId) {
        manager.pendingStockUpdates.delete(telegramId);
      }
    }
  }
}
