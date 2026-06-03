import { apiInstance } from '@/lib/axios'

export interface CreateSuperAdminSessionParams {
  userId: string
  email: string
  superAdminId: string
}

export interface CreateSuperAdminSessionResponse {
  success: boolean
  message?: string
}

const CREATE_SUPER_ADMIN_SESSION_ENDPOINT = '/api/super-admin/auth/create-session'

const requestSuperAdminSessionCreation = async (
  params: CreateSuperAdminSessionParams
): Promise<CreateSuperAdminSessionResponse> => {
  const { data } = await apiInstance.post<CreateSuperAdminSessionResponse>(
    CREATE_SUPER_ADMIN_SESSION_ENDPOINT,
    params
  )

  return data
}

export async function createSuperAdminSession(
  params: CreateSuperAdminSessionParams
): Promise<CreateSuperAdminSessionResponse> {
  return requestSuperAdminSessionCreation(params)
}
