import { Context } from 'telegraf';
import { TelegramBotManager } from '..';
import type { VariantUploadData, ImportedAccount, BulkUploadResult } from './file/shared';
import {
    handleBulkUploadRequest as handleBulkUploadRequestDomain,
    handleDocumentUpload as handleDocumentUploadDomain
} from './file/product-bulk-upload';
import {
    handleBulkVariantUploadFile as handleBulkVariantUploadFileDomain,
    handleConfirmBulkVariantUpload as handleConfirmBulkVariantUploadDomain,
    handleCancelBulkVariantUpload as handleCancelBulkVariantUploadDomain
} from './file/variant-bulk';
import {
    handleVariantAccountUpload as handleVariantAccountUploadDomain,
    handleVariantAccountUploadFile as handleVariantAccountUploadFileDomain,
    handleConfirmVariantAccountUpload as handleConfirmVariantAccountUploadDomain,
    handleUploadFileToVariant as handleUploadFileToVariantDomain,
    handleVariantAccountManualInput as handleVariantAccountManualInputDomain
} from './file/variant-accounts';
import {
    parseVariantsFromFileWithDetails as parseVariantsFromFileWithDetailsDomain,
    parseCSVLine as parseCSVLineDomain,
    parseAccountsFromFile as parseAccountsFromFileDomain,
    processBulkAccountUpload as processBulkAccountUploadDomain
} from './file/shared';

export class FileHandler {
    static async handleBulkUploadRequest(ctx: Context, productId: string, manager: TelegramBotManager) {
        return handleBulkUploadRequestDomain(ctx, productId, manager);
    }

    static async handleDocumentUpload(ctx: Context, manager: TelegramBotManager) {
        return handleDocumentUploadDomain(ctx, manager, {
            handleBulkVariantUploadFile: this.handleBulkVariantUploadFile.bind(this),
            handleVariantAccountUploadFile: this.handleVariantAccountUploadFile.bind(this)
        });
    }

    static async handleBulkVariantUploadFile(ctx: Context, manager: TelegramBotManager) {
        return handleBulkVariantUploadFileDomain(ctx, manager);
    }

    static async handleVariantAccountUpload(ctx: Context, manager: TelegramBotManager) {
        return handleVariantAccountUploadDomain(ctx, manager);
    }

    static async handleVariantAccountUploadFile(ctx: Context, uploadData: VariantUploadData, manager: TelegramBotManager) {
        return handleVariantAccountUploadFileDomain(ctx, uploadData, manager);
    }

    static async handleConfirmVariantAccountUpload(ctx: Context, manager: TelegramBotManager) {
        return handleConfirmVariantAccountUploadDomain(ctx, manager);
    }

    static parseVariantsFromFileWithDetails(fileContent: string): {
        variants: { product_id: string; name: string; description: string; price: number; stock_quantity: number }[];
        totalLines: number;
        emptyLines: number;
        headerLines: number;
        errorCount: number;
        errors: string[];
    } {
        return parseVariantsFromFileWithDetailsDomain(fileContent);
    }

    static parseCSVLine(line: string, delimiter: string): string[] {
        return parseCSVLineDomain(line, delimiter);
    }

    static async handleConfirmBulkVariantUpload(ctx: Context, manager: TelegramBotManager) {
        return handleConfirmBulkVariantUploadDomain(ctx, manager);
    }

    static async handleCancelBulkVariantUpload(ctx: Context, manager: TelegramBotManager) {
        return handleCancelBulkVariantUploadDomain(ctx, manager);
    }

    static async parseAccountsFromFile(fileContent: string, fileName: string): Promise<ImportedAccount[]> {
        return parseAccountsFromFileDomain(fileContent, fileName);
    }

    static async processBulkAccountUpload(productId: string, accounts: ImportedAccount[], manager: TelegramBotManager): Promise<BulkUploadResult> {
        return processBulkAccountUploadDomain(productId, accounts, manager);
    }

    static async handleUploadFileToVariant(ctx: Context, variantId: string, manager: TelegramBotManager) {
        return handleUploadFileToVariantDomain(ctx, variantId, manager);
    }

    static async handleVariantAccountManualInput(ctx: Context, text: string, manager: TelegramBotManager) {
        return handleVariantAccountManualInputDomain(ctx, text, manager);
    }
}
