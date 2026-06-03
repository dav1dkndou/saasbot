export interface AuthCallbackParams {
  code?: string | null
  next?: string | null
  type?: string | null
}

export interface HashTokens {
  accessToken: string | null
  refreshToken: string | null
  recoveryType: string | null
}

export interface SuperAdminCheck {
  id: string
  status: string
  email: string
}
