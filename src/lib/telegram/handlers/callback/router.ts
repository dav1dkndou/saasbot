import { Context } from 'telegraf';
import { logger } from '@/lib/logger';
import { TelegramBotManager } from '../..';
import { ProductHandler } from '../product.handler';
import { UserHandler } from '../user.handler';
import { OrderHandler } from '../order.handler';
import { MessagingHandler } from '../messaging.handler';
import { AdminHandler } from '../admin.handler';
import { FileHandler } from '../file';
import { answerCbQuery } from './shared';

type CallbackRouteHandlers = {
  handleQuantityAdjustmentCallback: (ctx: Context, userId: string, action: 'increase' | 'decrease', amount: number, manager: TelegramBotManager) => Promise<void>;
  handlePaymentCallback: (ctx: Context, userId: string, paymentMethod: 'balance' | 'qris', manager: TelegramBotManager) => Promise<void>;
  handleBackToVariants: (ctx: Context, userId: string, manager: TelegramBotManager) => Promise<void>;
  handleCheckPaymentStatusCallback: (ctx: Context, userId: string, manager: TelegramBotManager) => Promise<void>;
  handleResendQRCallback: (ctx: Context, manager: TelegramBotManager) => Promise<void>;
  handleCancelOrderCallback: (ctx: Context, manager: TelegramBotManager) => Promise<void>;
  handleVariantPagination: (ctx: Context, productId: string, pageNumber: number, manager: TelegramBotManager) => Promise<void>;
  handleCustomerVariantPagination: (ctx: Context, productId: string, pageNumber: number, manager: TelegramBotManager) => Promise<void>;
  handleVariantCallbackSelection: (ctx: Context, nomor: string, manager: TelegramBotManager) => Promise<void>;
  handleRefreshVariantsAdmin: (ctx: Context, productId: string, manager: TelegramBotManager) => Promise<void>;
  handleRefreshVariants: (ctx: Context, productId: string, manager: TelegramBotManager) => Promise<void>;
  handleVariantSelection: (ctx: Context, callbackData: string, manager: TelegramBotManager) => Promise<void>;
  handleShowAllVariants: (ctx: Context, manager: TelegramBotManager) => Promise<void>;
  handleAddVariantFromStock: (ctx: Context, manager: TelegramBotManager) => Promise<void>;
  handleVariantSelectionFromInline: (ctx: Context, variantNumber: string, productId: string, manager: TelegramBotManager) => Promise<void>;
  handleUploadAccountsToVariant: (ctx: Context, variantId: string, manager: TelegramBotManager) => Promise<void>;
};

async function tryAnswerCbQuery(ctx: Context, text?: string) {
  try {
    await answerCbQuery(ctx, text);
  } catch (_e) {
    logger.dev('Could not answer callback query');
  }
}

