export type RegisterField = 'fullName' | 'email' | 'password' | 'confirmPassword'

export type RegisterFormErrors = Record<RegisterField, string>

export interface RegisterCredentials {
  fullName: string
  email: string
  password: string
  confirmPassword: string
  captchaToken: string
}

export interface RegisterResponse {
  success: boolean
  message: string
  userId?: string
  email?: string
}

export interface RegisterState {
  isLoading: boolean
  error: string | null
  showPassword: boolean
  showConfirmPassword: boolean
}
