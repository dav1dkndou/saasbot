import { createRouteHandlerClient } from '@supabase/auth-helpers-nextjs'
import { cookies } from 'next/headers'
import { AuthenticationError, AuthorizationError, ValidationError } from '@/features/common'

const SUSPENDED_STATUS = 'suspended'

type SupabaseRouteHandlerClient = ReturnType<typeof createRouteHandlerClient>

export interface UserProfile {
  id: string
  user_id: string
  email: string
  full_name: string | null
  avatar_url: string | null
  phone: string | null
  company_name: string | null
  balance: number
  total_spent: number
  subscription_plan: string | null
  subscription_status: string | null
  subscription_expires_at: string | null
  created_at: string
  updated_at: string
}

export interface LoginResult {
  user: UserProfile
  sessionToken: string
}

export interface RegisterResult {
  userId: string
  email: string
  sessionToken: string | null
}

export class AuthService {
  private static getSupabase(): SupabaseRouteHandlerClient {
    return createRouteHandlerClient({ cookies })
  }

  private static async getProfileByUserId(
    supabase: SupabaseRouteHandlerClient,
    userId: string
  ): Promise<UserProfile | null> {
    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('*')
      .eq('user_id', userId)
      .single()

    if (profileError || !profile) {
      return null
    }

    return profile
  }

  private static assertNotSuspended(profile: UserProfile, message: string): void {
    if (profile.subscription_status === SUSPENDED_STATUS) {
      throw new AuthorizationError(message)
    }
  }

  static async login(email: string, password: string): Promise<LoginResult> {
    if (!email || !password) {
      throw new ValidationError('Email and password are required')
    }

    const supabase = this.getSupabase()

    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    })

    if (error) {
      throw new AuthenticationError('Invalid email or password')
    }

    if (!data.session || !data.user) {
      throw new AuthenticationError('Authentication failed')
    }

    const profile = await this.getProfileByUserId(supabase, data.user.id)
    if (!profile) {
      throw new AuthenticationError('User profile not found')
    }

    this.assertNotSuspended(profile, 'Your account has been suspended. Please contact support.')

    return {
      user: profile,
      sessionToken: data.session.access_token,
    }
  }

  static async register(
    email: string,
    password: string,
    fullName?: string
  ): Promise<RegisterResult> {
    if (!email || !password) {
      throw new ValidationError('Email and password are required')
    }

    const supabase = this.getSupabase()

    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          full_name: fullName,
        },
      },
    })

    if (error) {
      if (error.message.includes('already registered')) {
        throw new ValidationError('Email already registered')
      }
      throw new ValidationError(error.message)
    }

    if (!data.user) {
      throw new AuthenticationError('Registration failed')
    }

    return {
      userId: data.user.id,
      email: data.user.email || email,
      sessionToken: data.session?.access_token || null,
    }
  }

  static async logout(): Promise<void> {
    const supabase = this.getSupabase()

    const { error } = await supabase.auth.signOut()

    if (error) {
      console.error('Logout error:', error)
    }
  }

  static async getCurrentUser(): Promise<UserProfile | null> {
    const supabase = this.getSupabase()

    const {
      data: { user },
      error,
    } = await supabase.auth.getUser()

    if (error || !user) {
      return null
    }

    return this.getProfileByUserId(supabase, user.id)
  }

  static async requireAuth(): Promise<UserProfile> {
    const user = await this.getCurrentUser()

    if (!user) {
      throw new AuthenticationError('Not authenticated')
    }

    return user
  }

  static async checkNotSuspended(): Promise<UserProfile> {
    const user = await this.requireAuth()
    this.assertNotSuspended(user, 'Your account has been suspended')

    return user
  }
}
