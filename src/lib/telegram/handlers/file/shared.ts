import { Context } from 'telegraf';
import { logger } from '@/lib/logger';
import { TelegramBotManager } from '../..';
import { maskEmail, sanitizeCredentialsForImport } from '@/lib/security-utils';
import { getInternalApiUrl } from '@/lib/url-utils';
import type { DbVariant } from '../../types';

export type TelegramDocument = {
    file_id: string;
    file_name?: string;
    file_size?: number;
};

export type ImportedAccount = {
    email: string;
    password: string;
    additional_info?: string;
};

export type VariantUploadData = {
    variant?: DbVariant;
    product?: { id: string; name: string };
    [key: string]: unknown;
};

export type BulkUploadResult = {
    success: number;
    failed: number;
    duplicates: number;
};

export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;
export const MAX_VARIANTS_PER_UPLOAD = 100;
export const MAX_ACCOUNTS_PER_FILE = 1000;
export const MAX_ACCOUNTS_MANUAL_INPUT = 50;
const TXT_CSV_FILE_PATTERN = /\.(txt|csv)$/i;

export function getTelegramId(ctx: Context): number | null {
    return ctx.from?.id ?? null;
}

export function isAdmin(telegramId: number, manager: TelegramBotManager): boolean {
    return manager.adminUsers.has(telegramId);
}

export function getDocumentFromMessage(ctx: Context): TelegramDocument | undefined {
    return (ctx.message as Record<string, unknown> | undefined)?.document as TelegramDocument | undefined;
}

export function isSupportedTextOrCsv(fileName: string): boolean {
    return TXT_CSV_FILE_PATTERN.test(fileName);
}

export function parseCSVLine(line: string, delimiter: string): string[] {
    const result: string[] = [];
    let current = '';
    let inQuotes = false;
    let i = 0;

    while (i < line.length) {
        const char = line[i];
        const nextChar = line[i + 1];

        if (char === '"') {
            if (inQuotes && nextChar === '"') {
                current += '"';
                i += 2;
            } else {
                inQuotes = !inQuotes;
                i++;
            }
        } else if (char === delimiter && !inQuotes) {
            result.push(current.trim());
            current = '';
            i++;
        } else {
            current += char;
            i++;
        }
    }
    result.push(current.trim());

    return result;
}

export async function parseAccountsFromFile(fileContent: string, fileName: string): Promise<ImportedAccount[]> {
    const accounts: ImportedAccount[] = [];

    try {
        if (fileName.toLowerCase().endsWith('.csv')) {
            const lines = fileContent.split(/\r?\n/).filter(line => line.trim());
            const header = lines[0]?.toLowerCase() || '';
            const startIndex = header.includes('email') || header.includes('username') ? 1 : 0;

            for (let i = startIndex; i < lines.length; i++) {
                const line = lines[i].trim();
                if (!line) continue;
                const parts = line.split(',').map(part => part.trim().replace(/"/g, ''));
                if (parts.length >= 2) {
                    accounts.push({
                        email: parts[0],
                        password: parts[1],
                        additional_info: parts[2] || undefined
                    });
                }
            }
        } else {
            const lines = fileContent.split(/\r?\n/).filter(line => line.trim());

            for (const line of lines) {
                const trimmedLine = line.trim();
                if (!trimmedLine || trimmedLine.startsWith('#')) continue;

                let parts: string[] = [];
                if (trimmedLine.includes('|')) {
                    parts = trimmedLine.split('|');
                } else if (trimmedLine.includes(':')) {
                    parts = trimmedLine.split(':');
                } else if (trimmedLine.includes(',')) {
                    parts = trimmedLine.split(',');
                } else if (trimmedLine.includes(';')) {
                    parts = trimmedLine.split(';');
                } else if (trimmedLine.includes('\t')) {
                    parts = trimmedLine.split('\t');
                } else if (trimmedLine.includes(' ')) {
                    const spaceParts = trimmedLine.split(/\s+/);
                    if (spaceParts.length >= 2 && spaceParts.length <= 3) {
                        parts = spaceParts;
                    }
                }

                if (parts.length >= 2) {
                    accounts.push({
                        email: parts[0].trim(),
                        password: parts[1].trim(),
                        additional_info: parts.slice(2).join(' ').trim() || undefined
                    });
                }
            }
        }
        return accounts
            .map(account => {
                const sanitized = sanitizeCredentialsForImport(account.email, account.password);
                if (sanitized.valid) {
                    return {
                        email: sanitized.email,
                        password: sanitized.password,
                        additional_info: account.additional_info
                    };
                }
                logger.warn(`[Bot] Invalid account skipped: ${maskEmail(account.email)} - ${sanitized.error}`);
                return null;
            })
            .filter((account): account is NonNullable<typeof account> => account !== null);
    } catch (error) {
        logger.error('Error parsing accounts file:', error);
        return [];
    }
}

export async function processBulkAccountUpload(productId: string, accounts: ImportedAccount[], manager: TelegramBotManager): Promise<BulkUploadResult> {
    try {
        const response = await fetch(getInternalApiUrl('/api/products/bulk-upload-accounts'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                product_id: productId,
                accounts: accounts,
                bot_token: manager.config.token
            })
        });

        const apiResult = await response.json();

        if (!apiResult.success) {
            throw new Error(apiResult.error || 'API call failed');
        }

        return {
            success: apiResult.data.success || 0,
            failed: apiResult.data.failed || 0,
            duplicates: apiResult.data.duplicates || 0
        };
    } catch (error) {
        logger.error('Error in processBulkAccountUpload:', error);
        return {
            success: 0,
            failed: accounts.length,
            duplicates: 0
        };
    }
}

