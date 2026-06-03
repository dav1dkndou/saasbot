import { createServerSupabase } from '@/lib/supabase'
import { formatCurrency } from '@/lib/formatters'
import { getInternalApiUrl } from '@/lib/url-utils'
import type {
    GenerateInvoiceParams,
    TransactionData,
    SystemSettings,
    CompanyConfig,
} from './types'

const DEFAULT_SITE_NAME = 'SekaliPanel'
const DEFAULT_PRIMARY_COLOR = '#4f46e5'
const DEFAULT_SECONDARY_COLOR = '#7c3aed'
const DEFAULT_ACCENT_COLOR = '#059669'

class InvoicesService {
    private toSiteSlug(name: string): string {
        return name.toLowerCase().replace(/\s+/g, '')
    }

    private buildSupportEmail(siteName: string): string {
        return `support@${this.toSiteSlug(siteName)}.com`
    }

    private buildWebsite(siteName: string): string {
        return `www.${this.toSiteSlug(siteName)}.com`
    }

    private calculateSubtotal(transaction: TransactionData): number {
        return transaction.order_items?.reduce((total, item) => total + item.total, 0) || 0
    }

    private async fetchSystemSettings(): Promise<SystemSettings> {
        try {
            const settingsResponse = await fetch(getInternalApiUrl('/api/system-settings'), {
                method: 'GET',
                headers: { 'Content-Type': 'application/json' },
            })

            if (!settingsResponse.ok) {
                return {}
            }

            const settingsResult = await settingsResponse.json()
            if (!settingsResult.success) {
                return {}
            }

            return settingsResult.data || {}
        } catch (error) {
            console.error('Error fetching system settings:', error)
            return {}
        }
    }

    private getCustomerName(transaction: TransactionData): string {
        const customer = transaction.customers
        if (customer?.first_name) {
            return `${customer.first_name}${customer.last_name ? ' ' + customer.last_name : ''}`
        }
        return transaction.user_name || 'Customer'
    }

    private getStatusColors(
        status: string
    ): { bg: string; text: string } {
        const statusColors: Record<string, { bg: string; text: string }> = {
            completed: { bg: '#d1fae5', text: '#065f46' },
            pending: { bg: '#fef3c7', text: '#92400e' },
            failed: { bg: '#fecaca', text: '#991b1b' },
            cancelled: { bg: '#f3f4f6', text: '#374151' },
        }
        return statusColors[status] || statusColors.pending
    }

    private buildCompanyConfig(systemSettings: SystemSettings): CompanyConfig {
        const siteName = systemSettings.site_name?.value || DEFAULT_SITE_NAME
        const primaryColor = systemSettings.primary_color?.value || DEFAULT_PRIMARY_COLOR
        const secondaryColor = systemSettings.secondary_color?.value || DEFAULT_SECONDARY_COLOR

        return {
            name: siteName,
            slogan: 'Premium Digital Solutions Provider',
            email: systemSettings.footer_contact_email?.value || this.buildSupportEmail(siteName),
            website: this.buildWebsite(siteName),
            logoText: siteName.substring(0, 2).toUpperCase(),
            primaryColor,
            secondaryColor,
            accentColor: DEFAULT_ACCENT_COLOR,
        }
    }

    async generateInvoice(params: GenerateInvoiceParams): Promise<string> {
        const { transactionId } = params
        const supabase = await createServerSupabase()

        const { data: transaction, error: transactionError } = await supabase
            .from('orders')
            .select(
                `
        *,
        order_items (
          id,
          product_name,
          variant_name,
          quantity,
          price,
          total,
          product_variants (
            name,
            description
          )
        ),
        customers (
          first_name,
          last_name,
          email,
          username
        )
      `
            )
            .eq('id', transactionId)
            .single()

        if (transactionError || !transaction) {
            throw new Error(
                `Transaction not found: ${transactionError?.message || 'No data'}`
            )
        }

        const systemSettings = await this.fetchSystemSettings()

        const companyConfig = this.buildCompanyConfig(systemSettings)
        const typedTransaction = transaction as unknown as TransactionData

        return this.buildInvoiceHtml(typedTransaction, companyConfig)
    }

