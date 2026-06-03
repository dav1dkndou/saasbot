import { logger } from '@/lib/logger';
import { createServiceRoleSupabase } from '@/lib/supabase'
import { sendRecoveryEmail } from '@/lib/email'
import { ValidationError, DatabaseError } from '@/features/common'

const DEFAULT_APP_NAME = 'SaaSBot'
const RESET_PASSWORD_PATH = '/auth/callback?next=/auth/reset-password'

export interface PasswordResetRequest {
  email: string
  appUrl: string
}

export interface PasswordResetResult {
  success: boolean
  message: string
}

export class PasswordResetService {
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
    return `${appUrl}${RESET_PASSWORD_PATH}`
  }

  async initiateReset(params: PasswordResetRequest): Promise<PasswordResetResult> {
    const { email, appUrl } = params

    if (!email) {
      throw new ValidationError('Email is required')
    }

    const appName = await this.getAppName()
    const redirectUrl = this.buildRedirectUrl(appUrl)

    const { data, error } = await this.supabase.auth.admin.generateLink({
      type: 'recovery',
      email,
      options: {
        redirectTo: redirectUrl,
      },
    })

    if (error) {
      console.error('[PasswordReset] Link generation error:', error)
      throw new ValidationError(error.message || 'Failed to process request')
    }

    if (!data.properties?.action_link) {
      console.error('[PasswordReset] No action link returned')
      throw new DatabaseError('Failed to generate reset link')
    }

    try {
      await sendRecoveryEmail(email, data.properties.action_link, appName)
      logger.dev('[PasswordReset] Email sent to:', email)
    } catch (emailError) {
      console.error('[PasswordReset] Email sending failed:', emailError)
      throw new DatabaseError('Failed to send reset email via SMTP')
    }

    return {
      success: true,
      message: 'Password reset email has been sent',
    }
  }

  async updatePassword(newPassword: string): Promise<void> {
    if (!newPassword || newPassword.length < 6) {
      throw new ValidationError('Password must be at least 6 characters')
    }

    const { error } = await this.supabase.auth.updateUser({
      password: newPassword,
    })

    if (error) {
      console.error('[PasswordReset] Update password error:', error)
      throw new ValidationError(error.message || 'Failed to update password')
    }
  }
}

export const passwordResetService = new PasswordResetService()
