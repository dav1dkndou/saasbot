import { NextRequest } from 'next/server'
import { createServiceRoleSupabase } from '@/lib/supabase'
import { verifySuperAdminSession } from '@/lib/super-admin-auth'

type SafeCSVResponseFactory = (rows: Array<Record<string, unknown>>, filename: string) => Response

let safeCSVResponseFactoryPromise: Promise<SafeCSVResponseFactory> | null = null

async function getSafeCSVResponseFactory(): Promise<SafeCSVResponseFactory> {
  if (!safeCSVResponseFactoryPromise) {
    safeCSVResponseFactoryPromise = import('@/lib/compression-utils').then((mod) => mod.createSafeCSVResponse)
  }

  return safeCSVResponseFactoryPromise
}

export class SuperAdminUnauthorizedError extends Error {
  constructor() {
    super('Unauthorized')
    this.name = 'SuperAdminUnauthorizedError'
  }
}

export async function assertSuperAdmin(req: NextRequest) {
  const session = await verifySuperAdminSession(req)
  if (!session) {
    throw new SuperAdminUnauthorizedError()
  }

  const supabaseSrv = createServiceRoleSupabase()

  const user = {
    id: session.userId,
    email: session.email
  }

  return { supabaseSrv, user, session }
}

export async function csvResponse(filename: string, rows: Array<Record<string, unknown>>) {
  const createSafeCSVResponse = await getSafeCSVResponseFactory()
  return createSafeCSVResponse(rows, filename)
}
