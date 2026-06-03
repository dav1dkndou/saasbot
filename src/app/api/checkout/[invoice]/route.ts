import { NextRequest } from 'next/server'
import { checkoutService } from '@/services/checkout'
import { successResponse, errorResponse } from '@/features/common'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type GetOrderResult = Awaited<ReturnType<typeof checkoutService.getOrderByInvoice>>

const INVOICE_CACHE_TTL_MS = 20_000

const invoiceCache = new Map<string, { value: GetOrderResult; expiresAt: number }>()
const invoiceInFlight = new Map<string, Promise<GetOrderResult>>()

function nowMs(): number {
  return Date.now()
}

function normalizeInvoice(invoice: string): string {
  return invoice.trim()
}

async function getOrderByInvoiceCached(invoice: string): Promise<GetOrderResult> {
  const key = normalizeInvoice(invoice)
  const ts = nowMs()
  const cached = invoiceCache.get(key)
  if (cached && cached.expiresAt > ts) {
    return cached.value
  }

  const inFlight = invoiceInFlight.get(key)
  if (inFlight) {
    return inFlight
  }

  const request = checkoutService
    .getOrderByInvoice(key)
    .then((value) => {
      invoiceCache.set(key, { value, expiresAt: nowMs() + INVOICE_CACHE_TTL_MS })
      return value
    })
    .finally(() => {
      invoiceInFlight.delete(key)
    })

  invoiceInFlight.set(key, request)
  return request
}

export async function GET(_request: NextRequest, { params }: { params: Promise<{ invoice: string }> }) {
  try {
    const { invoice: rawInvoice } = await params
    const invoice = normalizeInvoice(rawInvoice || '')

    if (!invoice) {
      return errorResponse('Invoice parameter is required', 400)
    }

    const result = await getOrderByInvoiceCached(invoice)

    if (!result.success) {
      const status = result.error === 'Order not found' ? 404 : 500
      return errorResponse(result.error || 'Failed to get order', status)
    }

    return successResponse({ order: result.order })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Internal server error'
    return errorResponse(message, 500)
  }
}
