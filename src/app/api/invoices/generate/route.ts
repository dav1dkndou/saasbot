import { NextRequest, NextResponse } from 'next/server'
import { invoicesService } from '@/services/invoices'
import type { GenerateInvoiceParams } from '@/services/invoices'
import {
  withErrorHandler,
  parseBody,
  validateRequired,
} from '@/features/common'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type CacheEntry<T> = {
  data: T
  expiresAt: number
}

const INVOICE_CACHE_TTL_MS = 20_000
const invoiceHtmlCache = new Map<string, CacheEntry<string>>()
const invoiceInFlight = new Map<string, Promise<string>>()

const getCachedInvoiceHtml = (transactionId: string): string | null => {
  const entry = invoiceHtmlCache.get(transactionId)
  if (!entry || entry.expiresAt <= Date.now()) {
    if (entry) {
      invoiceHtmlCache.delete(transactionId)
    }
    return null
  }
  return entry.data
}

const setCachedInvoiceHtml = (transactionId: string, html: string) => {
  invoiceHtmlCache.set(transactionId, {
    data: html,
    expiresAt: Date.now() + INVOICE_CACHE_TTL_MS
  })
}

const getInvoiceHtmlWithCache = async (transactionId: string): Promise<string> => {
  const cached = getCachedInvoiceHtml(transactionId)
  if (cached !== null) {
    return cached
  }

  const inFlightKey = `invoice:${transactionId}`
  const existing = invoiceInFlight.get(inFlightKey)
  if (existing) {
    return existing
  }

  const pending = invoicesService
    .generateInvoice({
      transactionId,
    })
    .then(html => {
      setCachedInvoiceHtml(transactionId, html)
      return html
    })
    .finally(() => {
      invoiceInFlight.delete(inFlightKey)
    })

  invoiceInFlight.set(inFlightKey, pending)
  return pending
}

export const POST = withErrorHandler(async (request: NextRequest) => {
  const body = await parseBody<GenerateInvoiceParams>(request)
  validateRequired(body, ['transactionId'])

  const htmlContent = await getInvoiceHtmlWithCache(body.transactionId)

  return new NextResponse(htmlContent, {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-cache',
    },
  })
})
