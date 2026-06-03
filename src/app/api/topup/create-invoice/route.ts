import { errorResponse } from '@/features/common'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

export async function POST() {
  return errorResponse('Deprecated endpoint - use /api/topup/create-invoice-sakurupiah', 410)
}
