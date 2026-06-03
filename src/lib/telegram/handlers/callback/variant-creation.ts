import { Context } from 'telegraf';
import { logger } from '@/lib/logger';
import { TelegramBotManager } from '../..';
import { getInternalApiUrl } from '@/lib/url-utils';
import type { DbProduct } from '../../types';

export async function startVariantCreationFlow(ctx: Context, product: DbProduct, manager: TelegramBotManager) {
    try {
        const telegramUserId = ctx.from?.id;
        if (!telegramUserId) {
            ctx.reply(' Tidak dapat mengidentifikasi pengguna.');
            return;
        }

        const message =
            ` *TAMBAH VARIAN BARU*\n\n` +
            `╭ - - - - - - - - - - - - - - - - - - - - - ╮\n` +
            `┊ PRODUK TERPILIH \n` +
            `┊ - - - - - - - - - - - - - - - - - - - - - ┊\n` +
            `┊ Produk: ${product.name}\n` +
            `┊ Kategori: ${product.category || 'Umum'}\n` +
            `┊ Harga Dasar: Rp ${Number(product.price).toLocaleString('id-ID')}\n` +
            `╰ - - - - - - - - - - - - - - - - - - - - - ╯\n\n` +
            ` *Masukkan data varian dengan format:*\n\n` +
            `\`nama_varian|deskripsi|harga|stok\`\n\n` +
            ` **Contoh:**\n` +
            `\`1 Profile 30 Hari|Akun premium 1 bulan|45000|20\`\n\n` +
            ` *Tips:*\n` +
            `• Gunakan tanda | (pipe) sebagai pemisah\n` +
            `• Harga dalam angka tanpa titik/koma\n` +
            `• Stok dalam angka\n` +
            `• Deskripsi boleh kosong`;
        manager.pendingVariantData = manager.pendingVariantData || new Map();
        manager.pendingVariantData.set(telegramUserId, {
            product: product,
            step: 'waiting_variant_data'
        });

        const keyboard = [[' Batal', ' Pilih Produk Lain']];

        ctx.reply(message, {
            parse_mode: 'Markdown',
            reply_markup: {
                keyboard: keyboard,
                resize_keyboard: true
            }
        });
    } catch (error) {
        logger.error('Error in startVariantCreationFlow:', error);
        ctx.reply(' Gagal memulai pembuatan varian.');
    }
}

export async function handleVariantDataInput(ctx: Context, text: string, manager: TelegramBotManager) {
    try {
        const telegramUserId = ctx.from?.id;
        if (!telegramUserId) {
            ctx.reply(' Tidak dapat mengidentifikasi pengguna.');
            return;
        }

        const variantData = manager.pendingVariantData?.get(telegramUserId);
        if (!variantData) {
            ctx.reply(' Tidak ada proses pembuatan varian yang aktif.');
            return;
        }
        const parts = text.split('|');
        if (parts.length < 3 || parts.length > 4) {
            ctx.reply(' Format tidak sesuai. Gunakan: nama|deskripsi|harga|stok atau nama|deskripsi|harga');
            return;
        }

        const variantName = parts[0]?.trim();
        const description = parts[1]?.trim() || '';
        const priceStr = parts[2]?.trim();
        const stockStr = parts[3]?.trim() || '0';
        if (!variantName) {
            ctx.reply(' Nama varian tidak boleh kosong.');
            return;
        }

        const price = parseInt(priceStr);
        if (isNaN(price) || price <= 0) {
            ctx.reply(' Harga harus angka positif.');
            return;
        }

        const stock = parseInt(stockStr);
        if (isNaN(stock) || stock < 0) {
            ctx.reply(' Stok harus angka positif atau 0.');
            return;
        }
        const product = variantData.product;
        const confirmMessage =
            ` *KONFIRMASI VARIAN BARU*\n\n` + `╭ - - - - - - - - - - - - - - - - - - - - - ╮\n` + `┊ DATA VARIAN \n` + `┊ - - - - - - - - - - - - - - - - - - - - - ┊\n` + `┊ Produk: ${product.name}\n` + `┊ Nama Varian: ${variantName}\n` + `┊ Deskripsi: ${description || 'Tidak ada'}\n` + `┊ Harga: Rp ${price.toLocaleString('id-ID')}\n` + `┊ Stok: ${stock}\n` + `┊ Status: Aktif\n` + `╰ - - - - - - - - - - - - - - - - - - - - - ╯\n\n` + ` Apakah data sudah benar?`;
        manager.pendingVariantData.set(telegramUserId, {
            ...variantData,
            step: 'confirm_variant',
            variantData: {
                name: variantName,
                description: description,
                price: price,
                stock_quantity: stock
            }
        });

        const keyboard = [[' Ya, Buat Varian', ' Tidak, Ulangi'], [' Kembali ke Menu Admin']];

        ctx.reply(confirmMessage, {
            parse_mode: 'Markdown',
            reply_markup: {
                keyboard: keyboard,
                resize_keyboard: true
            }
        });
    } catch (error) {
        logger.error('Error in handleVariantDataInput:', error);
        ctx.reply(' Gagal memproses data varian.');
    }
}

export async function handleCreateVariant(ctx: Context, manager: TelegramBotManager) {
    try {
        const telegramUserId = ctx.from?.id;
        if (!telegramUserId) {
            ctx.reply(' Tidak dapat mengidentifikasi pengguna.');
            return;
        }

        const variantData = manager.pendingVariantData?.get(telegramUserId);
        if (!variantData || variantData.step !== 'confirm_variant') {
            ctx.reply(' Data varian tidak valid atau sudah kadaluarsa.');
            return;
        }

        const product = variantData.product;
        const variant = variantData.variantData;

        if (!variant) {
            ctx.reply(' Data varian tidak ditemukan.');
            return;
        }

        ctx.reply(' Membuat varian...');
        const response = await fetch(getInternalApiUrl(`/api/products/${product.id}/variants`), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                name: variant.name,
                description: variant.description,
                price: variant.price,
                stock_quantity: variant.stock_quantity,
                is_active: true,
                sort_order: 1,
                bot_access: true
            })
        });

        const result = await response.json();

        if (result.success) {
            ctx.reply(` Varian berhasil dibuat!\n\n Nama: ${variant.name}\n Harga: Rp ${variant.price.toLocaleString('id-ID')}\n Stok: ${variant.stock_quantity}`);
            manager.pendingVariantData.delete(telegramUserId);
        } else {
            ctx.reply(` Gagal membuat varian: ${result.message || 'Kesalahan server'}`);
        }
    } catch (error) {
        logger.error('Error in handleCreateVariant:', error);
        ctx.reply(' Gagal membuat varian.');
    }
}

export async function handleRetryVariantInput(ctx: Context, manager: TelegramBotManager) {
    try {
        const telegramUserId = ctx.from?.id;
        if (!telegramUserId) {
            ctx.reply(' Tidak dapat mengidentifikasi pengguna.');
            return;
        }

        const variantData = manager.pendingVariantData?.get(telegramUserId);
        if (!variantData) {
            ctx.reply(' Tidak ada proses pembuatan varian yang aktif.');
            return;
        }
        manager.pendingVariantData.set(telegramUserId, {
            ...variantData,
            step: 'waiting_variant_data'
        });
        await startVariantCreationFlow(ctx, variantData.product, manager);
    } catch (error) {
        logger.error('Error in handleRetryVariantInput:', error);
        ctx.reply(' Gagal mengulang input varian.');
    }
}
