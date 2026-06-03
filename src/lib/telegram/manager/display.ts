import type { BulkPricingTier, DbProduct, DbVariant } from '../types'

const CATEGORY_EMOJI_MAP: Record<string, string> = {
    Streaming: '',
    Music: '',
    Gaming: '',
    Software: '',
    VPN: '',
    'E-Wallet': '',
    Voucher: '',
    'Gift Card': '',
    Cryptocurrency: '₿',
    Education: '',
    Productivity: '',
    Security: ''
}

const OUT_OF_STOCK_LABEL = 'Stok habis'

function getBulkPricingTiers(variant: DbVariant): BulkPricingTier[] {
    return variant.bulk_pricing || []
}

function getDescendingTiers(tiers: BulkPricingTier[]): BulkPricingTier[] {
    return [...tiers].sort((a, b) => b.min_qty - a.min_qty)
}

function getApplicableTier(tiers: BulkPricingTier[], quantity: number): BulkPricingTier | null {
    return tiers.find((tier) => quantity >= tier.min_qty) || null
}

export function getCategoryEmoji(category: string): string {
    return CATEGORY_EMOJI_MAP[category] || ''
}

export function getStockDisplay(product: DbProduct): string {
    if (product.product_type === 'digital') {
        const availableAccounts = product.available_accounts || 0
        return availableAccounts > 0 ? `${availableAccounts} akun tersedia` : OUT_OF_STOCK_LABEL
    }

    const stock = product.stock || 0
    return stock > 0 ? `${stock} unit tersedia` : OUT_OF_STOCK_LABEL
}

export function calculateBulkPrice(
    variant: DbVariant,
    quantity: number
): {
    unitPrice: number
    totalPrice: number
    appliedTier: { min_qty: number; price: number } | null
} {
    const bulkPricing = getBulkPricingTiers(variant)

    if (bulkPricing.length === 0) {
        return {
            unitPrice: variant.price,
            totalPrice: variant.price * quantity,
            appliedTier: null
        }
    }

    const applicableTier = getApplicableTier(getDescendingTiers(bulkPricing), quantity)

    if (applicableTier) {
        return {
            unitPrice: applicableTier.price,
            totalPrice: applicableTier.price * quantity,
            appliedTier: applicableTier
        }
    }

    return {
        unitPrice: variant.price,
        totalPrice: variant.price * quantity,
        appliedTier: null
    }
}

export function formatBulkPricingDisplay(variant: DbVariant, currentQty: number): string {
    const bulkPricing = getBulkPricingTiers(variant)

    if (bulkPricing.length === 0) {
        return ''
    }

    let message = '\n<b>Bulk Pricing:</b>\n\n'

    const defaultTier = {
        min_qty: 1,
        price: variant.price
    }

    const allTiers = [defaultTier, ...bulkPricing]
    const sortedTiers = [...allTiers].sort((a, b) => a.min_qty - b.min_qty)
    const activeTier = getApplicableTier(getDescendingTiers(sortedTiers), currentQty)

    sortedTiers.forEach((tier) => {
        const isActive = activeTier && tier.min_qty === activeTier.min_qty
        const checkmark = isActive ? ' ' : ''
        message += ` ${tier.min_qty}+ = Rp ${tier.price.toLocaleString('id-ID')}/item${checkmark}\n`
    })

    return message
}