export async function handleCallbackQueryRoute(ctx: Context, manager: TelegramBotManager, handlers: CallbackRouteHandlers) {
  try {
    const callbackData = (ctx.callbackQuery as { data?: string })?.data;
    if (!callbackData) return;

    logger.dev('[Bot] Callback received:', callbackData);
    if (callbackData?.startsWith('category_')) {
      try {
        await answerCbQuery(ctx, ' Loading...');
      } catch (_e) {
        logger.dev('[Bot] Could not answer callback query for category');
      }

      const category = callbackData.replace('category_', '');
      try {
        if (ctx.callbackQuery?.message) {
          await ctx.editMessageText(' Loading produk...', {
            reply_markup: { inline_keyboard: [] }
          });
        }
      } catch (_error) {
        logger.dev('Could not edit message for loading, proceeding...');
      }

      if (category === 'all') {
        await ProductHandler.handleAllProducts(ctx, true, 1, manager);
      } else {
        await ProductHandler.handleProductsByCategory(ctx, category, manager);
      }
    }
    else if (callbackData?.startsWith('product_')) {
      try {
        await answerCbQuery(ctx, ' Loading produk...');
      } catch (_e) {
        logger.dev('[Bot] Could not answer callback query for product');
      }

      const productNumber = callbackData.replace('product_', '');
      await ProductHandler.handleNumberSelection(ctx, productNumber, manager);
    }
    else if (callbackData?.startsWith('qty_inc_') || callbackData?.startsWith('qty_dec_')) {
      try {
        await answerCbQuery(ctx);
      } catch (_e) {
        logger.dev('[Bot] Could not answer callback query for qty');
      }

      const isIncrease = callbackData.startsWith('qty_inc_');
      const prefix = isIncrease ? 'qty_inc_' : 'qty_dec_';
      const remaining = callbackData.replace(prefix, '');
      const parts = remaining.split('_');
      let amount = 1;
      let userId = remaining;

      if (parts.length === 2 && !isNaN(parseInt(parts[0]))) {
        amount = parseInt(parts[0]);
        userId = parts[1];
      }

      await handlers.handleQuantityAdjustmentCallback(ctx, userId, isIncrease ? 'increase' : 'decrease', amount, manager);
    }
    else if (callbackData === 'topup_saldo') {
      await tryAnswerCbQuery(ctx);
      await UserHandler.handleTopUpSaldo(ctx, manager);
    } else if (callbackData === 'refresh_saldo') {
      await tryAnswerCbQuery(ctx, 'Memuat ulang...');
      await UserHandler.handleSaldoMenu(ctx, manager);
    } else if (callbackData === 'topup_manual') {
      await tryAnswerCbQuery(ctx);
      await UserHandler.handleInputManualTopup(ctx, manager);
    } else if (callbackData?.startsWith('topup_')) {
      const amount = parseInt(callbackData.replace('topup_', ''));
      if (!isNaN(amount) && amount >= 1000) {
        await tryAnswerCbQuery(ctx);
        await UserHandler.processTopupAmount(ctx, amount, true, manager);
      }
    }
    else if (callbackData === 'refresh_orders') {
      await tryAnswerCbQuery(ctx, 'Memuat ulang...');
      await OrderHandler.handleMyOrders(ctx, manager);
    } else if (callbackData === 'back_to_menu') {
      await tryAnswerCbQuery(ctx);
      await MessagingHandler.showMainMenu(ctx, manager);
    } else if (callbackData?.startsWith('order_detail_')) {
      const orderIndex = parseInt(callbackData.replace('order_detail_', ''));
      await tryAnswerCbQuery(ctx);

      const user = ctx.from;
      if (user) {
        const userOrders = manager.userOrderHistory.get(user.id);
        if (userOrders && orderIndex >= 0 && orderIndex < userOrders.length) {
          const order = userOrders[orderIndex];
          await OrderHandler.showOrderDetailInline(ctx, order);
        } else {
          ctx.reply(' Order tidak ditemukan. Silakan refresh riwayat.');
        }
      }
    }
    else if (callbackData?.startsWith('stok_page_')) {
      await tryAnswerCbQuery(ctx);
      const page = parseInt(callbackData.replace('stok_page_', ''));
      if (!isNaN(page)) {
        await MessagingHandler.handleStokCommand(ctx, manager, page);
      }
    } else if (callbackData === 'stok_noop') {
      await tryAnswerCbQuery(ctx);
    }
    else if (callbackData?.startsWith('pay_bal_') || callbackData?.startsWith('pay_qris_')) {
      const isBalance = callbackData.startsWith('pay_bal_');
      const userId = callbackData.replace(isBalance ? 'pay_bal_' : 'pay_qris_', '');
      await handlers.handlePaymentCallback(ctx, userId, isBalance ? 'balance' : 'qris', manager);
    }
    else if (callbackData?.startsWith('back_to_variants_')) {
      const userId = callbackData.replace('back_to_variants_', '');
      await handlers.handleBackToVariants(ctx, userId, manager);
    }
    else if (callbackData?.startsWith('check_status_')) {
      const userId = callbackData.replace('check_status_', '');
      await handlers.handleCheckPaymentStatusCallback(ctx, userId, manager);
    }
    else if (callbackData?.startsWith('resend_qr_')) {
      await handlers.handleResendQRCallback(ctx, manager);
    }
    else if (callbackData?.startsWith('cancel_order_')) {
      await handlers.handleCancelOrderCallback(ctx, manager);
    }
    else if (callbackData?.startsWith('admin_variant_page_')) {
      const parts = callbackData.replace('admin_variant_page_', '').split('_');
      const pageNumber = parseInt(parts[0]);
      const productId = parts[1];
      logger.dev('[Bot] Admin variant pagination callback detected:', { pageNumber, productId });
      await tryAnswerCbQuery(ctx);
      await handlers.handleVariantPagination(ctx, productId, pageNumber, manager);
    }
    else if (callbackData?.startsWith('variant_page_')) {
      const parts = callbackData.replace('variant_page_', '').split('_');
      const pageNumber = parseInt(parts[0]);
      const productId = parts[1];
      logger.dev('[Bot] Customer pagination callback detected:', { pageNumber, productId });
      await tryAnswerCbQuery(ctx);
      await handlers.handleCustomerVariantPagination(ctx, productId, pageNumber, manager);
    }
    else if (callbackData?.startsWith('variant_')) {
      const variantNumber = callbackData.replace('variant_', '');
      logger.dev('[Bot] Variant callback received:', variantNumber);
      await tryAnswerCbQuery(ctx);
      await handlers.handleVariantCallbackSelection(ctx, variantNumber, manager);
    }
    else if (callbackData?.startsWith('refresh_variants_admin_')) {
      const productId = callbackData.replace('refresh_variants_admin_', '');
      await handlers.handleRefreshVariantsAdmin(ctx, productId, manager);
    }
    else if (callbackData?.startsWith('refresh_variants_')) {
      const productId = callbackData.replace('refresh_variants_', '');
      await handlers.handleRefreshVariants(ctx, productId, manager);
    }
    else if (callbackData?.startsWith('adm_')) {
      await tryAnswerCbQuery(ctx);
      if (callbackData === 'adm_prod_list') {
        await AdminHandler.handleAdminProductsEdit(ctx, manager, 1);
      }
      else if (callbackData.startsWith('adm_prod_page_')) {
        const page = parseInt(callbackData.replace('adm_prod_page_', ''));
        await AdminHandler.handleAdminProductsEdit(ctx, manager, page);
      }
      else if (callbackData.includes('_vp_')) {
        const match = callbackData.match(/adm_prod_(.+)_vp_(\d+)/);
        if (match) {
          const productId = match[1];
          const variantPage = parseInt(match[2]);
          await AdminHandler.handleAdminProductDetail(ctx, manager, productId, variantPage);
        }
      }
      else if (callbackData.startsWith('adm_prod_') && !callbackData.includes('_page_') && !callbackData.includes('_add') && !callbackData.includes('_edit_') && !callbackData.includes('_del_') && !callbackData.includes('_toggle_') && !callbackData.includes('_vp_')) {
        const productId = callbackData.replace('adm_prod_', '');
        await AdminHandler.handleAdminProductDetail(ctx, manager, productId);
      }
      else if (callbackData.startsWith('adm_var_list_')) {
        const productId = callbackData.replace('adm_var_list_', '');
        await AdminHandler.handleAdminProductDetail(ctx, manager, productId);
      }
      else if (callbackData.startsWith('adm_var_') && !callbackData.includes('_list_') && !callbackData.includes('_add_') && !callbackData.includes('_edit_') && !callbackData.includes('_del_') && !callbackData.includes('_page_')) {
        const variantId = callbackData.replace('adm_var_', '');
        await AdminHandler.handleAdminVariantStock(ctx, manager, variantId);
      }
      else if (callbackData.startsWith('adm_stk_view_') && !callbackData.includes('_page_')) {
        const variantId = callbackData.replace('adm_stk_view_', '');
        await AdminHandler.handleAdminViewStock(ctx, manager, variantId, 1);
      }
      else if (callbackData.startsWith('adm_stk_view_page_')) {
        const parts = callbackData.replace('adm_stk_view_page_', '').split('_');
        const page = parseInt(parts[0]);
        const variantId = parts[1];
        await AdminHandler.handleAdminViewStock(ctx, manager, variantId, page);
      }
      else if (callbackData.startsWith('adm_stk_add_')) {
        const variantId = callbackData.replace('adm_stk_add_', '');
        await AdminHandler.handleAdminAddStock(ctx, manager, variantId);
      }
      else if (callbackData.startsWith('adm_stk_take_') && !callbackData.includes('_confirm_') && !callbackData.includes('_id_')) {
        const variantId = callbackData.replace('adm_stk_take_', '');
        await AdminHandler.handleAdminTakeStock(ctx, manager, variantId);
      }
      else if (callbackData.startsWith('adm_stk_take_confirm_')) {
        const accountId = callbackData.replace('adm_stk_take_confirm_', '');
        await AdminHandler.handleAdminTakeStockConfirm(ctx, manager, accountId);
      }
      else if (callbackData.startsWith('adm_stk_take_id_')) {
        const accountId = callbackData.replace('adm_stk_take_id_', '');
        await AdminHandler.handleAdminTakeStockById(ctx, manager, accountId);
      }
      else if (callbackData === 'noop') {
      }
      else {
        await ctx.editMessageText('Fitur ini sedang dalam pengembangan.\n\nCallback: ' + callbackData, {
          reply_markup: {
            inline_keyboard: [[{ text: 'Kembali', callback_data: 'adm_prod_list' }]]
          }
        });
      }
      return;
    }
    else if (callbackData?.startsWith('admin_')) {
      const adminAction = callbackData.replace('admin_', '');
      await tryAnswerCbQuery(ctx);

      switch (adminAction) {
        case 'orders':
          await AdminHandler.handleAdminOrdersEdit(ctx, manager);
          break;
        case 'stock':
          await AdminHandler.handleAdminProductsEdit(ctx, manager, 1);
          break;
        case 'customers':
          await AdminHandler.handleAdminCustomersEdit(ctx, manager);
          break;
        case 'transactions':
          await AdminHandler.handleAdminTransactionsEdit(ctx, manager);
          break;
        case 'analytics':
          await AdminHandler.handleAdminAnalyticsEdit(ctx, manager);
          break;
        case 'broadcast':
          await AdminHandler.handleAdminBroadcastEdit(ctx, manager);
          break;
        case 'back_main':
          await AdminHandler.showAdminMenuEdit(ctx);
          break;
        default:
          if (adminAction.startsWith('stock_page_')) {
            const page = parseInt(adminAction.replace('stock_page_', ''));
            await AdminHandler.handleAdminProductsEdit(ctx, manager, page);
          } else {
            ctx.reply(' Menu admin tidak dikenali.');
          }
      }
      return;
    }
    else if (callbackData?.startsWith('stock_manage_')) {
      const productId = callbackData.replace('stock_manage_', '');
      await ProductHandler.handleStockUpdate(ctx, productId, manager);
    } else if (callbackData?.startsWith('bulk_upload_')) {
      const productId = callbackData.replace('bulk_upload_', '');
      await FileHandler.handleBulkUploadRequest(ctx, productId, manager);
    } else if (callbackData?.startsWith('var_')) {
      await handlers.handleVariantSelection(ctx, callbackData, manager);
    } else if (callbackData === 'stock_refresh') {
      await ProductHandler.handleStockQuantityManagement(ctx, manager);
    } else if (callbackData === 'back_to_main') {
      await MessagingHandler.showMainMenu(ctx, manager);
    } else if (callbackData === 'back_to_categories') {
      await tryAnswerCbQuery(ctx);
      await ProductHandler.handleProductCategoriesEdit(ctx, manager);
    } else if (callbackData === 'category_all') {
      await tryAnswerCbQuery(ctx);
      await ProductHandler.handleAllProducts(ctx, true, undefined, manager);
    } else if (callbackData === 'back_to_product_list') {
      await tryAnswerCbQuery(ctx);
      const telegramUserId = ctx.from?.id;
      let category = 'all';
      if (telegramUserId && manager.variantMappings) {
        const variantData = manager.variantMappings.get(`${telegramUserId}_variants`);
        if (variantData && variantData.product_category) {
          category = String(variantData.product_category);
        }
      }
      if (category === 'all') {
        await ProductHandler.handleAllProducts(ctx, true, 1, manager);
      } else {
        await ProductHandler.handleProductsByCategoryEdit(ctx, category, 1, manager);
      }
    } else if (callbackData?.startsWith('product_')) {
      const productNumber = callbackData.replace('product_', '');
      await tryAnswerCbQuery(ctx);
      await ProductHandler.handleNumberSelection(ctx, productNumber, manager);
    } else if (callbackData?.startsWith('category_') && callbackData !== 'category_all') {
      const category = callbackData.replace('category_', '');
      await tryAnswerCbQuery(ctx);
      await ProductHandler.handleProductsByCategoryEdit(ctx, category, 1, manager);
    } else if (callbackData?.startsWith('catpage_')) {
      const parts = callbackData.replace('catpage_', '').split('_');
      const page = parseInt(parts.pop() || '1');
      const category = parts.join('_');
      await tryAnswerCbQuery(ctx);
      await ProductHandler.handleProductsByCategoryEdit(ctx, category, page, manager);
    } else if (callbackData === 'page_info') {
      await tryAnswerCbQuery(ctx, ' Halaman saat ini');
    } else if (callbackData?.startsWith('allpage_')) {
      const page = parseInt(callbackData.replace('allpage_', ''));
      await tryAnswerCbQuery(ctx);
      await ProductHandler.handleAllProducts(ctx, true, page, manager);
    }
    else if (callbackData?.startsWith('view_variants_')) {
      await handlers.handleShowAllVariants(ctx, manager);
    } else if (callbackData?.startsWith('add_variant_')) {
      await handlers.handleAddVariantFromStock(ctx, manager);
    } else if (callbackData?.startsWith('upload_variant_')) {
      await FileHandler.handleVariantAccountUpload(ctx, manager);
    } else if (callbackData?.startsWith('upload_file_')) {
      const productId = callbackData.replace('upload_file_', '');
      await FileHandler.handleBulkUploadRequest(ctx, productId, manager);
    } else if (callbackData?.startsWith('variant_select_')) {
      const parts = callbackData.replace('variant_select_', '').split('_');
      const variantNumber = parts[0];
      const productId = parts[1];
      await handlers.handleVariantSelectionFromInline(ctx, variantNumber, productId, manager);
    } else if (callbackData?.startsWith('upload_accounts_')) {
      const variantId = callbackData.replace('upload_accounts_', '');
      await handlers.handleUploadAccountsToVariant(ctx, variantId, manager);
    } else if (callbackData?.startsWith('upload_file_variant_')) {
      const variantId = callbackData.replace('upload_file_variant_', '');
      await FileHandler.handleUploadFileToVariant(ctx, variantId, manager);
    } else if (callbackData?.startsWith('edit_variant_')) {
      answerCbQuery(ctx, 'Fitur edit varian akan segera tersedia');
    } else if (callbackData?.startsWith('view_accounts_')) {
      answerCbQuery(ctx, 'Fitur lihat akun akan segera tersedia');
    } else if (callbackData === 'current_page') {
      answerCbQuery(ctx, 'Halaman saat ini');
      return;
    } else {
      answerCbQuery(ctx, 'Gunakan tombol keyboard di bawah');
      return;
    }
    answerCbQuery(ctx);
  } catch (error) {
    logger.error('Error in handleCallbackQuery:', error);
    answerCbQuery(ctx, ' Terjadi kesalahan');
  }
}