    private buildInvoiceHtml(
        transaction: TransactionData,
        companyConfig: CompanyConfig
    ): string {
        const invoiceDate = new Date(transaction.created_at).toLocaleDateString(
            'id-ID',
            {
                weekday: 'long',
                year: 'numeric',
                month: 'long',
                day: 'numeric',
            }
        )

        const customerName = this.getCustomerName(transaction)
        const currentStatusColor = this.getStatusColors(transaction.status)
        const subtotal = this.calculateSubtotal(transaction)

        return `
<!DOCTYPE html>
<html>
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Invoice - INV-${transaction.order_id || transaction.id}</title>
    <style>
        @import url('https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&display=swap');
        
        * { margin: 0; padding: 0; box-sizing: border-box; }
        
        body {
            font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
            background: #f8fafc;
            color: #1a202c;
            line-height: 1.6;
            min-height: 100vh;
            padding: 40px 20px;
        }
        
        .invoice-container {
            max-width: 800px;
            margin: 0 auto;
            background: white;
            border-radius: 8px;
            box-shadow: 0 4px 12px rgba(59, 130, 246, 0.1);
            border: 1px solid #e5e7eb;
            overflow: hidden;
        }
        
        .invoice-header {
            padding: 32px 32px 24px;
            background: #ffffff;
            border-bottom: 1px solid #e5e7eb;
        }
        
        .header-top {
            display: flex;
            justify-content: space-between;
            align-items: flex-start;
            margin-bottom: 30px;
        }
        
        .company-logo {
            display: flex;
            align-items: center;
            gap: 12px;
        }
        
        .logo-icon {
            width: 48px;
            height: 48px;
            background: #3b82f6;
            border-radius: 8px;
            display: flex;
            align-items: center;
            justify-content: center;
            color: white;
            font-weight: 700;
            font-size: 20px;
        }
        
        .company-details h1 {
            font-size: 24px;
            font-weight: 700;
            color: #1a202c;
            margin-bottom: 4px;
        }
        
        .company-details p {
            color: #64748b;
            font-size: 14px;
            margin-bottom: 2px;
        }
        
        .invoice-title h2 {
            font-size: 32px;
            font-weight: 700;
            color: #1a202c;
            margin-bottom: 8px;
        }
        
        .invoice-meta {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 40px;
            margin-top: 30px;
        }
        
        .invoice-details, .customer-info {
            background: white;
            padding: 24px;
            border-radius: 12px;
            border: 1px solid #e2e8f0;
        }
        
        .section-title {
            font-size: 16px;
            font-weight: 600;
            color: #1a202c;
            margin-bottom: 16px;
            display: flex;
            align-items: center;
            gap: 8px;
        }
        
        .section-title::before {
            content: '';
            width: 4px;
            height: 16px;
            background: #3b82f6;
            border-radius: 2px;
        }
        
        .detail-row {
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-bottom: 8px;
            font-size: 14px;
        }
        
        .detail-label { color: #4b5563; font-weight: 500; }
        .detail-value { color: #111827; font-weight: 600; }
        
        .invoice-body { padding: 40px; }
        
        .items-table {
            width: 100%;
            border-collapse: collapse;
            border-radius: 12px;
            overflow: hidden;
            box-shadow: 0 4px 6px rgba(0, 0, 0, 0.05);
        }
        
        .items-table thead th {
            background: #3b82f6;
            color: white;
            padding: 16px;
            text-align: left;
            font-weight: 600;
            font-size: 14px;
            text-transform: uppercase;
        }
        
        .items-table tbody td {
            padding: 16px;
            border-bottom: 1px solid #e2e8f0;
            font-size: 14px;
        }
        
        .item-name { font-weight: 600; color: #0f172a; margin-bottom: 4px; }
        .item-variant { font-size: 12px; color: #4f46e5; }
        .quantity { text-align: center; font-weight: 600; }
        .price, .total { text-align: right; font-weight: 600; }
        
        .totals-section { display: flex; justify-content: flex-end; margin-bottom: 40px; }
        
        .totals-box {
            background: #f8fafc;
            border: 1px solid #e2e8f0;
            border-radius: 12px;
            padding: 24px;
            min-width: 300px;
        }
        
        .total-row {
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-bottom: 12px;
            font-size: 14px;
        }
        
        .total-row:last-child {
            margin-bottom: 0;
            padding-top: 12px;
            border-top: 2px solid #e2e8f0;
            font-size: 18px;
            font-weight: 700;
        }
        
        .grand-total {
            background: #3b82f6;
            color: white !important;
            padding: 16px;
            border-radius: 8px;
            margin-top: 12px;
        }
        
        .grand-total .total-label,
        .grand-total .total-value { color: white !important; }
        
        .footer {
            background: #f8fafc;
            padding: 32px 40px;
            text-align: center;
            border-top: 1px solid #e2e8f0;
        }
        
        .footer h3 { font-size: 20px; font-weight: 600; color: #1a202c; margin-bottom: 12px; }
        .footer p { color: #64748b; font-size: 14px; margin-bottom: 4px; }
        
        .footer-meta {
            margin-top: 20px;
            padding-top: 20px;
            border-top: 1px solid #e2e8f0;
            display: flex;
            justify-content: space-between;
            font-size: 12px;
            color: #94a3b8;
        }
        
        @media print {
            body { background: white; padding: 0; }
            .invoice-container { box-shadow: none; margin: 0; }
        }
    </style>
</head>
<body>
    <div class="invoice-container">
        <div class="invoice-header">
            <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 32px;">
                <div class="company-logo">
                    <div class="logo-icon">${companyConfig.logoText}</div>
                    <div class="company-details">
                        <h1>${companyConfig.name}</h1>
                        <p>${companyConfig.slogan}</p>
                    </div>
                </div>
                <div style="text-align: right;">
                    <h2 class="invoice-title">INVOICE</h2>
                    <div>INV-${transaction.order_id || transaction.id}</div>
                </div>
            </div>
            
            <div class="invoice-meta">
                <div class="invoice-details">
                    <div class="section-title">Invoice Details</div>
                    <div class="detail-row">
                        <span class="detail-label">Invoice Number</span>
                        <span class="detail-value">INV-${transaction.order_id || transaction.id}</span>
                    </div>
                    <div class="detail-row">
                        <span class="detail-label">Invoice Date</span>
                        <span class="detail-value">${invoiceDate}</span>
                    </div>
                    <div class="detail-row">
                        <span class="detail-label">Payment Method</span>
                        <span class="detail-value">${transaction.payment_method || 'N/A'}</span>
                    </div>
                </div>
                
                <div class="customer-info">
                    <div class="section-title">Bill To</div>
                    <div class="detail-row">
                        <span class="detail-label">Customer</span>
                        <span class="detail-value">${customerName}</span>
                    </div>
                    <div class="detail-row">
                        <span class="detail-label">Status</span>
                        <span style="background-color: ${currentStatusColor.bg}; color: ${currentStatusColor.text}; padding: 4px 12px; border-radius: 16px; font-size: 12px; font-weight: 600; text-transform: uppercase;">${transaction.status}</span>
                    </div>
                    ${transaction.customers?.username ? `
                    <div class="detail-row">
                        <span class="detail-label">Telegram</span>
                        <span class="detail-value">@${transaction.customers.username}</span>
                    </div>
                    ` : ''}
                </div>
            </div>
        </div>

        <div class="invoice-body">
            <div style="margin-bottom: 40px;">
                <div class="section-title">Order Items</div>
                <table class="items-table">
                    <thead>
                        <tr>
                            <th>Product</th>
                            <th style="text-align: center;">Qty</th>
                            <th style="text-align: right;">Price</th>
                            <th style="text-align: right;">Total</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${transaction.order_items
                ?.map(
                    (item) => `
                            <tr>
                                <td>
                                    <div class="item-name">${item.product_name}</div>
                                    ${item.variant_name || item.product_variants?.name ? `<div class="item-variant">${item.variant_name || item.product_variants?.name}</div>` : ''}
                                </td>
                                <td class="quantity">x${item.quantity}</td>
                                <td class="price">${formatCurrency(item.price)}</td>
                                <td class="total">${formatCurrency(item.total)}</td>
                            </tr>
                        `
                )
                .join('') ||
            '<tr><td colspan="4" style="text-align: center; color: #64748b; padding: 40px;">No items found</td></tr>'
            }
                    </tbody>
                </table>
            </div>

            <div class="totals-section">
                <div class="totals-box">
                    <div class="total-row">
                        <span>Subtotal</span>
                        <span>${formatCurrency(subtotal)}</span>
                    </div>
                    ${transaction.admin_fee && transaction.admin_fee > 0
                ? `
                    <div class="total-row">
                        <span>Admin Fee</span>
                        <span>${formatCurrency(transaction.admin_fee)}</span>
                    </div>
                    `
                : ''
            }
                    <div class="total-row grand-total">
                        <span>Grand Total</span>
                        <span>${formatCurrency(transaction.total_amount)}</span>
                    </div>
                </div>
            </div>
        </div>

        <div class="footer">
            <h3>Thank you for your business!</h3>
            <p>This is a computer-generated invoice. No signature required.</p>
            <div class="footer-meta">
                <span>Generated on ${new Date().toLocaleDateString('id-ID')} at ${new Date().toLocaleTimeString('id-ID')}</span>
                <span>${companyConfig.name} ${new Date().getFullYear()}</span>
            </div>
        </div>
    </div>
</body>
</html>`
    }
}

export const invoicesService = new InvoicesService()
