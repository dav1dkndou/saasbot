import { logger } from '@/lib/logger';
import { createServiceRoleSupabase } from '@/lib/supabase'
import { sendVerificationEmail } from '@/lib/email'
import { ValidationError, DatabaseError, ConflictError } from '@/features/common'

const DEFAULT_APP_NAME = 'SaaSBot'
const MIN_PASSWORD_LENGTH = 6
const VERIFY_REDIRECT_PATH = '/auth/login?verified=true'

export interface RegisterRequest {
  email: string
  password: string
  fullName: string
  appUrl: string
}

export interface RegisterResult {
  success: boolean
  message: string
}

export class RegisterService {
  private supabase = createServiceRoleSupabase()

  private async getAppName(): Promise<string> {
    const { data: settings } = await this.supabase
      .from('system_settings')
      .select('setting_value')
      .eq('setting_key', 'site_name')
      .single()

    return settings?.setting_value || process.env.MAIL_FROM_NAME || DEFAULT_APP_NAME
  }

  private buildRedirectUrl(appUrl: string): string {
    return `${appUrl}${VERIFY_REDIRECT_PATH}`
  }

  async register(params: RegisterRequest): Promise<RegisterResult> {
    const { email, password, fullName, appUrl } = params

    if (!email || !password || !fullName) {
      throw new ValidationError('Please complete all required fields')
    }

    if (password.length < MIN_PASSWORD_LENGTH) {
      throw new ValidationError('Password must be at least 6 characters')
    }

    const appName = await this.getAppName()
    const redirectUrl = this.buildRedirectUrl(appUrl)

    logger.dev('[Register] Attempting to register:', email)

    const { data, error } = await this.supabase.auth.admin.generateLink({
      type: 'signup',
      email,
      password,
      options: {
        redirectTo: redirectUrl,
        data: {
          full_name: fullName,
          username: fullName,
        },
      },
    })

    if (error) {
      console.error('[Register] Generate link error:', error)

      if (error.message?.includes('already registered') || error.code === 'user_already_exists') {
        throw new ConflictError('Email already registered. Please login.')
      }

      throw new ValidationError(error.message || 'Failed to create account')
    }

    if (!data.properties?.action_link) {
      console.error('[Register] No action link returned')
      throw new DatabaseError('Failed to generate verification link')
    }

    try {
      await sendVerificationEmail(email, data.properties.action_link, fullName, appName)
      logger.dev('[Register] Email sent to:', email)
    } catch (emailError) {
      console.error('[Register] Email sending failed:', emailError)
      throw new DatabaseError('Account created but failed to send verification email. Contact admin.')
    }

    return {
      success: true,
      message: 'Registration successful. Please check your email.',
    }
  }
}

export const registerService = new RegisterService()
