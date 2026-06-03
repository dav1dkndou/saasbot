import { NextRequest } from 'next/server'
import { AuthService } from '@/services/auth'
import { withErrorHandler, successResponse } from '@/features/common'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

function buildLogoutResponse() {
  const response = successResponse({
    data: { message: 'Logged out successfully' },
  })
  response.cookies.delete('super-admin-session')
  return response
}

export const POST = withErrorHandler(async (_request: NextRequest) => {
  await AuthService.logout()

  return buildLogoutResponse()
})

export const GET = POST
