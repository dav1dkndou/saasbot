export interface ForgotPasswordRequest {
  email: string
}

export interface ForgotPasswordResponse {
  success: boolean
  message: string
}

export interface ForgotPasswordFormErrors {
  email: string
}

export interface ForgotPasswordState {
  email: string
  isLoading: boolean
  isSuccess: boolean
  error: string | null
}
