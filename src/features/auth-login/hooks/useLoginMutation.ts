import { useMutation } from '@tanstack/react-query'
import { createClientComponentClient } from '@supabase/auth-helpers-nextjs'
import { type AuthError, type User } from '@supabase/supabase-js'
import { type LoginCredentials } from '../types'

const RETRY_COUNT = 0

const INVALID_CREDENTIALS_MESSAGE = 'Invalid login credentials'
const EMAIL_NOT_CONFIRMED_MESSAGE = 'Email not confirmed'
const FALLBACK_LOGIN_ERROR_MESSAGE = 'Login gagal. Silakan coba lagi.'
const USER_NOT_FOUND_ERROR_MESSAGE = 'Login gagal: User tidak ditemukan.'

const toNormalizedMessage = (value: string | undefined) => (value ?? '').toLowerCase()

const resolveAuthErrorMessage = (error: AuthError): string => {
  if (error.message === INVALID_CREDENTIALS_MESSAGE) {
    return 'Email atau password salah. Silakan periksa kembali atau daftar akun baru.'
  }

  if (error.message === EMAIL_NOT_CONFIRMED_MESSAGE) {
    return 'Email belum diverifikasi. Silakan cek inbox email Anda.'
  }

  const normalizedMessage = toNormalizedMessage(error.message)
  if (normalizedMessage.includes('rate limit') || error.status === 429) {
    return 'Terlalu banyak percobaan login. Silakan tunggu beberapa menit.'
  }

  return error.message || FALLBACK_LOGIN_ERROR_MESSAGE
}

const signInWithCredentials = async (credentials: LoginCredentials): Promise<User> => {
  const supabase = createClientComponentClient()
  const { data, error } = await supabase.auth.signInWithPassword({
    email: credentials.email,
    password: credentials.password
  })

  if (error) {
    throw new Error(resolveAuthErrorMessage(error))
  }

  if (!data.user) {
    throw new Error(USER_NOT_FOUND_ERROR_MESSAGE)
  }

  return data.user
}

export function useLoginMutation() {
  return useMutation<User, Error, LoginCredentials>({
    mutationFn: signInWithCredentials,
    retry: RETRY_COUNT
  })
}
