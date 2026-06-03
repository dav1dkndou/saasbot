import { apiInstance } from '@/lib/axios'

export async function logout(): Promise<void> {
  await apiInstance.post('/api/super-admin/auth/logout')
}
