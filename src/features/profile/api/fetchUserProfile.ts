import { apiInstance } from '@/lib/axios'
import type { ProfileResponse } from '@/types/api'
import type { UserProfile } from '../types'

const PROFILE_ENDPOINT = '/api/profile'
const NO_CACHE_HEADERS = {
  'Cache-Control': 'no-cache',
} as const
const FETCH_PROFILE_ERROR_MESSAGE = 'Failed to fetch profile'
const PROFILE_UNDEFINED_ERROR_MESSAGE = 'Profile data is undefined'

function validateProfileResponse(response: ProfileResponse): UserProfile {
  if (!response.success) {
    throw new Error(response.error || FETCH_PROFILE_ERROR_MESSAGE)
  }

  const profile = response.data
  if (!profile) {
    throw new Error(PROFILE_UNDEFINED_ERROR_MESSAGE)
  }

  return profile
}

async function requestUserProfile(): Promise<UserProfile> {
  const { data } = await apiInstance.get<ProfileResponse>(PROFILE_ENDPOINT, {
    headers: NO_CACHE_HEADERS,
  })

  return validateProfileResponse(data)
}

function logFetchUserProfileError(error: unknown): void {
  console.error('[fetchUserProfile] Error:', error)
}

export async function fetchUserProfile(): Promise<UserProfile> {
  try {
    return await requestUserProfile()
  } catch (error) {
    logFetchUserProfileError(error)
    throw error
  }
}
