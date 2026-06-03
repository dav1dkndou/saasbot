import { createClientComponentClient } from '@supabase/auth-helpers-nextjs';
import { logger } from '@/lib/logger';

type PasswordResetActionResult = {
  success: boolean;
  error?: string;
  message?: string;
};

type ResetSessionResult = {
  hasSession: boolean;
  email?: string;
};

const MIN_PASSWORD_LENGTH = 6;
const MAX_PASSWORD_LENGTH = 128;

function getRedirectUrl(): string {
  return `${window.location.origin}/auth/reset-password`;
}

function successResult(message: string): PasswordResetActionResult {
  return { success: true, message };
}

function errorResult(error: string): PasswordResetActionResult {
  return { success: false, error };
}

export async function updateUserPassword(newPassword: string): Promise<PasswordResetActionResult> {
  try {
    logger.dev('[PasswordUpdate] Updating user password...');

    const supabase = createClientComponentClient();

    const passwordValidation = validatePassword(newPassword);
    if (!passwordValidation.valid) {
      return errorResult(passwordValidation.errors[0]);
    }

    const { error } = await supabase.auth.updateUser({
      password: newPassword
    });

    if (error) {
      logger.error('[PasswordUpdate] Supabase error:', error);
      return errorResult(error.message || 'Failed to update password');
    }

    logger.dev('[PasswordUpdate] Password updated successfully');
    return successResult('Password updated successfully');
  } catch (error) {
    logger.error('[PasswordUpdate] Unexpected error:', error);
    return errorResult('An unexpected error occurred');
  }
}

export async function sendPasswordResetEmail(email: string): Promise<PasswordResetActionResult> {
  try {
    logger.dev('[PasswordReset] Sending reset email to:', email);

    const supabase = createClientComponentClient();
    const redirectUrl = getRedirectUrl();

    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: redirectUrl,
    });

    if (error) {
      logger.error('[PasswordReset] Supabase error:', error);
      return errorResult(error.message || 'Failed to send reset email');
    }

    logger.dev('[PasswordReset] Reset email sent successfully');
    return successResult('Password reset email sent. Please check your inbox.');
  } catch (error) {
    logger.error('[PasswordReset] Unexpected error:', error);
    return errorResult('An unexpected error occurred');
  }
}

export function validateEmail(email: string): boolean {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
}

export function validatePassword(password: string): {
  valid: boolean;
  errors: string[];
} {
  const errors: string[] = [];

  if (password.length < MIN_PASSWORD_LENGTH) {
    errors.push('Password must be at least 6 characters long');
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    errors.push('Password must not exceed 128 characters');
  }

  return {
    valid: errors.length === 0,
    errors
  };
}

export async function checkResetSession(): Promise<ResetSessionResult> {
  try {
    const supabase = createClientComponentClient();
    const { data: { session } } = await supabase.auth.getSession();

    if (session?.user) {
      return {
        hasSession: true,
        email: session.user.email
      };
    }

    return { hasSession: false };
  } catch (error) {
    logger.error('[PasswordReset] Session check error:', error);
    return { hasSession: false };
  }
}
