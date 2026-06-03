export type PasswordInput = string

export type ResetPasswordField = 'password' | 'confirmPassword'

export type ResetPasswordFormErrors = Record<ResetPasswordField, string>

export interface ResetPasswordRequest {
  password: PasswordInput
}

export interface ResetPasswordResponse {
  success: boolean
  message?: string
  error?: string
}
