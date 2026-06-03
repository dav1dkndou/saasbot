import { logger } from '@/lib/logger';
import { Context } from 'telegraf';
import { TelegramBotManager, supabaseServiceRole } from '../..';
import { AdminHandler } from '../admin.handler';
import { CallbackHandler } from '../callback.handler';
import { ProductHandler } from '../product.handler';
import { UserHandler } from '../user.handler';
import { OrderHandler } from '../order.handler';
import { FileHandler } from '../file.handler';

type TextRouterHandlers = {
    handleBroadcastMessage: (ctx: Context, message: string, manager: TelegramBotManager, photoFileId?: string) => Promise<void>;
    showMainMenu: (ctx: Context, manager: TelegramBotManager) => Promise<void>;
    handleCaraOrder: (ctx: Context) => Promise<void>;
    handleContactAdmin: (ctx: Context) => Promise<void>;
    resetPendingInteractionState: (manager: TelegramBotManager, userId: number) => void;
};

export async function handleTextMessage(ctx: Context, manager: TelegramBotManager, handlers: TextRouterHandlers) {
    try {
        const text = (ctx.message as { text?: string })?.text;
        if (!text) return;

        if (text.startsWith('/')) return;

        logger.dev('[Bot] Text message received:', text);

        const telegramId = ctx.from?.id;
        if (telegramId && manager.waitingForBroadcast.has(telegramId)) {
            await handlers.handleBroadcastMessage(ctx, text, manager);
            return;
        }

        switch (text) {
            case ' Belanja Produk':
            case 'List Produk':
                const resetUserId = ctx.from?.id;
                if (resetUserId) {
                    handlers.resetPendingInteractionState(manager, resetUserId);
                    logger.dev('[Bot] Reset all pending states for user:', resetUserId);
                }
                await ProductHandler.handleProductCategories(ctx, manager);
                break;
            case 'Lihat Semua Produk':
                const resetUserIdAll = ctx.from?.id;
                if (resetUserIdAll) {
                    handlers.resetPendingInteractionState(manager, resetUserIdAll);
                    logger.dev('[Bot] Reset all pending states for user:', resetUserIdAll);
                }
                await ProductHandler.handleAllProducts(ctx, undefined, undefined, manager);
                break;
            case ' Top Up Saldo':
            case ' Top Up Saldo':
                await UserHandler.handleTopUpSaldo(ctx, manager);
                break;
            case 'Refresh Saldo':
                await UserHandler.handleSaldoMenu(ctx, manager);
                break;
            case ' Riwayat Transaksi':
            case 'Riwayat Transaksi':
                await OrderHandler.handleMyOrders(ctx, manager);
                break;
            case ' Produk Populer':
            case ' Produk Populer':
            case 'Produk Populer':
                await ProductHandler.handlePopularProducts(ctx, manager);
                break;
            case ' Cara Order':
            case 'Cara Order':
                await handlers.handleCaraOrder(ctx);
                break;

            case 'Informasi': {
                const siteName = process.env.NEXT_PUBLIC_SITE_NAME || 'RunCubesApps';
                const adminReportUsername = process.env.ADMIN_TELEGRAM_USERNAME || '@admin';

                let botOwnerInfo = '';
                try {
                    const botId = await manager.getBotId();
                    if (botId) {
                        const { data: botData } = await supabaseServiceRole
                            .from('bots')
                            .select('name')
                            .eq('id', botId)
                            .single();

                        if (botData?.name) {
                            botOwnerInfo += `\n\n *Bot*: ${botData.name}`;
                        }

                        const { data: botAdmin } = await supabaseServiceRole
                            .from('customers')
                            .select('username, first_name')
                            .eq('bot_id', botId)
                            .eq('is_admin', true)
                            .limit(1)
                            .single();

                        if (botAdmin) {
                            const ownerName = botAdmin.username ? `@${botAdmin.username}` : (botAdmin.first_name || 'Admin');
                            botOwnerInfo += `\n *Owner*: ${ownerName}`;
                        }
                    }
                } catch (err) {
                    logger.error('Error fetching bot owner info:', err);
                }

                const infoMessage =
                    `(i) *INFORMASI LAYANAN*

Bot ini berada di bawah naungan dan menggunakan layanan resmi dari *${siteName}*.
Kami berkomitmen untuk menyediakan layanan yang aman, nyaman, dan terpercaya.${botOwnerInfo}

 *Laporan Pelanggaran*
Jika Anda menemukan indikasi kecurangan, penipuan, atau penyalahgunaan pada bot ini, harap segera laporkan.

Hubungi Platform: ${adminReportUsername}
Website: ${process.env.NEXT_PUBLIC_APP_URL || ''}`;

                await ctx.reply(infoMessage, { parse_mode: 'Markdown' });
                break;
            }

            case ' Admin Panel':
            case 'Admin Panel': {
                const adminUserId = ctx.from?.id;
                if (adminUserId) {
                    manager.pendingStockUpdates.delete(adminUserId);
                    logger.dev('[Bot] Admin Panel clicked - cleared pendingStockUpdates for:', adminUserId);
                }
                await AdminHandler.showAdminMenu(ctx, manager);
                break;
            }
            case 'Kembali ke Menu Admin':
                await AdminHandler.showAdminMenu(ctx, manager);
                break;
            case 'Menu Utama':
            case 'Kembali ke Menu':
            case 'Kembali ke Menu':
            case 'Kembali ke Menu Utama': {
                const uid = ctx.from?.id;
                if (uid) {
                    manager.pendingVariantData?.delete(uid);
                }
                await handlers.showMainMenu(ctx, manager);
                break;
            }
            case ' Profil Saya':
                await UserHandler.handleProfile(ctx);
                break;
            case ' Hubungi Admin':
                await handlers.handleContactAdmin(ctx);
                break;
            case ' Riwayat Lengkap':
                await UserHandler.handleBalanceHistory(ctx, manager);
                break;
            case ' Batal Pembelian':
                await handlers.showMainMenu(ctx, manager);
                break;
            case ' Batal Top Up':
                await handlers.showMainMenu(ctx, manager);
                break;
            case ' Input Manual':
                await UserHandler.handleInputManualTopup(ctx, manager);
                break;
            case ' Batal Input Manual':
                if (ctx.from?.id) {
                    manager.pendingTopupAmounts.delete(ctx.from.id);
                }
                await UserHandler.handleTopUpSaldo(ctx, manager);
                break;

            case ' Batal Broadcast':
                manager.waitingForBroadcast.delete(ctx.from?.id || 0);
                await AdminHandler.showAdminMenu(ctx, manager);
                break;
            case ' Ya, Buat Varian':
                await CallbackHandler.handleCreateVariant(ctx, manager);
                break;
            case ' Tidak, Ulangi':
                await CallbackHandler.handleRetryVariantInput(ctx, manager);
                break;

            case ' Batal Upload':
                await FileHandler.handleCancelBulkVariantUpload(ctx, manager);
                break;
            case ' Lihat Semua Varian':
                await CallbackHandler.handleShowAllVariants(ctx, manager);
                break;
            case ' Tambah Varian Baru':
                await CallbackHandler.handleAddVariantFromStock(ctx, manager);
                break;
            case ' Upload Akun Varian':
                await FileHandler.handleVariantAccountUpload(ctx, manager);
                break;
            case ' Kembali ke Daftar Produk':
                await ProductHandler.handleStockQuantityManagement(ctx, manager);
                break;
            case ' Kembali ke Produk':
                await CallbackHandler.handleBackToProduct(ctx, manager);
                break;
            case ' Pilih Varian Lain':
                await FileHandler.handleVariantAccountUpload(ctx, manager);
                break;
            case ' Batal':
                await ProductHandler.handleStockQuantityManagement(ctx, manager);
                break;
            case ' Pilih Produk Lain':
                await ProductHandler.handleStockQuantityManagement(ctx, manager);
                break;
            case ' Ya, Upload Semua':
                logger.dev('[Bot] User clicked " Ya, Upload Semua"');
                logger.dev('[Bot] Current time:', new Date().toISOString());

                const uploadUserId = ctx.from?.id;
                if (uploadUserId) {
                    const quickCheck = manager.pendingBulkUploads.get(uploadUserId);
                    logger.dev('[Bot] Quick state check - data exists:', quickCheck ? 'Yes' : 'No');
                    logger.dev('[Bot] Quick state check - data:', quickCheck);
                }

                await FileHandler.handleConfirmVariantAccountUpload(ctx, manager);
                break;
            case ' Kembali ke Daftar Varian':
                await CallbackHandler.handleShowAllVariants(ctx, manager);
                break;

            default:
                logger.dev('[Bot] Default case - unhandled text:', JSON.stringify(text), 'length:', text.length);

                if (text.includes('Saldo:')) {
                    await UserHandler.handleSaldoMenu(ctx, manager);
                    return;
                }

                const userId = ctx.from?.id;
                if (userId && manager.pendingTopupAmounts.has(userId)) {
                    await UserHandler.handleManualTopupInput(ctx, text, manager);
                    return;
                }

                if (userId) {
                    const variantAction = manager.pendingVariantActions?.get(userId);
                    if (variantAction?.action === 'select_variant_for_accounts_from_list') {
                        await CallbackHandler.handleVariantSelectionFromList(ctx, text, manager);
                        return;
                    }
                }

                if (userId && manager.pendingStockUpdates.has(userId)) {
                    const handled = await AdminHandler.handleAdminStockInput(ctx, manager, text);
                    if (handled) return;

                    await ProductHandler.handleStockUpdateInput(ctx, text, manager);
                    return;
                }

                const bulkUploadData = userId ? manager.pendingBulkUploads.get(userId) : null;
                if (bulkUploadData && typeof bulkUploadData === 'object' && bulkUploadData.type === 'variant_accounts') {
                    await FileHandler.handleVariantAccountManualInput(ctx, text, manager);
                    return;
                }

                if (/^\d+$/.test(text)) {
                    logger.dev('[Bot] Number selected:', text);

                    const productMap = userId ? manager.productMappings.get(userId) : null;
                    const variantMap = userId ? manager.variantMappings.get(`${userId}_variants`) : null;

                    logger.dev('[Bot] Debug mappings:', {
                        hasProductMap: !!productMap,
                        hasVariantMap: !!variantMap,
                        productMapKeys: productMap ? Object.keys(productMap) : [],
                        variantMapHasVariants: variantMap?.variants ? variantMap.variants.length : 0
                    });

                    if (productMap && productMap[text]) {
                        logger.dev('[Bot] Found product mapping for number:', text);
                        await ProductHandler.handleNumberSelection(ctx, text, manager);
                        return;
                    }

                    if (variantMap && variantMap.variants) {
                        logger.dev('[Bot] Found variant mapping for number:', text);
                        await ProductHandler.handleNumberSelection(ctx, text, manager);
                        return;
                    }

                    const variantAction = userId ? manager.pendingVariantActions?.get(userId) : null;
                    if (variantAction) {
                        logger.dev('[Bot] Found admin action for number:', text);
                        await ProductHandler.handleNumberSelection(ctx, text, manager);
                        return;
                    }

                    if (manager.waitingForBroadcast.has(ctx.from?.id || 0)) {
                        logger.dev('[Bot] Handling as broadcast message (number):', text);
                        await handlers.handleBroadcastMessage(ctx, text, manager);
                        return;
                    }

                    logger.dev(' [Bot] No context found for number:', text);
                    ctx.reply(' Nomor tidak valid. Pastikan Anda dalam konteks yang benar (pilih produk/varian).');
                    return;
                }

                if (manager.waitingForBroadcast.has(ctx.from?.id || 0)) {
                    await handlers.handleBroadcastMessage(ctx, text, manager);
                    return;
                }

                const variantData = userId ? manager.pendingVariantData?.get(userId) : null;
                if (variantData?.step === 'waiting_variant_data') {
                    await CallbackHandler.handleVariantDataInput(ctx, text, manager);
                    return;
                }

                if (text.includes('') && text.includes('Rp')) {
                    await ProductHandler.handleProductSelection(ctx, text, manager);
                } else if (text.includes('(i)') && text.includes('Rp')) {
                    await ProductHandler.handleProductInfo(ctx, text, manager);
                } else if (text.startsWith(' Beli ')) {
                    await OrderHandler.handlePurchaseConfirmation(ctx, text, manager);
                } else if (text.startsWith(' Top Up Rp ') || text.startsWith(' Rp ')) {
                    await UserHandler.handleTopUpAmount(ctx, text, manager);
                } else if (text === ' Cek Status Pembayaran' || text === 'Refresh Status') {
                    await OrderHandler.handleCheckPaymentStatusFromKeyboard(ctx, manager);
                } else if (text === 'Kirim Ulang QR') {
                    await CallbackHandler.handleResendQR(ctx, manager);
                } else if (text === ' Belanja Lagi') {
                    await ProductHandler.handleProductCategories(ctx, manager);
                } else if (text === ' Kurangi') {
                    await CallbackHandler.handleQuantityAdjustment(ctx, 'decrease', manager);
                } else if (text === ' Tambah') {
                    await CallbackHandler.handleQuantityAdjustment(ctx, 'increase', manager);
                } else if (text === ' Bayar dengan Saldo') {
                    await CallbackHandler.handleBalancePayment(ctx, manager);
                } else if (text === ' Bayar dengan QRIS') {
                    await CallbackHandler.handleQRISPayment(ctx, manager);
                } else if (text.startsWith(' Saldo: Rp ')) {
                    await UserHandler.handleBalance(ctx, manager);
                } else if (text.startsWith(' ')) {
                    await OrderHandler.handleOrderDetail(ctx, text, manager);
                } else if (text === 'Refresh Riwayat' || text === ' Kembali ke Riwayat') {
                    await OrderHandler.handleMyOrders(ctx, manager);
                } else if (text.startsWith(' ') || text.startsWith('(i) ')) {
                    logger.dev('[Bot] Product button clicked:', text);
                    const productMatch = text.match(/(?:|\(i\)) (.+) - Rp .+ \((PILIH|INFO)\)/);
                    if (productMatch) {
                        const productName = productMatch[1];
                        logger.dev('[Bot] Parsed product name:', productName);
                        await ProductHandler.handleProductDetail(ctx, productName, undefined, manager);
                    } else {
                        logger.dev('[Bot] Trying fallback parsing for:', text);
                        await handlers.showMainMenu(ctx, manager);
                    }
                } else {
                    await handlers.showMainMenu(ctx, manager);
                }
                break;
        }
    } catch (error) {
        logger.error('Error in handleTextMessage:', error);
        ctx.reply(' Terjadi kesalahan. Silakan coba lagi.');
    }
}
