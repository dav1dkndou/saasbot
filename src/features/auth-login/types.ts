export interface LoginCredentials {
  email: string
  password: string
  captchaToken?: string | null
}

export interface LoginResponse {
  id: string
  email: string
  full_name?: string
  avatar_url?: string
  subscription_plan?: string
  subscription_status?: string
  balance?: number
}

export interface LoginFormErrors {
  email: string
  password: string
}

export interface LoginState {
  isLoading: boolean
  error: string | null
  showPassword: boolean
}
