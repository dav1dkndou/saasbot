import { createServiceRoleSupabase } from '@/lib/supabase'
import {
  initializeStorageBucket,
  uploadToStorage,
  validateImageFile
} from '@/lib/storage-utils'

const DEFAULT_FOLDER = 'general'
const DEFAULT_EXTENSION = 'jpg'
const UPLOAD_FAILED_MESSAGE = 'Upload failed'
const UNAUTHORIZED_MESSAGE = 'Unauthorized'

export interface UploadResult {
  success: boolean
  url?: string
  path?: string
  file_name?: string
  error?: string
}

export interface AuthVerificationResult {
  valid: boolean
  userId?: string
  error?: string
}

class UploadService {
  private readonly supabase = createServiceRoleSupabase()

  async uploadImage(
    file: File,
    userId: string,
    folder: string = DEFAULT_FOLDER
  ): Promise<UploadResult> {
    const validation = validateImageFile(file)
    if (!validation.valid) {
      return { success: false, error: validation.error }
    }

    await initializeStorageBucket()
    const fileName = this.generateFileName(file.name, userId)

    try {
      const { url, path } = await uploadToStorage(file, folder, fileName)
      return {
        success: true,
        url,
        path,
        file_name: fileName
      }
    } catch (error) {
      return this.uploadErrorResult(error)
    }
  }

  async verifyUserAuth(authToken: string): Promise<AuthVerificationResult> {
    const { data: { user }, error } = await this.supabase.auth.getUser(authToken)

    if (error || !user) {
      return { valid: false, error: UNAUTHORIZED_MESSAGE }
    }

    return { valid: true, userId: user.id }
  }

  private generateFileName(originalFileName: string, userId: string): string {
    const timestamp = Date.now()
    const randomSuffix = Math.random().toString(36).substring(2, 8)
    const fileExtension = originalFileName.split('.').pop()?.toLowerCase() || DEFAULT_EXTENSION
    return `${userId}-${timestamp}-${randomSuffix}.${fileExtension}`
  }

  private uploadErrorResult(error: unknown): UploadResult {
    return {
      success: false,
      error: error instanceof Error ? error.message : UPLOAD_FAILED_MESSAGE
    }
  }
}

export const uploadService = new UploadService()
