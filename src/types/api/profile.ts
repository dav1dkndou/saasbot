export type SubscriptionStatus = 'active' | 'trial' | 'suspended' | 'cancelled'
export type ProfileTimestamp = string

export interface ApiErrorResponse {
  success: boolean
  error?: string
}

export interface ApiDataResponse<T> extends ApiErrorResponse {
  data: T
}

export interface UserProfile {
  id: string
  user_id: string
  email: string
  full_name: string
  username?: string
  avatar_url?: string
  phone?: string
  subscription_status: SubscriptionStatus
  subscription_plan: string
  subscription_expires_at?: ProfileTimestamp
  balance: number
  total_spent: number
  created_at: ProfileTimestamp
  updated_at: ProfileTimestamp
}

export type ProfileResponse = ApiDataResponse<UserProfile>

export interface ProfileUpdatePayload {
  profile: UserProfile
  message: string
  emailChanged: boolean
}

export type ProfileUpdateResponse = ApiDataResponse<ProfileUpdatePayload>
