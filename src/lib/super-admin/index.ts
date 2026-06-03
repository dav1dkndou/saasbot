import { NextRequest } from 'next/server'
import { createServiceRoleSupabase } from '@/lib/supabase'
import { verifySuperAdminSession } from '@/lib/super-admin-auth'

type SuperAdminUser = {
  id: string
  email: string
}

export class SuperAdminUnauthorizedError extends Error {
  constructor() {
    super('Unauthorized')
    this.name = 'SuperAdminUnauthorizedError'
  }
}

function buildSuperAdminUser(userId: string, email: string): SuperAdminUser {
  return {
    id: userId,
    email
  }
}

export async function assertSuperAdmin(req: NextRequest) {
  const session = await verifySuperAdminSession(req)

  if (!session) {
    throw new SuperAdminUnauthorizedError()
  }

  const supabaseSrv = createServiceRoleSupabase()
  const user = buildSuperAdminUser(session.userId, session.email)

  return { supabaseSrv, user, session }
}

export async function csvResponse(filename: string, rows: Array<Record<string, unknown>>) {
  const { createSafeCSVResponse } = await import('@/lib/compression-utils')
  return createSafeCSVResponse(rows, filename)
}