export function parseVariantsFromFileWithDetails(fileContent: string): {
    variants: { product_id: string; name: string; description: string; price: number; stock_quantity: number }[];
    totalLines: number;
    emptyLines: number;
    headerLines: number;
    errorCount: number;
    errors: string[];
} {
    logger.dev('[VariantParser] Starting detailed parse');

    const variants: { product_id: string; name: string; description: string; price: number; stock_quantity: number }[] = [];
    const errors: string[] = [];
    let headerLines = 0;
    const allLines = fileContent.split(/\r?\n/);
    const emptyLines = allLines.length - allLines.filter(line => line.trim()).length;
    const lines = allLines.filter(line => line.trim());

    logger.dev('[VariantParser] File stats:', {
        totalLines: allLines.length,
        emptyLines,
        nonEmptyLines: lines.length
    });

    for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim();
        const lineNumber = i + 1;

        try {
            const lowerLine = line.toLowerCase();
            if (lowerLine.includes('product_id') || lowerLine.includes('variant_name') || lowerLine.includes('description') || lowerLine.includes('price') || lowerLine.includes('stock')) {
                logger.dev(` [VariantParser] Header detected at line ${lineNumber}`);
                headerLines++;
                continue;
            }
            let parts: string[] = [];
            if (line.includes(',')) {
                parts = parseCSVLine(line, ',');
            } else if (line.includes(';')) {
                parts = parseCSVLine(line, ';');
            } else if (line.includes('|')) {
                parts = parseCSVLine(line, '|');
            } else if (line.includes('\t')) {
                parts = parseCSVLine(line, '\t');
            } else {
                parts = parseCSVLine(line, ',');
            }
            if (parts.length < 3) {
                errors.push(`Line ${lineNumber}: Insufficient fields (${parts.length}/3 minimum)`);
                continue;
            }

            const productId = parts[0]?.trim() || '';
            const variantName = parts[1]?.trim() || '';
            const description = parts[2]?.trim() || '';
            const priceStr = parts[3]?.trim() || '0';
            const stockStr = parts[4]?.trim() || '0';
            if (!productId) {
                errors.push(`Line ${lineNumber}: Product ID is empty`);
                continue;
            }

            const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
            if (!uuidRegex.test(productId)) {
                errors.push(`Line ${lineNumber}: Invalid product ID format: ${productId}`);
                continue;
            }
            if (!variantName) {
                errors.push(`Line ${lineNumber}: Variant name is empty`);
                continue;
            }
            const price = parseFloat(priceStr.replace(/[^\d.-]/g, ''));
            if (isNaN(price) || price <= 0) {
                errors.push(`Line ${lineNumber}: Invalid price "${priceStr}"`);
                continue;
            }
            const stockQuantity = parseInt(stockStr.replace(/[^\d-]/g, ''));
            if (isNaN(stockQuantity) || stockQuantity < 0) {
                errors.push(`Line ${lineNumber}: Invalid stock "${stockStr}"`);
                continue;
            }
            variants.push({
                product_id: productId,
                name: variantName,
                description: description,
                price: price,
                stock_quantity: stockQuantity
            });
        } catch (error) {
            errors.push(`Line ${lineNumber}: Parse error - ${error}`);
            continue;
        }
    }

    const result = {
        variants,
        totalLines: allLines.length,
        emptyLines,
        headerLines,
        errorCount: errors.length,
        errors
    };

    logger.dev('[VariantParser] Detailed parse complete:', {
        validVariants: variants.length,
        totalLines: result.totalLines,
        emptyLines: result.emptyLines,
        headerLines: result.headerLines,
        errorCount: result.errorCount
    });

    return result;
}
