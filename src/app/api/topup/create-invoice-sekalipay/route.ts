import { NextRequest, NextResponse } from 'next/server'
import { topupService } from '@/services/topup'
import {
  withErrorHandler,
  parseBody,
  validateRequired,
} from '@/features/common'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type CreateSekalipayInvoiceBody = {
  telegram_user_id: string
  amount: number
  bot_id: string
}

export const POST = withErrorHandler(async (request: NextRequest) => {
  const body = await parseBody<CreateSekalipayInvoiceBody>(request)
  validateRequired(body, ['telegram_user_id', 'amount', 'bot_id'])

  const result = await topupService.createSekalipayInvoice({
    telegram_user_id: body.telegram_user_id,
    amount: body.amount,
    bot_id: body.bot_id,
  })

  return NextResponse.json({
    ...result,
    qr_url: result.qr_link ?? null,
    expires_at: result.expired_at ?? null,
  })
})
