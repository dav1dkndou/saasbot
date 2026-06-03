import { apiInstance } from '@/lib/axios'

export interface VerifySuperAdminResponse {
  authorized: boolean
  error?: string
}

export interface HeartbeatResponse {
  success: boolean
}

const VERIFY_SUPER_ADMIN_ENDPOINT = '/api/super-admin/auth/verify'
const AUTH_HEARTBEAT_ENDPOINT = '/api/auth/heartbeat'
const UNAUTHORIZED_SUPER_ADMIN_RESPONSE: VerifySuperAdminResponse = { authorized: false }

const requestSuperAdminVerification = async (): Promise<VerifySuperAdminResponse> => {
  const response = await apiInstance.get<VerifySuperAdminResponse>(VERIFY_SUPER_ADMIN_ENDPOINT, {
    validateStatus: (status) => status === 200 || status === 401,
    withCredentials: true
  })

  if (response.status === 401) {
    return UNAUTHORIZED_SUPER_ADMIN_RESPONSE
  }

  return response.data
}

export async function verifySuperAdmin(): Promise<VerifySuperAdminResponse> {
  try {
    return await requestSuperAdminVerification()
  } catch {
    return UNAUTHORIZED_SUPER_ADMIN_RESPONSE
  }
}

export async function sendHeartbeat(): Promise<HeartbeatResponse> {
  const { data } = await apiInstance.post<HeartbeatResponse>(AUTH_HEARTBEAT_ENDPOINT)
  return data
}
